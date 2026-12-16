// =====================================================================
// AgriConnect — commandes.js (admin)                            (Lot 6)
// Commandes et bons d'achat ; remplacement d'un producteur défaillant
// par un lot de réserve du même produit (règle 7).
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatDate, formatDateHeure } from '../commun/format.js';
import { etatVide, afficherErreur, afficherMessage, ouvrirFenetre, pendant } from '../commun/ui.js';
import { STATUTS_COMMANDE, STATUTS_BON, badge, nomProduit } from '../commun/statuts.js';

const profil = await exigerRole(['admin']);
afficherLayout(profil);

const zone = document.getElementById('zone-commandes');
const filtreStatut = document.getElementById('filtre-statut');
const filtreRef = document.getElementById('filtre-ref');
Object.entries(STATUTS_COMMANDE).forEach(([k, v]) => filtreStatut.insertAdjacentHTML('beforeend', `<option value="${k}">${esc(v.libelle)}</option>`));
filtreStatut.value = new URLSearchParams(location.search).get('statut') || '';

const COLONNES = 'id, reference, client_id, lot_id, quantite, mode_reception, zone, creneau, livreur_id, prix_produits, prix_transport, total_livre, paye_le, statut, created_at';
const d = { commandes: [], bons: [], lots: {}, producteurs: {}, profils: {} };

async function charger() {
  let req = supabase.from('commandes').select(COLONNES).order('created_at', { ascending: false }).limit(200);
  if (filtreStatut.value) req = req.eq('statut', filtreStatut.value);
  if (filtreRef.value.trim()) req = req.ilike('reference', `%${filtreRef.value.trim().replace(/[%,()]/g, '')}%`);
  const { data: commandes, error } = await req;
  if (error) {
    afficherErreur(error);
    return etatVide(zone, 'Impossible de charger les commandes.', '', 'alerte');
  }
  d.commandes = commandes;
  const ids = commandes.map((c) => c.id);
  const [bons, lots, prods, profs] = await Promise.all([
    ids.length ? supabase.from('bons_achat').select('*').in('commande_id', ids).order('created_at') : { data: [] },
    supabase.from('lots').select('id, produit, unite, poids_unitaire_kg, producteur_id, point_relais_id, statut, quantite_disponible, prix_achat_unitaire, valide_jusqu_au'),
    supabase.from('producteurs').select('id, nom, prenom, village, qualifie, statut'),
    supabase.from('profils').select('id, prenom, nom, role')
  ]);
  d.bons = bons.data || [];
  d.lots = Object.fromEntries((lots.data || []).map((x) => [x.id, x]));
  d.producteurs = Object.fromEntries((prods.data || []).map((x) => [x.id, x]));
  d.profils = Object.fromEntries((profs.data || []).map((x) => [x.id, x]));
  dessiner();
}

const nomPersonne = (id) => { const p = d.profils[id]; return p ? `${p.prenom} ${p.nom}`.trim() : '—'; };
const nomProd = (id) => { const p = d.producteurs[id]; return p ? `${p.prenom} ${p.nom}`.trim() : '—'; };

function aRemplacer(c) {
  const bons = d.bons.filter((b) => b.commande_id === c.id);
  return c.statut === 'payee' && bons.length && !bons.some((b) => ['emis', 'confirme', 'enleve'].includes(b.statut))
    ? bons.filter((b) => ['refuse', 'non_conforme'].includes(b.statut)).pop() : null;
}

