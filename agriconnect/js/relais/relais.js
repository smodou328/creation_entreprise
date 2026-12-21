// =====================================================================
// AgriConnect — relais.js                                       (Lot 3)
// Tableau du point relais : déclarations à vérifier, bons d'achat à
// confirmer après l'appel du producteur, enlèvements à contrôler,
// déclaration d'un lot (étape 1), lots en cours, rémunérations.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout, majCompteur, avatarHtml } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatPoids, formatDate, formatDateHeure, formatTelephone, tempsRestant } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, demanderTexte, ouvrirFenetre, activerOnglets, pendant } from '../commun/ui.js';
import { STATUTS_LOT, STATUTS_BON, STATUTS_COMMANDE, PRODUITS, badge, nomProduit, resoudreProduitSaisi } from '../commun/statuts.js';
import { ecouterTempsReel } from '../commun/temps-reel.js';
import { champPhotos, envoyerPhotos, urlPhoto } from './photos.js';

const profil = await exigerRole(['point_relais']);
afficherLayout(profil);

const zone = document.getElementById('zone-onglet');
const { data: point } = await supabase.from('points').select('*').eq('responsable_id', profil.id).eq('type', 'relais').maybeSingle();

document.getElementById('entete-point').innerHTML = `${profil.photo_profil ? avatarHtml(profil, 'avatar-entete') : icone('magasin')}<div><h1>${esc(point?.nom || 'Point relais')}</h1>
  <p>${esc(point?.commune || '')}${point?.region ? `, ${esc(point.region)}` : ''}${point?.horaires ? ` · ${esc(point.horaires)}` : ''}</p></div>`;

if (!point) {
  etatVide(zone, 'Aucun point relais n’est rattaché à votre compte. Contactez AgriConnect.', '', 'alerte');
  throw new Error('Point relais manquant');
}

const params = new URLSearchParams(location.search);
let onglet = params.get('declarer') ? 'declarer' : (params.get('onglet') || 'a_faire');
let filtreDemandes = 'toutes';
const donnees = { lots: [], bons: [], producteurs: [], demandes: [], remunerations: 0 };
let preRemplirDeclaration = null;

