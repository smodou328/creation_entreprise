// =====================================================================
// AgriConnect — producteur.js                                   (Lot 3)
// Espace du producteur équipé d'un smartphone : bons d'achat à
// confirmer ou refuser, lots et validité, déclaration, paiements.
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout, majCompteur, avatarHtml } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatDate, formatDateHeure, tempsRestant } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, demanderTexte, ouvrirFenetre, activerOnglets, pendant } from '../commun/ui.js';
import { STATUTS_LOT, STATUTS_BON, PRODUITS, badge, nomProduit, resoudreProduitSaisi } from '../commun/statuts.js';
import { ecouterTempsReel } from '../commun/temps-reel.js';
import { champPhotos, envoyerPhotos, urlPhoto } from './photos.js';

const profil = await exigerRole(['producteur']);
afficherLayout(profil);

const zone = document.getElementById('zone-onglet');
const params = new URLSearchParams(location.search);
let onglet = ['bons', 'demandes', 'lots', 'declarer', 'paiements'].includes(params.get('onglet')) ? params.get('onglet') : 'bons';
const d = { fiche: null, point: null, lots: [], bons: [], paiements: [], demandes: [] };
let preRemplirDeclaration = null;

const barreOnglets = document.getElementById('onglets');
activerOnglets(barreOnglets, (o) => { onglet = o; dessiner(); });
function choisirOnglet(o) {
  onglet = o;
  barreOnglets.querySelectorAll('[data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === o)));
  dessiner();
}
if (onglet !== 'bons') {
  barreOnglets.querySelectorAll('[data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === onglet)));
}

async function charger() {
  const { data: fiche } = await supabase.from('producteurs').select('*').eq('profil_id', profil.id).maybeSingle();
  d.fiche = fiche;
  if (!fiche) {
    document.getElementById('entete-producteur').innerHTML = `${icone('feuille')}<div><h1>${esc(profil.prenom)}</h1><p>Fiche producteur introuvable</p></div>`;
    return etatVide(zone, 'Votre fiche producteur n’existe pas encore : contactez AgriConnect.', '', 'alerte');
  }
  const [point, lots, bons, mvts, dems] = await Promise.all([
    supabase.from('points').select('nom, commune, horaires').eq('id', fiche.point_relais_id).maybeSingle(),
    supabase.from('lots').select('*').eq('producteur_id', fiche.id).order('created_at', { ascending: false }),
    supabase.from('bons_achat').select('*').eq('producteur_id', fiche.id).order('created_at', { ascending: false }),
    supabase.from('mouvements').select('*').eq('type', 'paiement_producteur').eq('beneficiaire_id', fiche.id).order('created_at', { ascending: false }),
    supabase.from('v_demandes_produits').select('*').order('created_at', { ascending: false })
  ]);
  d.point = point.data;
  d.lots = lots.data || [];
  d.bons = bons.data || [];
  d.paiements = mvts.data || [];
  d.demandes = dems.error ? [] : (dems.data || []);

  const entete = document.getElementById('entete-producteur');
  const pastille = document.getElementById('pastille-live');
  entete.innerHTML = `${profil.photo_profil ? avatarHtml(profil, 'avatar-entete') : icone('feuille')}<div><h1>${esc(`${fiche.prenom} ${fiche.nom}`.trim())}</h1>
    <p>${esc(fiche.village)} · point relais : ${esc(d.point?.nom || '—')}</p></div>`;
  if (pastille) entete.appendChild(pastille);
  document.getElementById('bandeau-qualification').innerHTML = fiche.qualifie ? '' :
    `<p class="encadre encadre--accent section">${icone('info', 'sr-only')}<strong>En attente de qualification.</strong> AgriConnect vérifie votre exploitation avant votre première vente. Vous pourrez ensuite déclarer vos lots.</p>`;

  const aConfirmer = d.bons.filter((b) => b.statut === 'emis').length;
  document.getElementById('n-bons').textContent = aConfirmer;
  const elDem = document.getElementById('n-demandes');
  if (elDem) elDem.textContent = d.demandes.length;
  majCompteur('bons', aConfirmer + d.demandes.length);
  const total = d.paiements.reduce((s, m) => s + m.montant, 0);
  document.getElementById('indicateurs').innerHTML = `
    <div class="indicateur indicateur--fort"><div class="indicateur__libelle">Paiements reçus (simulés)</div><div class="indicateur__valeur">${formatFCFA(total)}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Lots au catalogue</div><div class="indicateur__valeur">${d.lots.filter((l) => l.statut === 'disponible').length}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Ma note</div><div class="indicateur__valeur">${fiche.nb_notes ? Number(fiche.note_moyenne).toFixed(1).replace('.', ',') + ' / 5' : '—'}</div></div>`;
  dessiner();
}

const lotDe = (id) => d.lots.find((l) => l.id === id);

function ongletBons() {
  if (!d.bons.length) return etatVide(zone, 'Aucun bon d’achat pour le moment. Ils arrivent quand un client a payé l’un de vos lots.', '', 'commandes');
  zone.innerHTML = `<div class="grille-cartes">${d.bons.map((b) => {
    const l = lotDe(b.lot_id);
    return `<article class="carte">
      <div class="carte__titre"><h3>${esc(nomProduit(l?.produit))} · ${formatQuantite(b.quantite, l?.unite)}</h3>${badge(STATUTS_BON, b.statut)}</div>
      <dl class="details"><dt>Montant</dt><dd>${formatFCFA(b.montant)}</dd><dt>Émis le</dt><dd>${formatDateHeure(b.created_at)}</dd>
        ${b.motif ? `<dt>Motif</dt><dd>${esc(b.motif)}</dd>` : ''}</dl>
      ${b.statut === 'emis' ? `<p class="petit">Le client a déjà payé. Confirmez que vous fournissez cette quantité au prix convenu ; vous serez payé après le contrôle au point relais.</p>
        <div class="actions"><button class="btn" type="button" data-action="confirmer" data-id="${b.id}">Je confirme</button>
        <button class="btn btn--danger" type="button" data-action="refuser" data-id="${b.id}">Indisponible</button></div>` : ''}
    </article>`;
  }).join('')}</div>`;
}

function actionsLot(l) {
  const btns = [];
  const estExpire = l.valide_jusqu_au && new Date(l.valide_jusqu_au) <= new Date();
  if (l.statut === 'declare') {
    btns.push(`<button class="btn btn--secondaire btn--petit" type="button" data-action="modifier-lot" data-id="${l.id}">Modifier</button>`);
    btns.push(`<button class="btn btn--danger btn--petit" type="button" data-action="retirer-lot" data-id="${l.id}">Annuler</button>`);
  } else if (['disponible', 'epuise'].includes(l.statut) && !estExpire) {
    btns.push(`<button class="btn btn--secondaire btn--petit" type="button" data-action="modifier-lot" data-id="${l.id}">Modifier</button>`);
    btns.push(`<button class="btn btn--danger btn--petit" type="button" data-action="retirer-lot" data-id="${l.id}">Retirer</button>`);
  } else if ((['expire', 'retire'].includes(l.statut) || (['disponible', 'epuise'].includes(l.statut) && estExpire)) && l.verifie_le) {
    btns.push(`<button class="btn btn--petit" type="button" data-action="renouveler-lot" data-id="${l.id}">Renouveler</button>`);
    if (['disponible', 'epuise'].includes(l.statut)) {
      btns.push(`<button class="btn btn--danger btn--petit" type="button" data-action="retirer-lot" data-id="${l.id}">Retirer</button>`);
    }
  }
  return btns.length ? `<div class="cellule-actions">${btns.join('')}</div>` : '';
}

function ongletLots() {
  if (!d.lots.length) return etatVide(zone, 'Aucun lot déclaré.', '', 'feuille');
  zone.innerHTML = `<div class="tableau-conteneur"><table>
    <thead><tr><th>Produit</th><th class="nombre">Disponible</th><th class="nombre">Prix producteur</th><th>Validité</th><th>Statut</th><th></th></tr></thead>
    <tbody>${d.lots.map((l) => `<tr><td><div style="display:flex;align-items:center;gap:8px">${l.photos?.length ? `<img src="${esc(urlPhoto(l.photos[0]))}" alt="" style="width:40px;height:40px;object-fit:cover;border-radius:6px;flex-shrink:0">` : ''}<span>${esc(nomProduit(l.produit))}</span></div></td><td class="nombre">${formatQuantite(l.statut === 'declare' ? l.quantite_declaree : l.quantite_disponible, l.unite)}</td>
      <td class="nombre">${l.prix_achat_unitaire ? formatFCFA(l.prix_achat_unitaire) : '—'}</td>
      <td>${l.valide_jusqu_au ? `${formatDate(l.valide_jusqu_au)} (${tempsRestant(l.valide_jusqu_au)})` : 'à vérifier'}</td>
      <td>${badge(STATUTS_LOT, l.statut)}${l.motif_refus ? `<br><span class="petit texte-doux">${esc(l.motif_refus)}</span>` : ''}</td>
      <td>${actionsLot(l)}</td></tr>`).join('')}</tbody></table></div>`;
}

const BADGE_DEMANDE_PROD = {
  ouverte:      { libelle: 'Produit recherché', ton: 'alerte' },
  en_recherche: { libelle: 'Recherche en cours', ton: 'info' }
};

function ongletDemandes() {
  if (!d.demandes.length) {
    return etatVide(zone, 'Aucune demande client hors catalogue en cours. Dès qu’un acheteur recherche un produit absent du catalogue, vous serez alerté ici.', '', 'recherche');
  }
  const peutDeclarer = !!d.fiche?.qualifie;
  zone.innerHTML = `
    <div class="demandes-entete">
      <div class="demandes-parcours">
        <span class="demandes-etape"><strong>1</strong> Un client recherche ce produit</span>
        <span class="demandes-fleche" aria-hidden="true">→</span>
        <span class="demandes-etape"><strong>2</strong> Vous l’avez ? Déclarez le lot</span>
        <span class="demandes-fleche" aria-hidden="true">→</span>
        <span class="demandes-etape"><strong>3</strong> Votre point relais vérifie &amp; publie</span>
      </div>
    </div>
    <div class="grille-demandes">${d.demandes.map((dem) => `
      <article class="carte carte-demande carte-demande--${esc(dem.statut)}">
        <header class="carte-demande__tete">
          <div class="carte-demande__identite">
            <span class="carte-demande__icone">${icone('paquet')}</span>
            <div class="carte-demande__titres">
              <h3>${esc(nomProduit(dem.produit))}</h3>
              <div class="carte-demande__meta">
                <span class="carte-demande__qte">${formatQuantite(dem.quantite, dem.unite)}</span>
                <span class="carte-demande__date">${icone('horloge')}${formatDateHeure(dem.created_at)}</span>
              </div>
            </div>
          </div>
          ${badge(BADGE_DEMANDE_PROD, dem.statut)}
        </header>

        <div class="carte-demande__infos">
          <div class="carte-demande__info">
            <span class="carte-demande__info-ic">${icone('lieu')}</span>
            <div>
              <span class="carte-demande__label">Zone de livraison demandée</span>
              <strong class="carte-demande__val">${esc(dem.zone || 'Toute zone')}</strong>
            </div>
          </div>
          <div class="carte-demande__info">
            <span class="carte-demande__info-ic">${icone('magasin')}</span>
            <div>
              <span class="carte-demande__label">Point relais de contrôle</span>
              <strong class="carte-demande__val">${esc(d.point?.nom || 'Votre point relais')}</strong>
            </div>
          </div>
        </div>

        ${dem.commentaire ? `<blockquote class="carte-demande__note"><span>Précisions de l’acheteur</span><p>« ${esc(dem.commentaire)} »</p></blockquote>` : ''}

        <footer class="carte-demande__pied">
          ${peutDeclarer
            ? `<button class="btn btn--accent btn--bloc" type="button" data-action="declarer-pour-demande" data-id="${dem.id}">${icone('plus')}J’ai ce produit — Déclarer le lot</button>`
            : `<p class="petit texte-doux" style="margin:0">Vous pourrez répondre aux demandes dès que votre compte sera qualifié.</p>`}
        </footer>
      </article>`).join('')}</div>`;
}

function ongletDeclarer() {
  if (!d.fiche?.qualifie) return etatVide(zone, 'Vous pourrez déclarer vos lots dès qu’AgriConnect vous aura qualifié.', '', 'horloge');
  const pre = preRemplirDeclaration;
  preRemplirDeclaration = null;
  zone.innerHTML = `
    <form id="form-declarer" class="carte formulaire page--etroite" novalidate>
      <h2>Déclarer un produit disponible</h2>
      ${pre ? `<p class="encadre petit" style="margin:0">${icone('recherche')} <strong>Réponse à la demande client :</strong> ${esc(nomProduit(pre.produit))} (${formatQuantite(pre.quantite, pre.unite)}). Ajoutez une photo : votre point relais vérifiera puis notifiera l’acheteur.</p>` : ''}
      <p class="petit texte-doux">Votre point relais (${esc(d.point?.nom || '')}) vérifiera le lot : photo, pesée, critères. Il apparaîtra ensuite au catalogue.</p>
      <div class="champ"><label for="produit">Produit</label>
        <select id="produit">${Object.entries(PRODUITS).map(([k, p]) => `<option value="${k}">${esc(p.nom)}</option>`).join('')}<option value="__autre__">Autre produit (préciser le nom)…</option></select></div>
      <div class="champ cache" id="bloc-autre-produit">
        <label for="autre-produit">Nom du produit</label>
        <input id="autre-produit" type="text" maxlength="60" placeholder="Ex. Mangue, Patate douce, Gombo, Manioc, Bissap…">
      </div>
      <div class="ligne-champs">
        <div class="champ"><label for="unite">Vendu au</label><select id="unite"><option value="sac">Sac</option><option value="kg">Kilo</option></select></div>
        <div class="champ" id="bloc-poids"><label for="poids">Poids d’un sac (kg)</label><input id="poids" type="number" min="1" value="50" inputmode="numeric"></div>
      </div>
      <div class="champ"><label for="quantite">Quantité disponible</label><input id="quantite" type="number" min="1" step="1" inputmode="numeric" required></div>
      <div class="champ"><span class="libelle">Photo(s) du produit (vérification de la qualité)</span><div id="photos-declaration"></div></div>
      <button class="btn btn--bloc" type="submit">Déclarer</button>
    </form>`;
  const f = document.getElementById('form-declarer');
  const photos = champPhotos(document.getElementById('photos-declaration'), {
    libelle: 'Importer ou prendre une photo du produit', max: 3, id: 'photos-decl-prod'
  });
  f.addEventListener('erreur-photo', (e) => afficherMessage(e.detail, 'erreur'));
  const blocAutre = document.getElementById('bloc-autre-produit');
  const champAutre = document.getElementById('autre-produit');
  const maj = () => {
    const estAutre = f.produit.value === '__autre__';
    blocAutre.classList.toggle('cache', !estAutre);
    champAutre.required = estAutre;
    if (estAutre) {
      f.unite.value = 'kg';
      f.poids.value = 1;
      document.getElementById('bloc-poids').classList.add('cache');
      champAutre.focus();
      return;
    }
    const p = PRODUITS[f.produit.value];
    f.unite.value = p.unite;
    f.poids.value = p.poids;
    document.getElementById('bloc-poids').classList.toggle('cache', p.unite === 'kg');
  };
  f.produit.addEventListener('change', maj);
  f.unite.addEventListener('change', () => {
    const enKg = f.unite.value === 'kg';
    document.getElementById('bloc-poids').classList.toggle('cache', enKg);
    if (!enKg && Number(f.poids.value) <= 1) f.poids.value = 50;
  });
  maj();
  if (pre?.produit) {
    const codeExistant = Object.keys(PRODUITS).find((k) => k === pre.produit || PRODUITS[k].nom.toLowerCase() === pre.produit.toLowerCase());
    if (codeExistant) {
      f.produit.value = codeExistant;
      maj();
    } else {
      f.produit.value = '__autre__';
      maj();
      champAutre.value = pre.produit;
    }
    if (pre.unite) {
      f.unite.value = pre.unite;
      document.getElementById('bloc-poids').classList.toggle('cache', pre.unite === 'kg');
      if (pre.unite === 'sac' && Number(f.poids.value) <= 1) f.poids.value = 50;
    }
    if (pre.quantite) f.quantite.value = String(pre.quantite);
  }
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const produitFinal = resoudreProduitSaisi(f.produit.value, champAutre.value);
    if (!produitFinal) {
      champAutre.setAttribute('aria-invalid', 'true');
      champAutre.focus();
      return afficherMessage('Précisez le nom du produit (entre 2 et 60 caractères).', 'erreur');
    }
    const q = Number(f.quantite.value);
    if (!Number.isInteger(q) || q < 1) return afficherMessage('Indiquez une quantité supérieure à 0.', 'erreur');
    if (!photos.fichiers().length) return afficherMessage('Ajoutez au moins une photo du produit pour vérifier la qualité.', 'erreur');
    await pendant(e.submitter, async () => {
      try {
        const { data: idLot, error } = await supabase.rpc('declarer_lot', {
          p_producteur_id: d.fiche.id, p_produit: produitFinal, p_unite: f.unite.value,
          p_poids_unitaire_kg: f.unite.value === 'kg' ? 1 : Number(f.poids.value), p_quantite: q
        });
        if (error) {
          if (f.produit.value === '__autre__' && /hors du lancement|lots_produit_check/i.test(error.message || '')) {
            return afficherMessage('Exécutez le script SQL 14_produits_personnalises.sql dans Supabase pour autoriser les autres produits.', 'erreur', 7000);
          }
          throw error;
        }
        const chemins = await envoyerPhotos(photos.fichiers(), 'verifications', idLot);
        const { error: errPhoto } = await supabase.rpc('enregistrer_photos_declaration', { p_lot_id: idLot, p_photos: chemins });
        if (errPhoto) throw errPhoto;
        afficherMessage('Déclaration et photo(s) envoyées à votre point relais pour vérification.', 'succes', 7000);
        onglet = 'lots';
        document.querySelectorAll('#onglets [data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === 'lots')));
        charger();
      } catch (err) {
        afficherErreur(err);
      }
    }, 'Envoi de la photo…');
  });
}

function ongletPaiements() {
  if (!d.paiements.length) return etatVide(zone, 'Aucun paiement pour le moment.', '', 'portefeuille');
  zone.innerHTML = `<div class="tableau-conteneur"><table><thead><tr><th>Date</th><th>Référence</th><th class="nombre">Montant</th></tr></thead>
    <tbody>${d.paiements.map((m) => `<tr><td>${formatDateHeure(m.created_at)}</td><td>${esc(m.reference)}</td><td class="nombre">${formatFCFA(m.montant)}</td></tr>`).join('')}</tbody></table></div>`;
}

function dessiner() {
  ({ bons: ongletBons, demandes: ongletDemandes, lots: ongletLots, declarer: ongletDeclarer, paiements: ongletPaiements }[onglet] || ongletBons)();
}

zone.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  if (b.dataset.action === 'declarer-pour-demande') {
    const dem = d.demandes.find((x) => x.id === b.dataset.id);
    if (!dem) return;
    preRemplirDeclaration = { produit: dem.produit, quantite: dem.quantite, unite: dem.unite };
    return choisirOnglet('declarer');
  }
  if (b.dataset.action === 'confirmer') {
    if (!await confirmer('Vous fournissez cette quantité, au prix convenu, au point relais.', { titre: 'Confirmer le bon d’achat', oui: 'Je confirme' })) return;
    const { error } = await supabase.rpc('repondre_bon', { p_bon_id: b.dataset.id, p_accepte: true });
    if (error) return afficherErreur(error);
    afficherMessage('Bon confirmé : apportez la marchandise au point relais.', 'succes');
    charger();
  } else if (b.dataset.action === 'refuser') {
    const motif = await demanderTexte('Pourquoi ne pouvez-vous pas fournir ?', { titre: 'Je suis indisponible', oui: 'Envoyer' });
    if (motif === null) return;
    const { error } = await supabase.rpc('repondre_bon', { p_bon_id: b.dataset.id, p_accepte: false, p_motif: motif });
    if (error) return afficherErreur(error);
    afficherMessage('Refus enregistré.', 'succes');
    charger();
  } else if (b.dataset.action === 'modifier-lot' || b.dataset.action === 'renouveler-lot') {
    const lot = lotDe(b.dataset.id);
    if (!lot) return;
    const forcerRenouveler = b.dataset.action === 'renouveler-lot';
    const estDeclare = lot.statut === 'declare';
    const unite = lot.unite === 'kg' ? 'kg' : 'sacs';
    const qteInit = estDeclare ? lot.quantite_declaree : (lot.quantite_disponible || lot.quantite_declaree || 1);
    const { element, fermer } = ouvrirFenetre(`
      <h2>${forcerRenouveler ? 'Renouveler mon lot' : 'Modifier mon lot'}</h2>
      <p class="petit texte-doux">${esc(nomProduit(lot.produit))}</p>
      <form class="formulaire" novalidate>
        <div class="champ"><label for="qte-lot">Quantité ${estDeclare ? 'déclarée' : 'disponible'} (${unite})</label>
          <input id="qte-lot" type="number" min="${(forcerRenouveler || estDeclare) ? 1 : 0}" step="1" inputmode="numeric" value="${qteInit}" required></div>
        ${estDeclare ? '' : forcerRenouveler
          ? '<p class="encadre petit">La durée de validité sera prolongée à compter d’aujourd’hui et votre lot reviendra au catalogue.</p>'
          : '<label class="case"><input type="checkbox" id="renouveler-lot"><span>Prolonger la durée de validité à partir d’aujourd’hui</span></label>'}
        <div class="actions actions--colonne">
          <button class="btn" type="submit">${forcerRenouveler ? 'Renouveler et publier' : 'Enregistrer'}</button>
          <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
        </div>
      </form>`);
    element.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const qte = Number(element.querySelector('#qte-lot').value);
      const renouveler = !estDeclare && (forcerRenouveler || !!element.querySelector('#renouveler-lot')?.checked);
      if (!Number.isInteger(qte) || qte < ((renouveler || estDeclare) ? 1 : 0)) {
        return afficherMessage((renouveler || estDeclare) ? 'Indiquez une quantité supérieure à 0.' : 'La quantité doit être un entier positif ou nul.', 'erreur');
      }
      await pendant(ev.submitter, async () => {
        const { error } = await supabase.rpc('modifier_lot', { p_lot_id: lot.id, p_quantite_disponible: qte, p_renouveler: renouveler });
        if (error) return afficherErreur(error);
        fermer();
        afficherMessage(renouveler ? 'Lot renouvelé et publié au catalogue.' : 'Lot mis à jour.', 'succes');
        charger();
      }, 'Enregistrement…');
    });
  } else if (b.dataset.action === 'retirer-lot') {
    const lot = lotDe(b.dataset.id);
    if (!lot) return;
    const estDeclare = lot.statut === 'declare';
    if (!await confirmer(estDeclare
      ? 'Votre déclaration en attente sera annulée.'
      : 'Votre lot disparaîtra immédiatement du catalogue (les commandes déjà réservées restent honorées).',
      { titre: estDeclare ? 'Annuler la déclaration ?' : 'Retirer mon lot du catalogue ?', oui: estDeclare ? 'Annuler' : 'Retirer le lot', danger: true })) return;
    const { error } = await supabase.rpc('retirer_lot', { p_lot_id: lot.id, p_motif: estDeclare ? 'Déclaration annulée par le producteur' : 'Retiré par le producteur' });
    if (error) return afficherErreur(error);
    afficherMessage(estDeclare ? 'Déclaration annulée.' : 'Lot retiré du catalogue.', 'succes');
    charger();
  }
});

charger();
ecouterTempsReel('producteur-espace', ['lots', 'bons_achat', 'demandes_produits'], charger, { peutActualiser: () => onglet !== 'declarer' });
