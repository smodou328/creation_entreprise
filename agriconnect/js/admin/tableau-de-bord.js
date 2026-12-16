// =====================================================================
// AgriConnect — tableau-de-bord.js                              (Lot 6)
// Commandes par statut, montant livré, marges, commissions de transport,
// rémunérations des points relais, remboursements, fonds de réserve.
// Tous les chiffres viennent de la fonction stats_tableau_bord().
// =====================================================================

import { lien } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout, majCompteur } from '../commun/layout.js';
import { esc, formatFCFA, formatNombre } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { afficherErreur, etatVide, pendant } from '../commun/ui.js';
import { STATUTS_COMMANDE } from '../commun/statuts.js';

const profil = await exigerRole(['admin']);
afficherLayout(profil);

const couleur = (nom) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();
const graphiques = {};

async function charger() {
  const [{ data: s, error }, { data: bonsARemplacer }] = await Promise.all([
    supabase.rpc('stats_tableau_bord'),
    supabase.from('bons_achat').select('id, commande_id, statut').in('statut', ['refuse', 'non_conforme'])
  ]);
  if (error) {
    afficherErreur(error);
    return etatVide(document.getElementById('indicateurs'), 'Impossible de charger le tableau de bord.', '', 'alerte');
  }

  // Bons refusés dont la commande n'a pas encore de nouveau bon
  let aRemplacer = 0;
  if (bonsARemplacer?.length) {
    const ids = [...new Set(bonsARemplacer.map((b) => b.commande_id))];
    const [{ data: actifs }, { data: cmds }] = await Promise.all([
      supabase.from('bons_achat').select('commande_id').in('commande_id', ids).in('statut', ['emis', 'confirme', 'enleve']),
      supabase.from('commandes').select('id, statut').in('id', ids)
    ]);
    const avecBon = new Set((actifs || []).map((b) => b.commande_id));
    aRemplacer = (cmds || []).filter((c) => c.statut === 'payee' && !avecBon.has(c.id)).length;
  }

  const alertes = [];
  if (s.incidents_ouverts) alertes.push([lien('/admin/incidents.html'), `${s.incidents_ouverts} incident${s.incidents_ouverts > 1 ? 's' : ''} à traiter`]);
  if (aRemplacer) alertes.push([lien('/admin/commandes.html?statut=payee'), `${aRemplacer} commande${aRemplacer > 1 ? 's' : ''} : producteur à remplacer`]);
  if (s.partenaires_en_alerte) alertes.push([lien('/admin/partenaires.html'), `${s.partenaires_en_alerte} partenaire${s.partenaires_en_alerte > 1 ? 's' : ''} au seuil d’incidents`]);
  if (s.fonds_reserve < s.fonds_reserve_initial * 0.5) alertes.push([lien('/admin/parametres.html'), 'Fonds de réserve sous la moitié de son niveau de départ']);
  document.getElementById('alertes').innerHTML = alertes.map(([href, texte]) =>
    `<a class="alerte-ligne" href="${href}">${icone('alerte')}<span>${esc(texte)}</span>${icone('droite')}</a>`).join('');
  majCompteur('incidents', s.incidents_ouverts);

  const revenu = s.marges + s.commissions_transport - s.remunerations_relais;
  const indicateurs = [
    ['Revenu net AgriConnect', formatFCFA(revenu), true],
    ['Montant total livré', formatFCFA(s.total_livre)],
    ['Marges sur les produits', formatFCFA(s.marges)],
    ['Commissions de transport', formatFCFA(s.commissions_transport)],
    ['Rémunérations des points relais', formatFCFA(s.remunerations_relais)],
    ['Remboursements', formatFCFA(s.remboursements)],
    ['Fonds de réserve', formatFCFA(s.fonds_reserve)],
    ['Lots au catalogue', formatNombre(s.lots_disponibles)]
  ];
  document.getElementById('indicateurs').innerHTML = indicateurs.map(([libelle, valeur, fort]) =>
    `<div class="indicateur ${fort ? 'indicateur--fort' : ''}"><div class="indicateur__libelle">${libelle}</div><div class="indicateur__valeur">${valeur}</div></div>`).join('');

  document.getElementById('detail-montants').innerHTML = `<div class="tableau-conteneur"><table><tbody>
    <tr><td>Commandes payées (hors remboursées)</td><td class="nombre">${formatNombre(s.nb_commandes_payees)} / ${formatNombre(s.nb_commandes)}</td></tr>
    <tr><td>Encaissé auprès des clients, net</td><td class="nombre">${formatFCFA(s.total_livre)}</td></tr>
    <tr><td>Versé aux producteurs (après contrôle)</td><td class="nombre">${formatFCFA(s.paiements_producteurs)}</td></tr>
    <tr><td>Versé aux livreurs (après livraison)</td><td class="nombre">${formatFCFA(s.paiements_livreurs)}</td></tr>
    <tr><td>Rémunérations des points relais</td><td class="nombre">${formatFCFA(s.remunerations_relais)}</td></tr>
    <tr><td>Remboursements (faute d’AgriConnect)</td><td class="nombre">${formatFCFA(s.remboursements)}</td></tr>
    <tr><td>Fonds de réserve : départ ${formatFCFA(s.fonds_reserve_initial)} − remboursements</td><td class="nombre"><strong>${formatFCFA(s.fonds_reserve)}</strong></td></tr>
  </tbody></table></div>`;

  dessinerGraphiques(s);
}