const boutonsOnglets = document.getElementById('onglets');
activerOnglets(boutonsOnglets, (o) => { onglet = o; dessiner(); });
function choisirOnglet(o) {
  onglet = o;
  boutonsOnglets.querySelectorAll('[data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === o)));
  dessiner();
}

async function charger() {
  const [lots, bons, prods, mvts, dems] = await Promise.all([
    supabase.from('lots').select('*').eq('point_relais_id', point.id).order('created_at', { ascending: false }),
    supabase.from('v_enlevements').select('*').order('created_at', { ascending: false }),
    supabase.from('producteurs').select('id, nom, prenom, village, telephone, qualifie, statut, profil_id').eq('point_relais_id', point.id).order('nom'),
    supabase.from('mouvements').select('montant').eq('type', 'remuneration_point_relais').eq('beneficiaire_id', profil.id),
    supabase.from('v_demandes_produits').select('*').order('created_at', { ascending: false })
  ]);
  const erreur = lots.error || bons.error || prods.error;
  if (erreur) {
    afficherErreur(erreur);
    return etatVide(zone, 'Impossible de charger votre tableau.', '', 'alerte');
  }
  donnees.lots = lots.data;
  donnees.bons = bons.data;
  donnees.producteurs = prods.data;
  donnees.demandes = dems.error ? [] : (dems.data || []);
  donnees.remunerations = (mvts.data || []).reduce((s, m) => s + m.montant, 0);

  const aFaire = aFaireListes();
  const n = aFaire.declarations.length + aFaire.bons.length + aFaire.enlevements.length;
  const nDem = donnees.demandes.filter((d) => ['ouverte', 'en_recherche'].includes(d.statut)).length;
  document.getElementById('n-a_faire').textContent = n;
  const elDem = document.getElementById('n-demandes');
  if (elDem) elDem.textContent = nDem;
  majCompteur('relais', n + nDem);

  document.getElementById('indicateurs').innerHTML = `
    <div class="indicateur indicateur--fort"><div class="indicateur__libelle">Rémunérations</div><div class="indicateur__valeur">${formatFCFA(donnees.remunerations)}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Lots au catalogue</div><div class="indicateur__valeur">${donnees.lots.filter((l) => l.statut === 'disponible').length}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Lots vérifiés</div><div class="indicateur__valeur">${donnees.lots.filter((l) => l.verifie_le && l.statut !== 'refuse').length}</div></div>`;
  dessiner();
}

function aFaireListes() {
  return {
    declarations: donnees.lots.filter((l) => l.statut === 'declare'),
    bons: donnees.bons.filter((b) => b.bon_statut === 'emis'),
    enlevements: donnees.bons.filter((b) => b.bon_statut === 'confirme' && b.commande_statut === 'payee')
  };
}

function nomProducteur(id) {
  const p = donnees.producteurs.find((x) => x.id === id);
  return p ? `${p.prenom} ${p.nom}`.trim() : 'Producteur';
}

// ---------------------------------------------------------------- À faire
function ongletAFaire() {
  const { declarations, bons, enlevements } = aFaireListes();
  if (!declarations.length && !bons.length && !enlevements.length) {
    return etatVide(zone, 'Rien à faire pour le moment. Un producteur appelle ? Déclarez son lot.',
      '<button class="btn" type="button" data-aller="declarer">Déclarer un lot</button>', 'coche');
  }
  let html = '';
  if (declarations.length) {
    html += `<section class="section"><h2>Lots à vérifier (${declarations.length})</h2><div class="grille-cartes">${declarations.map((l) => `
      <article class="carte tache">
        <div class="tache__haut"><h3>${esc(nomProduit(l.produit))} · ${formatQuantite(l.quantite_declaree, l.unite)}</h3>${badge(STATUTS_LOT, l.statut)}</div>
        <p class="petit texte-doux" style="margin:0">${esc(nomProducteur(l.producteur_id))} · déclaré le ${formatDateHeure(l.created_at)}</p>
        ${l.photos?.length ? `<div class="photos-apercu" style="margin:4px 0">${l.photos.slice(0, 3).map((p, i) => `<figure><img src="${esc(urlPhoto(p))}" alt="Photo déclarée ${i + 1}"></figure>`).join('')}</div>` : ''}
        <div class="actions">
          <a class="btn" href="${RACINE}relais/verifier.html?id=${encodeURIComponent(l.id)}">${icone('balance')}Vérifier (photo, pesée)</a>
          <button class="btn btn--texte btn--petit" type="button" data-action="retirer-lot" data-id="${l.id}">Annuler</button>
        </div>
      </article>`).join('')}</div></section>`;
  }
  if (bons.length) {
    html += `<section class="section"><h2>Bons d’achat à confirmer (${bons.length})</h2>
      <p class="petit texte-doux">Le client a payé. Appelez le producteur, puis confirmez ou refusez pour lui.</p>
      <div class="grille-cartes">${bons.map((b) => `
      <article class="carte tache">
        <div class="tache__haut"><h3>${esc(nomProduit(b.produit))} · ${formatQuantite(b.quantite, b.unite)}</h3>${badge(STATUTS_BON, b.bon_statut)}</div>
        <dl class="details"><dt>Commande</dt><dd>${esc(b.reference)}</dd>
          <dt>Producteur</dt><dd>${esc(`${b.producteur_prenom} ${b.producteur_nom}`.trim())}</dd>
          <dt>Téléphone</dt><dd><a href="tel:+${esc(b.producteur_telephone || '')}">${esc(formatTelephone(b.producteur_telephone))}</a></dd>
          <dt>Montant producteur</dt><dd>${formatFCFA(b.montant)}</dd></dl>
        <div class="actions"><button class="btn" type="button" data-action="confirmer-bon" data-id="${b.bon_id}">Confirmer</button>
          <button class="btn btn--danger" type="button" data-action="refuser-bon" data-id="${b.bon_id}">Indisponible</button>
          <button class="btn btn--texte btn--petit" type="button" data-action="imprimer-bon" data-id="${b.bon_id}">Bon (PDF)</button></div>
      </article>`).join('')}</div></section>`;
  }
  if (enlevements.length) {
    html += `<section class="section"><h2>Enlèvements à contrôler (${enlevements.length})</h2>
      <div class="grille-cartes">${enlevements.map((b) => `
      <article class="carte tache">
        <div class="tache__haut"><h3>${esc(nomProduit(b.produit))} · ${formatQuantite(b.quantite, b.unite)}</h3>${badge(STATUTS_COMMANDE, b.commande_statut)}</div>
        <dl class="details"><dt>Commande</dt><dd>${esc(b.reference)}</dd>
          <dt>Poids attendu</dt><dd>${formatPoids(b.poids_attendu_kg)}</dd>
          <dt>Livreur</dt><dd>${esc(b.livreur_prenom || '—')}</dd>
          <dt>Créneau</dt><dd>${esc(b.creneau)}</dd></dl>
        <div class="actions">
          <button class="btn" type="button" data-action="controler" data-id="${b.bon_id}">${icone('balance')}Contrôler l’enlèvement</button>
          <button class="btn btn--texte btn--petit" type="button" data-action="imprimer-bon" data-id="${b.bon_id}">Bon (PDF)</button>
        </div>
      </article>`).join('')}</div></section>`;
  }
  zone.innerHTML = html;
}

// ------------------------------------------------------ Demandes clients
const BADGE_DEMANDE_RELAIS = {
  ouverte:      { libelle: 'Nouvelle demande', ton: 'alerte' },
  en_recherche: { libelle: 'En recherche', ton: 'info' },
  disponible:   { libelle: 'Trouvé & publié', ton: 'succes' },
  annulee:      { libelle: 'Annulée', ton: 'neutre' }
};

function carteDemandeRelais(d) {
  const clientNom = `${d.client_prenom || ''} ${d.client_nom || ''}`.trim() || 'Acheteur';
  const uniteTexte = d.unite === 'kg' ? 'kg' : 'sac';
  const estOuverte = d.statut === 'ouverte';
  const estEnCours = d.statut === 'ouverte' || d.statut === 'en_recherche';

  const actionsHtml = estOuverte
    ? `<div class="carte-demande__actions">
        <button class="btn btn--petit" type="button" data-action="prendre-demande" data-id="${d.id}">${icone('coche')}Prendre en charge</button>
        <button class="btn btn--secondaire btn--petit" type="button" data-action="chercher-producteurs" data-id="${d.id}">${icone('partenaires')}Producteurs du réseau</button>
      </div>
      <button class="btn btn--texte btn--petit carte-demande__secondaire" type="button" data-action="repondre-demande" data-id="${d.id}">${icone('verifie')}Déjà disponible ? Publier &amp; notifier le client</button>`
    : (estEnCours
      ? `<div class="carte-demande__actions">
          <button class="btn btn--secondaire btn--petit" type="button" data-action="chercher-producteurs" data-id="${d.id}">${icone('partenaires')}Producteurs du réseau</button>
          <button class="btn btn--accent btn--petit" type="button" data-action="repondre-demande" data-id="${d.id}">${icone('coche')}Marquer disponible</button>
        </div>`
      : (d.statut === 'disponible' && d.lot_id
        ? `<a class="btn btn--secondaire btn--petit btn--bloc" href="${RACINE}lot.html?id=${encodeURIComponent(d.lot_id)}">${icone('verifie')}Voir le lot publié au catalogue</a>`
        : `<p class="petit texte-doux" style="margin:0">${d.statut === 'disponible' ? 'Client notifié de la disponibilité.' : 'Demande annulée par le client.'}</p>`));

  return `
    <article class="carte carte-demande carte-demande--${esc(d.statut)}">
      <header class="carte-demande__tete">
        <div class="carte-demande__identite">
          <span class="carte-demande__icone">${icone('paquet')}</span>
          <div class="carte-demande__titres">
            <h3>${esc(nomProduit(d.produit))}</h3>
            <div class="carte-demande__meta">
              <span class="carte-demande__qte">${formatQuantite(d.quantite, d.unite)}</span>
              <span class="carte-demande__date">${icone('horloge')}${formatDateHeure(d.created_at)}</span>
            </div>
          </div>
        </div>
        ${badge(BADGE_DEMANDE_RELAIS, d.statut)}
      </header>

      <div class="carte-demande__infos">
        <div class="carte-demande__info">
          <span class="carte-demande__info-ic">${icone('profil')}</span>
          <div>
            <span class="carte-demande__label">Acheteur</span>
            <strong class="carte-demande__val">${esc(clientNom)}</strong>
            ${d.client_telephone ? `<a class="carte-demande__tel" href="tel:+${esc(d.client_telephone)}">${icone('telephone')}${esc(formatTelephone(d.client_telephone))}</a>` : ''}
          </div>
        </div>
        <div class="carte-demande__info">
          <span class="carte-demande__info-ic">${icone('lieu')}</span>
          <div>
            <span class="carte-demande__label">Zone de livraison</span>
            <strong class="carte-demande__val">${esc(d.zone || 'Non précisée')}</strong>
          </div>
        </div>
        ${d.prix_max_souhaite ? `
        <div class="carte-demande__info carte-demande__info--budget">
          <span class="carte-demande__info-ic">${icone('portefeuille')}</span>
          <div>
            <span class="carte-demande__label">Budget max souhaité</span>
            <strong class="carte-demande__val">${formatFCFA(d.prix_max_souhaite)} / ${uniteTexte}</strong>
          </div>
        </div>` : ''}
      </div>

      ${d.commentaire ? `<blockquote class="carte-demande__note"><span>Note du client</span><p>« ${esc(d.commentaire)} »</p></blockquote>` : ''}
      ${d.reponse_relais ? `<div class="carte-demande__suivi">${icone('info')}<div><span>Votre suivi</span><p>${esc(d.reponse_relais)}</p></div></div>` : ''}

      <footer class="carte-demande__pied">${actionsHtml}</footer>
    </article>`;
}

function ongletDemandes() {
  if (!donnees.demandes.length) {
    return etatVide(zone, 'Aucune demande client hors catalogue pour le moment. Dès qu’un acheteur recherche un produit absent du catalogue, sa demande apparaît ici.', '', 'recherche');
  }
  const nbATraiter = donnees.demandes.filter((d) => ['ouverte', 'en_recherche'].includes(d.statut)).length;
  const nbTrouvees = donnees.demandes.filter((d) => d.statut === 'disponible').length;
  const liste = donnees.demandes.filter((d) => {
    if (filtreDemandes === 'a_traiter') return ['ouverte', 'en_recherche'].includes(d.statut);
    if (filtreDemandes === 'disponible') return d.statut === 'disponible';
    return true;
  });

  zone.innerHTML = `
    <div class="demandes-entete">
      <div class="demandes-parcours">
        <span class="demandes-etape"><strong>1</strong> Prenez en charge</span>
        <span class="demandes-fleche" aria-hidden="true">→</span>
        <span class="demandes-etape"><strong>2</strong> Cherchez chez nos producteurs</span>
        <span class="demandes-fleche" aria-hidden="true">→</span>
        <span class="demandes-etape"><strong>3</strong> Publiez &amp; notifiez</span>
      </div>
      <div class="demandes-filtres" role="group" aria-label="Filtrer les demandes">
        <button type="button" class="demande-filtre ${filtreDemandes === 'toutes' ? 'actif' : ''}" data-filtre-demande="toutes">Toutes <span>${donnees.demandes.length}</span></button>
        <button type="button" class="demande-filtre ${filtreDemandes === 'a_traiter' ? 'actif' : ''}" data-filtre-demande="a_traiter">À traiter <span>${nbATraiter}</span></button>
        <button type="button" class="demande-filtre ${filtreDemandes === 'disponible' ? 'actif' : ''}" data-filtre-demande="disponible">Publiées <span>${nbTrouvees}</span></button>
      </div>
    </div>
    ${liste.length
      ? `<div class="grille-demandes">${liste.map(carteDemandeRelais).join('')}</div>`
      : '<div class="carte centre petit texte-doux" style="padding:var(--espace-5)">Aucune demande dans cette catégorie.</div>'}`;
}

// ------------------------------------------------------ Déclarer un lot
function ongletDeclarer() {
  const qualifies = donnees.producteurs.filter((p) => p.qualifie && p.statut === 'actif');
  if (!qualifies.length) {
    return etatVide(zone, 'Aucun producteur qualifié sur votre point. Ajoutez un producteur, puis attendez sa qualification par AgriConnect.',
      `<a class="btn" href="${RACINE}relais/producteurs.html">Mes producteurs</a>`, 'partenaires');
  }
  const pre = preRemplirDeclaration;
  preRemplirDeclaration = null;
  const choisi = pre?.producteurId || params.get('declarer');
  zone.innerHTML = `
    <form id="form-declarer" class="carte formulaire page--etroite" novalidate>
      <h2>Déclaration après l’appel du producteur</h2>
      <p class="petit texte-doux">Étape 1 : enregistrez ce que le producteur propose. Vous vérifierez ensuite le lot (photo, pesée, critères).</p>
      <div class="champ"><label for="producteur">Producteur</label>
        <select id="producteur">${qualifies.map((p) => `<option value="${p.id}" ${p.id === choisi ? 'selected' : ''}>${esc(`${p.prenom} ${p.nom}`.trim())} — ${esc(p.village)}${p.profil_id ? '' : ' (sans smartphone)'}</option>`).join('')}</select></div>
      <div class="champ"><label for="produit">Produit</label>
        <select id="produit">${Object.entries(PRODUITS).map(([k, p]) => `<option value="${k}">${esc(p.nom)}</option>`).join('')}<option value="__autre__">Autre produit (préciser le nom)…</option></select></div>
      <div class="champ cache" id="bloc-autre-produit">
        <label for="autre-produit">Nom du produit</label>
        <input id="autre-produit" type="text" maxlength="60" placeholder="Ex. Mangue, Patate douce, Gombo, Manioc, Bissap…">
      </div>
      <div class="ligne-champs">
        <div class="champ"><label for="unite">Vendu au</label><select id="unite"><option value="sac">Sac</option><option value="kg">Kilo</option></select></div>
        <div class="champ" id="bloc-poids"><label for="poids">Poids d’un sac (kg)</label><input id="poids" type="number" min="1" step="1" value="50" inputmode="numeric"></div>
      </div>
      <div class="champ"><label for="quantite">Quantité proposée</label><input id="quantite" type="number" min="1" step="1" inputmode="numeric" required></div>
      <div class="champ"><span class="libelle">Photo(s) du produit (vérification de la qualité)</span><div id="photos-declaration"></div></div>
      <button class="btn btn--bloc" type="submit">Enregistrer et vérifier le lot</button>
    </form>`;
  const form = document.getElementById('form-declarer');
  const photos = champPhotos(document.getElementById('photos-declaration'), {
    libelle: 'Importer ou prendre une photo du produit', max: 3, id: 'photos-decl-relais'
  });
  form.addEventListener('erreur-photo', (e) => afficherMessage(e.detail, 'erreur'));
  const blocAutre = document.getElementById('bloc-autre-produit');
  const champAutre = document.getElementById('autre-produit');
  const majUnite = () => {
    const estAutre = form.produit.value === '__autre__';
    blocAutre.classList.toggle('cache', !estAutre);
    champAutre.required = estAutre;
    if (estAutre) {
      form.unite.value = 'kg';
      form.poids.value = 1;
      document.getElementById('bloc-poids').classList.add('cache');
      champAutre.focus();
      return;
    }
    const p = PRODUITS[form.produit.value];
    form.unite.value = p.unite;
    form.poids.value = p.poids;
    document.getElementById('bloc-poids').classList.toggle('cache', p.unite === 'kg');
  };
  form.produit.addEventListener('change', majUnite);
  form.unite.addEventListener('change', () => {
    const enKg = form.unite.value === 'kg';
    document.getElementById('bloc-poids').classList.toggle('cache', enKg);
    if (!enKg && Number(form.poids.value) <= 1) form.poids.value = 50;
  });
  majUnite();
  if (pre?.produit) {
    const codeExistant = Object.keys(PRODUITS).find((k) => k === pre.produit || PRODUITS[k].nom.toLowerCase() === pre.produit.toLowerCase());
    if (codeExistant) {
      form.produit.value = codeExistant;
      majUnite();
    } else {
      form.produit.value = '__autre__';
      majUnite();
      champAutre.value = pre.produit;
    }
    if (pre.unite) {
      form.unite.value = pre.unite;
      document.getElementById('bloc-poids').classList.toggle('cache', pre.unite === 'kg');
      if (pre.unite === 'sac' && Number(form.poids.value) <= 1) form.poids.value = 50;
    }
    if (pre.quantite) form.quantite.value = String(pre.quantite);
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const produitFinal = resoudreProduitSaisi(form.produit.value, champAutre.value);
    if (!produitFinal) {
      champAutre.setAttribute('aria-invalid', 'true');
      champAutre.focus();
      return afficherMessage('Précisez le nom du produit (entre 2 et 60 caractères).', 'erreur');
    }
    const quantite = Number(form.quantite.value);
    if (!Number.isInteger(quantite) || quantite < 1) return afficherMessage('Indiquez une quantité supérieure à 0.', 'erreur');
    if (!photos.fichiers().length) return afficherMessage('Ajoutez au moins une photo du produit pour vérifier la qualité.', 'erreur');
    await pendant(e.submitter, async () => {
      try {
        const { data: idLot, error } = await supabase.rpc('declarer_lot', {
          p_producteur_id: form.producteur.value,
          p_produit: produitFinal,
          p_unite: form.unite.value,
          p_poids_unitaire_kg: form.unite.value === 'kg' ? 1 : Number(form.poids.value),
          p_quantite: quantite
        });
        if (error) {
          if (form.produit.value === '__autre__' && /hors du lancement|lots_produit_check/i.test(error.message || '')) {
            return afficherMessage('Exécutez le script SQL 14_produits_personnalises.sql dans Supabase pour autoriser les autres produits.', 'erreur', 7000);
          }
          throw error;
        }
        const chemins = await envoyerPhotos(photos.fichiers(), 'verifications', idLot);
        const { error: errPhoto } = await supabase.rpc('enregistrer_photos_declaration', { p_lot_id: idLot, p_photos: chemins });
        if (errPhoto) throw errPhoto;
        location.href = `${RACINE}relais/verifier.html?id=${encodeURIComponent(idLot)}`;
      } catch (err) {
        afficherErreur(err);
      }
    }, 'Envoi de la photo…');
  });
}