function dessiner() {
  if (!d.commandes.length) return etatVide(zone, 'Aucune commande pour ces filtres.', '', 'commandes');
  zone.innerHTML = `<div class="tableau-conteneur"><table>
    <thead><tr><th>Référence</th><th>Client</th><th>Produit</th><th class="nombre">Prix livré</th><th>Livreur</th><th>Bons d’achat</th><th>Statut</th><th></th></tr></thead>
    <tbody>${d.commandes.map((c) => {
      const lot = d.lots[c.lot_id];
      const bons = d.bons.filter((b) => b.commande_id === c.id);
      const remplacer = aRemplacer(c);
      return `<tr>
        <td><strong>${esc(c.reference)}</strong><br><span class="petit texte-doux">${formatDate(c.created_at)}</span></td>
        <td>${esc(nomPersonne(c.client_id))}</td>
        <td>${esc(nomProduit(lot?.produit))} · ${formatQuantite(c.quantite, lot?.unite)}</td>
        <td class="nombre">${c.total_livre ? formatFCFA(c.total_livre) : '—'}</td>
        <td>${c.livreur_id ? esc(nomPersonne(c.livreur_id)) : '—'}</td>
        <td>${bons.map((b) => `<div class="petit">${esc(nomProd(b.producteur_id))} ${badge(STATUTS_BON, b.statut)}</div>`).join('') || '—'}</td>
        <td>${badge(STATUTS_COMMANDE, c.statut)}</td>
        <td><div class="cellule-actions">
          ${remplacer ? `<button class="btn btn--petit" type="button" data-action="remplacer" data-bon="${remplacer.id}" data-id="${c.id}">Remplacer le producteur</button>` : ''}
          <button class="btn btn--texte btn--petit" type="button" data-action="suivi" data-id="${c.id}">Suivi</button></div></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

zone.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const c = d.commandes.find((x) => x.id === b.dataset.id);

  if (b.dataset.action === 'suivi') {
    const { data: suivis } = await supabase.from('suivis').select('statut, commentaire, created_at').eq('commande_id', c.id).order('created_at');
    ouvrirFenetre(`<h2>Suivi ${esc(c.reference)}</h2>
      <ol class="suivi">${(suivis || []).map((s) => `<li><strong>${esc(s.commentaire)}</strong><time>${formatDateHeure(s.created_at)}</time></li>`).join('')}</ol>
      <button class="btn btn--bloc" type="button" data-fermer>Fermer</button>`);
  }

  if (b.dataset.action === 'remplacer') {
    const bon = d.bons.find((x) => x.id === b.dataset.bon);
    const ancien = d.lots[bon.lot_id];
    const poids = bon.quantite * ancien.poids_unitaire_kg;
    const reserves = Object.values(d.lots).filter((l) => l.produit === ancien.produit && l.statut === 'disponible'
      && l.producteur_id !== bon.producteur_id && new Date(l.valide_jusqu_au) > new Date()
      && l.quantite_disponible * l.poids_unitaire_kg >= poids
      && d.producteurs[l.producteur_id]?.qualifie && d.producteurs[l.producteur_id]?.statut === 'actif');
    const { element, fermer } = ouvrirFenetre(`
      <h2>Remplacer le producteur</h2>
      <p class="petit texte-doux">${esc(c.reference)} · ${esc(nomProduit(ancien.produit))} · ${formatQuantite(bon.quantite, ancien.unite)}. Producteur défaillant : ${esc(nomProd(bon.producteur_id))}${bon.motif ? ` (${esc(bon.motif)})` : ''}.
        Le prix payé par le client ne change pas ; AgriConnect absorbe l’écart.</p>
      ${reserves.length ? `<form class="formulaire"><fieldset class="champ"><legend>Lot de réserve</legend><div class="liste-cases">
        ${reserves.map((l, i) => `<label class="case"><input type="radio" name="lot" value="${l.id}" ${i === 0 ? 'checked' : ''}>
          <span>${esc(nomProd(l.producteur_id))} — ${formatQuantite(l.quantite_disponible, l.unite)} à ${formatFCFA(l.prix_achat_unitaire)} / ${l.unite === 'kg' ? 'kg' : 'sac'}</span></label>`).join('')}
        </div></fieldset>
        <div class="actions actions--colonne"><button class="btn" type="submit">Émettre le nouveau bon d’achat</button>
        <button class="btn btn--texte" type="button" data-fermer>Annuler</button></div></form>`
        : '<p class="encadre encadre--accent">Aucun lot de réserve disponible pour ce produit et cette quantité. Traitez la commande par un remboursement (page Incidents).</p><button class="btn btn--bloc" type="button" data-fermer>Fermer</button>'}`);
    element.querySelector('form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await pendant(ev.submitter, async () => {
        const { error } = await supabase.rpc('remplacer_producteur', { p_bon_id: bon.id, p_lot_reserve_id: ev.target.lot.value });
        if (error) return afficherErreur(error);
        fermer();
        afficherMessage('Nouveau bon d’achat émis au producteur de réserve.', 'succes');
        charger();
      }, 'Émission…');
    });
  }
});

filtreStatut.addEventListener('change', charger);
let minuterie;
filtreRef.addEventListener('input', () => { clearTimeout(minuterie); minuterie = setTimeout(charger, 300); });
charger();
