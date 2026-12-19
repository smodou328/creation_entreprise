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
import { esc, formatFCFA, formatNombre, formatDateHeure } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { afficherErreur, afficherMessage, etatVide, pendant } from '../commun/ui.js';
import { STATUTS_COMMANDE, TYPES_MOUVEMENT, MOYENS_PAIEMENT, badge } from '../commun/statuts.js';

const profil = await exigerRole(['admin']);
afficherLayout(profil);

const couleur = (nom) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();
const graphiques = {};
const journal = { mouvements: [], commandes: {}, profils: {}, producteurs: {} };

const filtreDu = document.getElementById('filtre-du');
const filtreAu = document.getElementById('filtre-au');
const filtreType = document.getElementById('filtre-type');
const filtreRef = document.getElementById('filtre-ref');
Object.entries(TYPES_MOUVEMENT).forEach(([k, v]) => {
  filtreType.insertAdjacentHTML('beforeend', `<option value="${k}">${esc(v.libelle)}</option>`);
});

async function charger() {
  const [{ data: s, error }, { data: bonsARemplacer }, { data: codesBloques }, mvts, cmds, profs, prods] = await Promise.all([
    supabase.rpc('stats_tableau_bord'),
    supabase.from('bons_achat').select('id, commande_id, statut').in('statut', ['refuse', 'non_conforme']),
    supabase.from('v_codes_admin').select('commande_id').gte('nb_essais', 5),
    supabase.from('mouvements').select('*').order('created_at', { ascending: false }).limit(1000),
    supabase.from('commandes').select('id, reference').limit(1000),
    supabase.from('profils').select('id, prenom, nom'),
    supabase.from('producteurs').select('id, prenom, nom')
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
  if (codesBloques?.length) alertes.push([lien('/admin/commandes.html?statut=en_transport'), `${codesBloques.length} code${codesBloques.length > 1 ? 's' : ''} de retrait bloqué${codesBloques.length > 1 ? 's' : ''} à débloquer`]);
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

  journal.mouvements = mvts.data || [];
  journal.commandes = Object.fromEntries((cmds.data || []).map((c) => [c.id, c.reference]));
  journal.profils = Object.fromEntries((profs.data || []).map((p) => [p.id, `${p.prenom} ${p.nom}`.trim()]));
  journal.producteurs = Object.fromEntries((prods.data || []).map((p) => [p.id, `${p.prenom} ${p.nom}`.trim()]));
  dessinerJournal();
}

function nomBeneficiaire(m) {
  if (m.beneficiaire_type === 'agriconnect') return 'AgriConnect';
  if (m.beneficiaire_type === 'producteur') return journal.producteurs[m.beneficiaire_id] || 'Producteur';
  return journal.profils[m.beneficiaire_id] || m.beneficiaire_type || '—';
}

function mouvementsFiltres() {
  const du = filtreDu.value ? new Date(`${filtreDu.value}T00:00:00`) : null;
  const au = filtreAu.value ? new Date(`${filtreAu.value}T23:59:59.999`) : null;
  const type = filtreType.value;
  const q = filtreRef.value.trim().toLowerCase();
  return journal.mouvements.filter((m) => {
    const dt = new Date(m.created_at);
    if (du && dt < du) return false;
    if (au && dt > au) return false;
    if (type && m.type !== type) return false;
    if (q) {
      const refCmd = (journal.commandes[m.commande_id] || '').toLowerCase();
      const benef = nomBeneficiaire(m).toLowerCase();
      if (!m.reference.toLowerCase().includes(q) && !refCmd.includes(q) && !benef.includes(q)) return false;
    }
    return true;
  });
}

function dessinerJournal() {
  const liste = mouvementsFiltres();
  const entrees = liste.filter((m) => m.type === 'paiement_client').reduce((a, m) => a + m.montant, 0);
  const sorties = liste.filter((m) => m.type !== 'paiement_client').reduce((a, m) => a + m.montant, 0);
  const solde = entrees - sorties;
  document.getElementById('resume-journal').innerHTML = `
    <div class="indicateur"><div class="indicateur__libelle">Opérations affichées</div><div class="indicateur__valeur">${formatNombre(liste.length)}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Encaissements</div><div class="indicateur__valeur">${formatFCFA(entrees)}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Versements &amp; remboursements</div><div class="indicateur__valeur">${formatFCFA(sorties)}</div></div>
    <div class="indicateur indicateur--fort"><div class="indicateur__libelle">Solde net période</div><div class="indicateur__valeur">${formatFCFA(solde)}</div></div>`;

  const zone = document.getElementById('zone-journal');
  if (!liste.length) return etatVide(zone, 'Aucune transaction pour ces filtres.', '', 'portefeuille');
  zone.innerHTML = `<div class="tableau-conteneur"><table>
    <thead><tr><th>Date</th><th>Référence</th><th>Commande</th><th>Type</th><th>Bénéficiaire</th><th>Moyen</th><th class="nombre">Montant</th></tr></thead>
    <tbody>${liste.map((m) => {
      const entree = m.type === 'paiement_client';
      return `<tr>
        <td>${formatDateHeure(m.created_at)}</td>
        <td><code>${esc(m.reference)}</code></td>
        <td>${esc(journal.commandes[m.commande_id] || '—')}</td>
        <td>${badge(TYPES_MOUVEMENT, m.type)}</td>
        <td>${esc(nomBeneficiaire(m))}</td>
        <td>${esc(MOYENS_PAIEMENT[m.moyen] || m.moyen)}</td>
        <td class="nombre ${entree ? 'montant--entree' : 'montant--sortie'}">${entree ? '+' : '−'} ${formatFCFA(m.montant)}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

function celluleCSV(v) {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

function exporterCSV() {
  const liste = mouvementsFiltres();
  if (!liste.length) return afficherMessage('Aucune transaction à exporter.', 'info');
  const entetes = ['Date', 'Référence', 'Commande', 'Type', 'Bénéficiaire', 'Moyen', 'Sens', 'Montant (FCFA)'];
  const lignes = liste.map((m) => {
    const info = TYPES_MOUVEMENT[m.type] || { libelle: m.type, sens: -1 };
    return [
      formatDateHeure(m.created_at),
      m.reference,
      journal.commandes[m.commande_id] || '',
      info.libelle,
      nomBeneficiaire(m),
      MOYENS_PAIEMENT[m.moyen] || m.moyen,
      info.sens > 0 ? 'Entrée' : 'Sortie',
      info.sens * m.montant
    ].map(celluleCSV).join(';');
  });
  const contenu = '\uFEFF' + [entetes.map(celluleCSV).join(';'), ...lignes].join('\r\n');
  const blob = new Blob([contenu], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agriconnect-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exporterPDF() {
  const liste = mouvementsFiltres();
  if (!liste.length) return afficherMessage('Aucune transaction à exporter.', 'info');
  const entrees = liste.filter((m) => m.type === 'paiement_client').reduce((a, m) => a + m.montant, 0);
  const sorties = liste.filter((m) => m.type !== 'paiement_client').reduce((a, m) => a + m.montant, 0);
  const periode = (filtreDu.value || filtreAu.value)
    ? `Période : ${filtreDu.value || 'début'} → ${filtreAu.value || 'aujourd’hui'}`
    : 'Période : toutes les dates';
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Journal des transactions — AgriConnect</title>
    <style>
      body { font-family: Arial, sans-serif; color: #1b241d; margin: 24px; font-size: 12px; }
      h1 { color: #1B5E20; margin: 0 0 4px; font-size: 20px; }
      .meta { color: #555; margin: 0 0 16px; }
      .totaux { display: flex; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
      .kpi { border: 1px solid #d7ded8; border-radius: 6px; padding: 8px 12px; min-width: 140px; }
      .kpi small { display: block; color: #555; }
      .kpi strong { font-size: 14px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border-bottom: 1px solid #d7ded8; padding: 6px 8px; text-align: left; }
      th { background: #eef5ef; font-weight: 700; }
      .nombre { text-align: right; white-space: nowrap; }
      .entree { color: #1B5E20; font-weight: 600; }
      .sortie { color: #9a3412; }
    </style></head><body>
    <h1>AgriConnect — Journal des transactions (simulées)</h1>
    <p class="meta">${esc(periode)}${filtreType.value ? ` · Type : ${esc(TYPES_MOUVEMENT[filtreType.value]?.libelle)}` : ''} · Généré le ${esc(formatDateHeure(new Date().toISOString()))}</p>
    <div class="totaux">
      <div class="kpi"><small>Opérations</small><strong>${formatNombre(liste.length)}</strong></div>
      <div class="kpi"><small>Encaissements</small><strong>${formatFCFA(entrees)}</strong></div>
      <div class="kpi"><small>Versements &amp; remboursements</small><strong>${formatFCFA(sorties)}</strong></div>
      <div class="kpi"><small>Solde net</small><strong>${formatFCFA(entrees - sorties)}</strong></div>
    </div>
    <table><thead><tr><th>Date</th><th>Référence</th><th>Commande</th><th>Type</th><th>Bénéficiaire</th><th>Moyen</th><th class="nombre">Montant</th></tr></thead>
    <tbody>${liste.map((m) => {
      const entree = m.type === 'paiement_client';
      return `<tr><td>${esc(formatDateHeure(m.created_at))}</td><td>${esc(m.reference)}</td><td>${esc(journal.commandes[m.commande_id] || '—')}</td>
        <td>${esc(TYPES_MOUVEMENT[m.type]?.libelle || m.type)}</td><td>${esc(nomBeneficiaire(m))}</td>
        <td>${esc(MOYENS_PAIEMENT[m.moyen] || m.moyen)}</td>
        <td class="nombre ${entree ? 'entree' : 'sortie'}">${entree ? '+' : '−'} ${formatFCFA(m.montant)}</td></tr>`;
    }).join('')}</tbody></table></body></html>`;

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
document.getElementById('export-csv').addEventListener('click', exporterCSV);
document.getElementById('export-pdf').addEventListener('click', exporterPDF);
[filtreDu, filtreAu, filtreType].forEach((el) => el.addEventListener('change', dessinerJournal));
let minuterieJournal;
filtreRef.addEventListener('input', () => { clearTimeout(minuterieJournal); minuterieJournal = setTimeout(dessinerJournal, 200); });
// Chart.js est chargé avec « defer » : on attend la fin du chargement de la page
if (document.readyState === 'complete') charger();
else window.addEventListener('load', charger, { once: true });