// ------------------------------------------------------------------ Lots
function actionsLot(l) {
  const btns = [];
  const estExpire = l.valide_jusqu_au && new Date(l.valide_jusqu_au) <= new Date();
  if (['disponible', 'epuise'].includes(l.statut) && !estExpire) {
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
  const lots = donnees.lots.filter((l) => l.statut !== 'declare');
  if (!lots.length) return etatVide(zone, 'Aucun lot vérifié pour le moment.');
  zone.innerHTML = `<div class="tableau-conteneur"><table>
    <thead><tr><th>Produit</th><th>Producteur</th><th class="nombre">Disponible</th><th class="nombre">Réservé</th><th class="nombre">Prix de vente</th><th>Validité</th><th>Statut</th><th></th></tr></thead>
    <tbody>${lots.map((l) => `<tr>
      <td>${esc(nomProduit(l.produit))}</td><td>${esc(nomProducteur(l.producteur_id))}</td>
      <td class="nombre">${formatQuantite(l.quantite_disponible, l.unite)}</td><td class="nombre">${formatQuantite(l.quantite_reservee, l.unite)}</td>
      <td class="nombre">${l.prix_vente_unitaire ? formatFCFA(l.prix_vente_unitaire) : '—'}</td>
      <td>${l.valide_jusqu_au ? `${formatDate(l.valide_jusqu_au)} (${tempsRestant(l.valide_jusqu_au)})` : '—'}</td>
      <td>${badge(STATUTS_LOT, l.statut)}${l.motif_refus ? `<br><span class="petit texte-doux">${esc(l.motif_refus)}</span>` : ''}</td>
      <td>${actionsLot(l)}</td></tr>`).join('')}</tbody></table></div>`;
}

// ------------------------------------------------------------ Historique
function ongletHistorique() {
  const faits = donnees.bons.filter((b) => !(b.bon_statut === 'emis' || (b.bon_statut === 'confirme' && b.commande_statut === 'payee')));
  if (!faits.length) return etatVide(zone, 'Aucun enlèvement pour le moment.');
  zone.innerHTML = `<div class="tableau-conteneur"><table>
    <thead><tr><th>Commande</th><th>Produit</th><th>Producteur</th><th class="nombre">Poids contrôlé</th><th>Bon d’achat</th><th></th></tr></thead>
    <tbody>${faits.map((b) => `<tr><td>${esc(b.reference)}</td><td>${esc(nomProduit(b.produit))} · ${formatQuantite(b.quantite, b.unite)}</td>
      <td>${esc(`${b.producteur_prenom} ${b.producteur_nom}`.trim())}</td><td class="nombre">${b.poids_controle_kg ? formatPoids(b.poids_controle_kg) : '—'}</td>
      <td>${badge(STATUTS_BON, b.bon_statut)}${b.motif ? `<br><span class="petit texte-doux">${esc(b.motif)}</span>` : ''}</td>
      <td><button class="btn btn--texte btn--petit" type="button" data-action="imprimer-bon" data-id="${b.bon_id}">Bon (PDF)</button></td></tr>`).join('')}</tbody></table></div>`;
}

function dessiner() {
  ({ a_faire: ongletAFaire, demandes: ongletDemandes, declarer: ongletDeclarer, lots: ongletLots, historique: ongletHistorique }[onglet] || ongletAFaire)();
}

// --------------------------------------------------------------- Actions
zone.addEventListener('click', async (e) => {
  const fil = e.target.closest('[data-filtre-demande]');
  if (fil) {
    filtreDemandes = fil.dataset.filtreDemande;
    return ongletDemandes();
  }
  const aller = e.target.closest('[data-aller]');
  if (aller) return choisirOnglet(aller.dataset.aller);
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const bon = donnees.bons.find((x) => x.bon_id === b.dataset.id);

  if (b.dataset.action === 'confirmer-bon') {
    if (!await confirmer(`Le producteur ${bon.producteur_prenom} a confirmé par téléphone qu’il fournit ${formatQuantite(bon.quantite, bon.unite)} ?`,
      { titre: 'Confirmer le bon d’achat', oui: 'Oui, il confirme' })) return;
    const { error } = await supabase.rpc('repondre_bon', { p_bon_id: bon.bon_id, p_accepte: true });
    if (error) return afficherErreur(error);
    afficherMessage('Bon d’achat confirmé : préparez l’enlèvement.', 'succes');
    charger();
  }

  if (b.dataset.action === 'refuser-bon') {
    const motif = await demanderTexte('Pourquoi le producteur ne peut-il pas fournir ?', { titre: 'Producteur indisponible', oui: 'Enregistrer le refus', placeholder: 'Récolte déjà vendue…' });
    if (motif === null) return;
    const { error } = await supabase.rpc('repondre_bon', { p_bon_id: bon.bon_id, p_accepte: false, p_motif: motif });
    if (error) return afficherErreur(error);
    afficherMessage('Refus enregistré : AgriConnect va proposer un producteur de réserve.', 'succes');
    charger();
  }

  if (b.dataset.action === 'prendre-demande') {
    const { error } = await supabase.rpc('prendre_en_charge_demande', {
      p_demande_id: b.dataset.id,
      p_reponse: `Pris en charge par ${point.nom} : recherche en cours auprès des producteurs.`
    });
    if (error) return afficherErreur(error);
    afficherMessage('Demande prise en charge : contactez les producteurs du réseau.', 'succes');
    return charger();
  }

  if (b.dataset.action === 'chercher-producteurs') {
    const dem = donnees.demandes.find((x) => x.id === b.dataset.id);
    if (dem) return ouvrirRechercheProducteurs(dem);
  }

  if (b.dataset.action === 'repondre-demande') {
    const dem = donnees.demandes.find((x) => x.id === b.dataset.id);
    if (dem) return ouvrirReponseDemande(dem);
  }

  if (b.dataset.action === 'controler') ouvrirControle(bon);
  if (b.dataset.action === 'imprimer-bon' && bon) imprimerBonAchat(bon);

  if (b.dataset.action === 'modifier-lot' || b.dataset.action === 'renouveler-lot') {
    const lot = donnees.lots.find((x) => x.id === b.dataset.id);
    if (lot) ouvrirModifLot(lot, b.dataset.action === 'renouveler-lot');
  }

  if (b.dataset.action === 'retirer-lot') {
    const lot = donnees.lots.find((x) => x.id === b.dataset.id);
    if (!lot) return;
    const estDeclare = lot.statut === 'declare';
    if (!await confirmer(estDeclare
      ? 'Cette déclaration en attente sera annulée.'
      : 'Le lot disparaîtra immédiatement du catalogue (les commandes déjà réservées restent honorées).',
      { titre: estDeclare ? 'Annuler la déclaration ?' : 'Retirer ce lot du catalogue ?', oui: estDeclare ? 'Annuler la déclaration' : 'Retirer le lot', danger: true })) return;
    const { error } = await supabase.rpc('retirer_lot', { p_lot_id: lot.id, p_motif: estDeclare ? 'Déclaration annulée par le point relais' : 'Retiré par le point relais' });
    if (error) return afficherErreur(error);
    afficherMessage(estDeclare ? 'Déclaration annulée.' : 'Lot retiré du catalogue.', 'succes');
    charger();
  }
});

function ouvrirModifLot(lot, forcerRenouveler = false) {
  const unite = lot.unite === 'kg' ? 'kg' : 'sacs';
  const qteInit = lot.quantite_disponible || lot.quantite_declaree || 1;
  const { element, fermer } = ouvrirFenetre(`
    <h2>${forcerRenouveler ? 'Renouveler le lot' : 'Modifier le lot'}</h2>
    <p class="petit texte-doux">${esc(nomProduit(lot.produit))} · ${esc(nomProducteur(lot.producteur_id))}</p>
    <form class="formulaire" novalidate>
      <div class="champ"><label for="qte-lot">Quantité disponible (${unite})</label>
        <input id="qte-lot" type="number" min="${forcerRenouveler ? 1 : 0}" step="1" inputmode="numeric" value="${qteInit}" required></div>
      ${forcerRenouveler ? '<p class="encadre petit">La validité du lot sera prolongée à compter d’aujourd’hui et le lot réapparaîtra au catalogue.</p>'
        : '<label class="case"><input type="checkbox" id="renouveler-lot"><span>Prolonger la durée de validité à partir d’aujourd’hui</span></label>'}
      <div class="actions actions--colonne">
        <button class="btn" type="submit">${forcerRenouveler ? 'Renouveler et publier' : 'Enregistrer'}</button>
        <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
      </div>
    </form>`);
  element.querySelector('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const qte = Number(element.querySelector('#qte-lot').value);
    const renouveler = forcerRenouveler || !!element.querySelector('#renouveler-lot')?.checked;
    if (!Number.isInteger(qte) || qte < (renouveler ? 1 : 0)) {
      return afficherMessage(renouveler ? 'Indiquez une quantité supérieure à 0.' : 'La quantité doit être un entier positif ou nul.', 'erreur');
    }
    await pendant(ev.submitter, async () => {
      const { error } = await supabase.rpc('modifier_lot', { p_lot_id: lot.id, p_quantite_disponible: qte, p_renouveler: renouveler });
      if (error) return afficherErreur(error);
      fermer();
      afficherMessage(renouveler ? 'Lot renouvelé et publié au catalogue.' : 'Lot mis à jour.', 'succes');
      charger();
    }, 'Enregistrement…');
  });
}