function dessinerGraphiques(s) {
  if (!window.Chart) {
    document.querySelectorAll('.graphique__zone').forEach((z) => {
      z.innerHTML = '<p class="petit texte-doux">Graphique indisponible hors connexion (Chart.js non chargé).</p>';
    });
    return;
  }
  const vert = couleur('--color-agri-vert');
  const accent = couleur('--color-agri-accent');
  const texte = couleur('--color-agri-texte');
  const bordure = couleur('--color-agri-bordure');
  Chart.defaults.font.family = couleur('--font-texte');
  Chart.defaults.color = texte;
  Object.values(graphiques).forEach((g) => g.destroy());

  const jours = s.revenus_par_jour || [];
  graphiques.revenus = new Chart(document.getElementById('graphique-revenus'), {
    type: 'bar',
    data: {
      labels: jours.map((j) => j.jour.slice(8, 10) + '/' + j.jour.slice(5, 7)),
      datasets: [
        { label: 'Marges', data: jours.map((j) => j.marges), backgroundColor: vert, borderRadius: 4, stack: 'r' },
        { label: 'Commissions de transport', data: jours.map((j) => j.commissions), backgroundColor: accent, borderRadius: 4, stack: 'r' }
      ]
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label} : ${formatFCFA(c.raw)}` } } },
      scales: { x: { grid: { display: false } }, y: { grid: { color: bordure }, ticks: { callback: (v) => formatNombre(v) } } }
    }
  });

  const statuts = Object.keys(STATUTS_COMMANDE).filter((k) => s.commandes_par_statut?.[k]);
  graphiques.statuts = new Chart(document.getElementById('graphique-statuts'), {
    type: 'bar',
    data: {
      labels: statuts.map((k) => STATUTS_COMMANDE[k].libelle),
      datasets: [{ label: 'Commandes', data: statuts.map((k) => s.commandes_par_statut[k]), backgroundColor: vert, borderRadius: 4 }]
    },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { grid: { color: bordure }, ticks: { precision: 0 } }, y: { grid: { display: false } } }
    }
  });
}

document.getElementById('actualiser').addEventListener('click', (e) => pendant(e.currentTarget, charger, 'Actualisation…'));
// Chart.js est chargé avec « defer » : on attend la fin du chargement de la page
if (document.readyState === 'complete') charger();
else window.addEventListener('load', charger, { once: true });
