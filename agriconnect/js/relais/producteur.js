// =====================================================================
// AgriConnect — producteur.js                                   (Lot 3)
// Espace du producteur équipé d'un smartphone : bons d'achat à
// confirmer ou refuser, lots et validité, déclaration, paiements.
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout, majCompteur } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatDate, formatDateHeure, tempsRestant } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, demanderTexte, activerOnglets, pendant } from '../commun/ui.js';
import { STATUTS_LOT, STATUTS_BON, PRODUITS, badge, nomProduit } from '../commun/statuts.js';

const profil = await exigerRole(['producteur']);
afficherLayout(profil);

const zone = document.getElementById('zone-onglet');
let onglet = 'bons';
const d = { fiche: null, point: null, lots: [], bons: [], paiements: [] };

activerOnglets(document.getElementById('onglets'), (o) => { onglet = o; dessiner(); });

async function charger() {
  const { data: fiche } = await supabase.from('producteurs').select('*').eq('profil_id', profil.id).maybeSingle();
  d.fiche = fiche;
  if (!fiche) {
    document.getElementById('entete-producteur').innerHTML = `${icone('feuille')}<div><h1>${esc(profil.prenom)}</h1><p>Fiche producteur introuvable</p></div>`;
    return etatVide(zone, 'Votre fiche producteur n’existe pas encore : contactez AgriConnect.', '', 'alerte');
  }
  const [point, lots, bons, mvts] = await Promise.all([
    supabase.from('points').select('nom, commune, horaires').eq('id', fiche.point_relais_id).maybeSingle(),
    supabase.from('lots').select('*').eq('producteur_id', fiche.id).order('created_at', { ascending: false }),
    supabase.from('bons_achat').select('*').eq('producteur_id', fiche.id).order('created_at', { ascending: false }),
    supabase.from('mouvements').select('*').eq('type', 'paiement_producteur').eq('beneficiaire_id', fiche.id).order('created_at', { ascending: false })
  ]);
  d.point = point.data;
  d.lots = lots.data || [];
  d.bons = bons.data || [];
  d.paiements = mvts.data || [];

  document.getElementById('entete-producteur').innerHTML = `${icone('feuille')}<div><h1>${esc(`${fiche.prenom} ${fiche.nom}`.trim())}</h1>
    <p>${esc(fiche.village)} · point relais : ${esc(d.point?.nom || '—')}</p></div>`;
  document.getElementById('bandeau-qualification').innerHTML = fiche.qualifie ? '' :
    `<p class="encadre encadre--accent section">${icone('info', 'sr-only')}<strong>En attente de qualification.</strong> AgriConnect vérifie votre exploitation avant votre première vente. Vous pourrez ensuite déclarer vos lots.</p>`;

  const aConfirmer = d.bons.filter((b) => b.statut === 'emis').length;
  document.getElementById('n-bons').textContent = aConfirmer;
  majCompteur('bons', aConfirmer);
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

function ongletLots() {
  if (!d.lots.length) return etatVide(zone, 'Aucun lot déclaré.', '', 'feuille');
  zone.innerHTML = `<div class="tableau-conteneur"><table>
    <thead><tr><th>Produit</th><th class="nombre">Disponible</th><th class="nombre">Prix producteur</th><th>Validité</th><th>Statut</th></tr></thead>
    <tbody>${d.lots.map((l) => `<tr><td>${esc(nomProduit(l.produit))}</td><td class="nombre">${formatQuantite(l.statut === 'declare' ? l.quantite_declaree : l.quantite_disponible, l.unite)}</td>
      <td class="nombre">${l.prix_achat_unitaire ? formatFCFA(l.prix_achat_unitaire) : '—'}</td>
      <td>${l.valide_jusqu_au ? `${formatDate(l.valide_jusqu_au)} (${tempsRestant(l.valide_jusqu_au)})` : 'à vérifier'}</td>
      <td>${badge(STATUTS_LOT, l.statut)}${l.motif_refus ? `<br><span class="petit texte-doux">${esc(l.motif_refus)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

function ongletDeclarer() {
  if (!d.fiche?.qualifie) return etatVide(zone, 'Vous pourrez déclarer vos lots dès qu’AgriConnect vous aura qualifié.', '', 'horloge');
  zone.innerHTML = `
    <form id="form-declarer" class="carte formulaire page--etroite" novalidate>
      <h2>Déclarer un produit disponible</h2>
      <p class="petit texte-doux">Votre point relais (${esc(d.point?.nom || '')}) vérifiera le lot : photo, pesée, critères. Il apparaîtra ensuite au catalogue.</p>
      <div class="champ"><label for="produit">Produit</label>
        <select id="produit">${Object.entries(PRODUITS).map(([k, p]) => `<option value="${k}">${esc(p.nom)}</option>`).join('')}</select></div>
      <div class="ligne-champs">
        <div class="champ"><label for="unite">Vendu au</label><select id="unite"><option value="sac">Sac</option><option value="kg">Kilo</option></select></div>
        <div class="champ" id="bloc-poids"><label for="poids">Poids d’un sac (kg)</label><input id="poids" type="number" min="1" value="50" inputmode="numeric"></div>
      </div>
      <div class="champ"><label for="quantite">Quantité disponible</label><input id="quantite" type="number" min="1" step="1" inputmode="numeric" required></div>
      <button class="btn btn--bloc" type="submit">Déclarer</button>
    </form>`;
  const f = document.getElementById('form-declarer');
  const maj = () => {
    const p = PRODUITS[f.produit.value];
    f.unite.value = p.unite;
    f.poids.value = p.poids;
    document.getElementById('bloc-poids').classList.toggle('cache', p.unite === 'kg');
  };
  f.produit.addEventListener('change', maj);
  f.unite.addEventListener('change', () => document.getElementById('bloc-poids').classList.toggle('cache', f.unite.value === 'kg'));
  maj();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = Number(f.quantite.value);
    if (!Number.isInteger(q) || q < 1) return afficherMessage('Indiquez une quantité supérieure à 0.', 'erreur');
    await pendant(e.submitter, async () => {
      const { error } = await supabase.rpc('declarer_lot', {
        p_producteur_id: d.fiche.id, p_produit: f.produit.value, p_unite: f.unite.value,
        p_poids_unitaire_kg: f.unite.value === 'kg' ? 1 : Number(f.poids.value), p_quantite: q
      });
      if (error) return afficherErreur(error);
      afficherMessage('Déclaration envoyée à votre point relais, qui va vérifier le lot.', 'succes', 7000);
      onglet = 'lots';
      document.querySelectorAll('#onglets [data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === 'lots')));
      charger();
    }, 'Envoi…');
  });
}

function ongletPaiements() {
  if (!d.paiements.length) return etatVide(zone, 'Aucun paiement pour le moment.', '', 'portefeuille');
  zone.innerHTML = `<div class="tableau-conteneur"><table><thead><tr><th>Date</th><th>Référence</th><th class="nombre">Montant</th></tr></thead>
    <tbody>${d.paiements.map((m) => `<tr><td>${formatDateHeure(m.created_at)}</td><td>${esc(m.reference)}</td><td class="nombre">${formatFCFA(m.montant)}</td></tr>`).join('')}</tbody></table></div>`;
}

function dessiner() {
  ({ bons: ongletBons, lots: ongletLots, declarer: ongletDeclarer, paiements: ongletPaiements }[onglet])();
}

zone.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  if (b.dataset.action === 'confirmer') {
    if (!await confirmer('Vous fournissez cette quantité, au prix convenu, au point relais.', { titre: 'Confirmer le bon d’achat', oui: 'Je confirme' })) return;
    const { error } = await supabase.rpc('repondre_bon', { p_bon_id: b.dataset.id, p_accepte: true });
    if (error) return afficherErreur(error);
    afficherMessage('Bon confirmé : apportez la marchandise au point relais.', 'succes');
  } else {
    const motif = await demanderTexte('Pourquoi ne pouvez-vous pas fournir ?', { titre: 'Je suis indisponible', oui: 'Envoyer' });
    if (motif === null) return;
    const { error } = await supabase.rpc('repondre_bon', { p_bon_id: b.dataset.id, p_accepte: false, p_motif: motif });
    if (error) return afficherErreur(error);
    afficherMessage('Refus enregistré.', 'succes');
  }
  charger();
});

charger();