// Contrôle à l'enlèvement : poids, conformité, photos, droit de refus
function ouvrirControle(bon) {
  const { element, fermer } = ouvrirFenetre(`
    <h2>Contrôle à l’enlèvement</h2>
    <p class="petit texte-doux">${esc(bon.reference)} · ${esc(nomProduit(bon.produit))} · ${formatQuantite(bon.quantite, bon.unite)} · livreur ${esc(bon.livreur_prenom || '')}</p>
    <form class="formulaire" novalidate>
      <div class="champ"><label for="poids-controle">Poids pesé (kg)</label>
        <input id="poids-controle" type="number" min="0.1" step="0.1" inputmode="decimal" value="${esc(bon.poids_attendu_kg)}" required>
        <p class="aide">Attendu : ${formatPoids(bon.poids_attendu_kg)}</p></div>
      <fieldset class="champ"><legend>La marchandise est-elle conforme ?</legend>
        <div class="tuiles">
          <label class="tuile"><input type="radio" name="conforme" value="oui" checked>${icone('coche')}<span>Conforme</span></label>
          <label class="tuile"><input type="radio" name="conforme" value="non">${icone('croix')}<span>Je refuse</span></label>
        </div></fieldset>
      <div class="champ cache" id="bloc-motif"><label for="motif">Motif du refus</label><textarea id="motif" placeholder="Poids insuffisant, sacs mouillés…"></textarea></div>
      <div class="champ"><span class="libelle">Photos de la marchandise</span><div id="photos-controle"></div></div>
      <div class="actions actions--colonne"><button class="btn" type="submit">Enregistrer le contrôle</button>
        <button class="btn btn--texte" type="button" data-fermer>Annuler</button></div>
    </form>`);
  const form = element.querySelector('form');
  const photos = champPhotos(element.querySelector('#photos-controle'), { libelle: 'Photographier la marchandise', max: 3, id: 'photos-ctrl' });
  form.addEventListener('change', () => element.querySelector('#bloc-motif').classList.toggle('cache', form.conforme.value === 'oui'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const conforme = form.conforme.value === 'oui';
    const poids = Number(element.querySelector('#poids-controle').value);
    const motif = element.querySelector('#motif').value.trim();
    if (!(poids > 0)) return afficherMessage('Indiquez le poids pesé.', 'erreur');
    if (!photos.fichiers().length) return afficherMessage('Ajoutez au moins une photo.', 'erreur');
    if (!conforme && !motif) return afficherMessage('Indiquez le motif du refus.', 'erreur');
    await pendant(e.submitter, async () => {
      try {
        const chemins = await envoyerPhotos(photos.fichiers(), 'enlevements', bon.commande_id);
        const { error } = await supabase.rpc('controler_enlevement', {
          p_bon_id: bon.bon_id, p_conforme: conforme, p_poids_controle_kg: poids, p_photos: chemins, p_motif: motif || null
        });
        if (error) throw error;
        fermer();
        afficherMessage(conforme ? 'Contrôle validé : le producteur est payé, la commande part en transport.'
          : 'Refus enregistré : AgriConnect remplace le producteur.', 'succes', 7000);
        charger();
      } catch (err) { afficherErreur(err); }
    }, 'Envoi…');
  });
}

function imprimerBonAchat(bon) {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bon d’achat ${esc(bon.reference)} — AgriConnect</title>
    <style>
      body { font-family: Arial, sans-serif; color: #1b241d; max-width: 640px; margin: 28px auto; font-size: 13px; }
      header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1B5E20; padding-bottom: 12px; margin-bottom: 16px; }
      h1 { color: #1B5E20; margin: 0 0 4px; font-size: 21px; }
      .infos { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; }
      .boite { border: 1px solid #d7ded8; border-radius: 6px; padding: 10px 12px; }
      .boite h2 { margin: 0 0 6px; font-size: 12px; text-transform: uppercase; color: #1B5E20; }
      .boite p { margin: 2px 0; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; }
      th, td { border-bottom: 1px solid #d7ded8; padding: 8px 6px; text-align: left; }
      th { background: #eef5ef; font-weight: 700; }
      .nombre { text-align: right; white-space: nowrap; }
      .total td { border-top: 2px solid #1b241d; border-bottom: 0; font-size: 15px; font-weight: 700; padding-top: 10px; }
      .signatures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 28px; }
      .sig { border: 1px dashed #b5c2b7; border-radius: 6px; padding: 10px; min-height: 68px; font-size: 11px; color: #555; }
    </style></head><body>
    <header>
      <div><h1>AgriConnect Sénégal</h1><p style="margin:0;color:#555">Point relais : ${esc(point.nom)} (${esc(point.commune)})</p></div>
      <div style="text-align:right"><strong>BON D’ACHAT PRODUCTEUR</strong><br>Commande ${esc(bon.reference)}<br>Émis le ${esc(formatDateHeure(bon.created_at))}</div>
    </header>
    <div class="infos">
      <div class="boite">
        <h2>Producteur</h2>
        <p><strong>${esc(`${bon.producteur_prenom} ${bon.producteur_nom}`.trim())}</strong></p>
        <p>Tél. : ${esc(formatTelephone(bon.producteur_telephone))}</p>
        <p>Statut bon : ${esc(STATUTS_BON[bon.bon_statut]?.libelle || bon.bon_statut)}</p>
      </div>
      <div class="boite">
        <h2>Enlèvement &amp; transport</h2>
        <p>Livreur : ${esc(bon.livreur_prenom || '—')}</p>
        <p>Créneau : ${esc(bon.creneau || '—')}</p>
        <p>Poids attendu : ${esc(formatPoids(bon.poids_attendu_kg))}</p>
        ${bon.poids_controle_kg ? `<p>Poids contrôlé : <strong>${esc(formatPoids(bon.poids_controle_kg))}</strong></p>` : ''}
      </div>
    </div>
    <table>
      <thead><tr><th>Produit</th><th class="nombre">Quantité</th><th class="nombre">Montant producteur</th></tr></thead>
      <tbody>
        <tr><td>${esc(nomProduit(bon.produit))}</td><td class="nombre">${esc(formatQuantite(bon.quantite, bon.unite))}</td><td class="nombre">${esc(formatFCFA(bon.montant))}</td></tr>
        <tr class="total"><td colspan="2">Net à verser au producteur (après contrôle conforme)</td><td class="nombre">${esc(formatFCFA(bon.montant))}</td></tr>
      </tbody>
    </table>
    <div class="signatures">
      <div class="sig"><strong>Producteur</strong><br>Signature / empreinte</div>
      <div class="sig"><strong>Point relais</strong><br>Contrôle &amp; cachet</div>
      <div class="sig"><strong>Livreur</strong><br>Prise en charge</div>
    </div>
  </body></html>`;
  const cadre = document.createElement('iframe');
  cadre.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(cadre);
  cadre.contentDocument.open();
  cadre.contentDocument.write(html);
  cadre.contentDocument.close();
  cadre.contentWindow.focus();
  cadre.contentWindow.print();
  setTimeout(() => cadre.remove(), 2000);
}

// Recherche sur l'ensemble des producteurs qualifiés du réseau AgriConnect
async function ouvrirRechercheProducteurs(dem) {
  const { element, fermer } = ouvrirFenetre(`
    <h2>Rechercher « ${esc(nomProduit(dem.produit))} »</h2>
    <p class="petit texte-doux">Ensemble des producteurs qualifiés du réseau AgriConnect (${formatQuantite(dem.quantite, dem.unite)} demandés).</p>
    <div class="champ" style="margin-bottom:12px">
      <label class="sr-only" for="q-prods-reseau">Filtrer les producteurs</label>
      <input id="q-prods-reseau" type="search" placeholder="Filtrer par nom, village, commune ou produit habituel…">
    </div>
    <div id="liste-prods-reseau" class="recherche-prods-liste"><div class="chargement">Recherche sur tout le réseau…</div></div>
    <div class="actions" style="margin-top:12px"><button class="btn btn--texte btn--bloc" type="button" data-fermer>Fermer</button></div>`);

  const zoneRes = element.querySelector('#liste-prods-reseau');
  const champQ = element.querySelector('#q-prods-reseau');
  let tous = [];

  const { data, error } = await supabase.rpc('rechercher_producteurs_reseau', { p_terme: '' });
  if (error) {
    zoneRes.innerHTML = `<p class="encadre encadre--erreur petit">${esc(error.message || 'Impossible de charger les producteurs du réseau.')}</p>`;
    return;
  }
  tous = data || [];

  const afficher = () => {
    const q = champQ.value.trim().toLowerCase();
    const filtres = tous.filter((p) => {
      if (!q) return true;
      const txt = `${p.prenom} ${p.nom} ${p.village} ${p.commune} ${p.point_relais_nom || ''} ${(p.produits_habituels || []).map(nomProduit).join(' ')}`.toLowerCase();
      return txt.includes(q);
    });
    if (!filtres.length) {
      zoneRes.innerHTML = '<p class="petit texte-doux centre">Aucun producteur ne correspond à ce filtre.</p>';
      return;
    }
    zoneRes.innerHTML = filtres.map((p) => {
      const nomComplet = `${p.prenom} ${p.nom}`.trim();
      const initiales = `${(p.prenom || '')[0] || ''}${(p.nom || '')[0] || ''}`.toUpperCase() || 'P';
      return `
      <div class="prod-reseau ${p.est_mon_producteur ? 'prod-reseau--local' : ''}">
        <div class="prod-reseau__haut">
          <div class="prod-reseau__identite">
            <span class="avatar prod-reseau__avatar">${esc(initiales)}</span>
            <div>
              <strong>${esc(nomComplet)}</strong>
              <p class="petit texte-doux" style="margin:2px 0 0">${esc(p.village)}${p.commune ? `, ${esc(p.commune)}` : ''}${p.point_relais_nom ? ` · ${esc(p.point_relais_nom)}` : ''}</p>
            </div>
          </div>
          <span class="badge ${p.est_mon_producteur ? 'badge--succes' : 'badge--info'}">${p.est_mon_producteur ? 'Votre relais' : esc(p.point_relais_commune || p.point_relais_nom || 'Autre relais')}</span>
        </div>
        ${p.produits_habituels?.length ? `<div class="prod-reseau__chips">${p.produits_habituels.map((pr) => `<span class="prod-reseau__chip">${esc(nomProduit(pr))}</span>`).join('')}</div>` : ''}
        <div class="prod-reseau__actions">
          ${p.telephone ? `<a class="btn btn--secondaire btn--petit" href="tel:+${esc(p.telephone)}">${icone('telephone')}Appeler (${esc(formatTelephone(p.telephone))})</a>` : ''}
          ${p.est_mon_producteur ? `<button class="btn btn--petit" type="button" data-declarer-pour="${p.id}">${icone('plus')}Déclarer « ${esc(nomProduit(dem.produit))} »</button>` : ''}
        </div>
      </div>`;
    }).join('');
  };

  champQ.addEventListener('input', afficher);
  zoneRes.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-declarer-pour]');
    if (!btn) return;
    preRemplirDeclaration = {
      producteurId: btn.dataset.declarerPour,
      produit: dem.produit,
      quantite: dem.quantite,
      unite: dem.unite
    };
    fermer();
    choisirOnglet('declarer');
  });
  afficher();
}

// Marque une demande client comme disponible (avec lien vers un lot vérifié)
function ouvrirReponseDemande(dem) {
  const lotsDispo = donnees.lots.filter((l) => l.statut === 'disponible');
  const norm = (s) => String(s || '').toLowerCase();
  const tries = [...lotsDispo].sort((a, b) => {
    const ma = norm(nomProduit(a.produit)).includes(norm(dem.produit)) ? 0 : 1;
    const mb = norm(nomProduit(b.produit)).includes(norm(dem.produit)) ? 0 : 1;
    return ma - mb;
  });

  const { element, fermer } = ouvrirFenetre(`
    <h2>Marquer « ${esc(nomProduit(dem.produit))} » disponible</h2>
    <p class="petit texte-doux">Associez le lot vérifié au catalogue pour que le client puisse le commander immédiatement.</p>
    <form class="formulaire" id="form-rep-demande" novalidate>
      <div class="champ">
        <label for="rep-lot">Lot disponible au catalogue</label>
        <select id="rep-lot">
          ${tries.map((l) => `<option value="${l.id}">${esc(nomProduit(l.produit))} — ${formatQuantite(l.quantite_disponible, l.unite)} · ${formatFCFA(l.prix_vente_unitaire)} (${esc(nomProducteur(l.producteur_id))})</option>`).join('')}
          <option value="">Aucun lot lié (message simple uniquement)</option>
        </select>
        ${!tries.length ? '<p class="aide">Publiez d’abord le lot vérifié via l’onglet « Déclarer un lot » pour que le client puisse commander en 1 clic.</p>' : ''}
      </div>
      <div class="champ">
        <label for="rep-msg">Message au client</label>
        <textarea id="rep-msg" placeholder="Ex. Produit trouvé chez un producteur de Mboro et publié au catalogue !">Produit trouvé et publié au catalogue : vous pouvez le commander dès maintenant.</textarea>
      </div>
      <div class="actions actions--colonne">
        <button class="btn btn--accent" type="submit">Notifier le client</button>
        <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
      </div>
    </form>`);

  element.querySelector('#form-rep-demande').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const lotId = element.querySelector('#rep-lot').value || null;
    const msg = element.querySelector('#rep-msg').value.trim();
    await pendant(ev.submitter, async () => {
      const { error } = await supabase.rpc('repondre_demande_produit', {
        p_demande_id: dem.id,
        p_lot_id: lotId,
        p_reponse: msg
      });
      if (error) return afficherErreur(error);
      fermer();
      afficherMessage('Client notifié : le produit est marqué disponible !', 'succes');
      charger();
    }, 'Envoi…');
  });
}

if (params.get('verifie')) afficherMessage('Lot vérifié : il est au catalogue.', 'succes');
boutonsOnglets.querySelectorAll('[data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === onglet)));
charger();
ecouterTempsReel('relais-tableau', ['lots', 'bons_achat', 'commandes', 'demandes_produits'], charger, { peutActualiser: () => onglet !== 'declarer' });
