// =====================================================================
// AgriConnect — incidents.js                                    (Lot 6)
// Litiges, clients absents, fausses déclarations : décision de
// responsabilité, remboursement simulé si la faute vient d'AgriConnect
// ou d'un partenaire (jamais si le client est responsable).
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout, majCompteur } from '../commun/layout.js';
import { esc, formatFCFA, formatDateHeure } from '../commun/format.js';
import { etatVide, afficherErreur, afficherMessage, activerOnglets, pendant } from '../commun/ui.js';
import { STATUTS_INCIDENT, STATUTS_COMMANDE, TYPES_INCIDENT, RESPONSABILITES, badge } from '../commun/statuts.js';
import { urlsPhotosPrivees } from '../relais/photos.js';

const profil = await exigerRole(['admin']);
afficherLayout(profil);

const zone = document.getElementById('zone-incidents');
let onglet = 'ouvert';
const d = { incidents: [], commandes: {}, profils: {}, producteurs: {} };

activerOnglets(document.getElementById('onglets'), (o) => { onglet = o; dessiner(); });

async function charger() {
  const { data: incidents, error } = await supabase.from('incidents').select('*').order('created_at', { ascending: false });
  if (error) {
    afficherErreur(error);
    return etatVide(zone, 'Impossible de charger les incidents.', '', 'alerte');
  }
  const ids = [...new Set(incidents.map((i) => i.commande_id).filter(Boolean))];
  const [cmds, profs, prods] = await Promise.all([
    ids.length ? supabase.from('commandes').select('id, reference, statut, total_livre, paye_le, client_id').in('id', ids) : { data: [] },
    supabase.from('profils').select('id, prenom, nom, role'),
    supabase.from('producteurs').select('id, prenom, nom')
  ]);
  d.incidents = incidents;
  d.commandes = Object.fromEntries((cmds.data || []).map((x) => [x.id, x]));
  d.profils = Object.fromEntries((profs.data || []).map((x) => [x.id, x]));
  d.producteurs = Object.fromEntries((prods.data || []).map((x) => [x.id, x]));
  const ouverts = incidents.filter((i) => i.statut === 'ouvert').length;
  document.getElementById('n-ouvert').textContent = ouverts;
  majCompteur('incidents', ouverts);
  dessiner();
}

function nomPartenaire(i) {
  const p = i.partenaire_type === 'producteur' ? d.producteurs[i.partenaire_id] : d.profils[i.partenaire_id];
  return p ? `${p.prenom} ${p.nom}`.trim() : '—';
}

function dessiner() {
  const liste = d.incidents.filter((i) => i.statut === onglet);
  if (!liste.length) return etatVide(zone, onglet === 'ouvert' ? 'Aucun incident à traiter.' : 'Aucun incident traité.', '', 'coche');
  zone.innerHTML = `<div class="grille-cartes">${liste.map((i) => {
    const c = d.commandes[i.commande_id];
    const client = c ? d.profils[c.client_id] : null;
    const remboursable = c && c.paye_le && c.statut !== 'remboursee';
    return `<article class="carte">
      <div class="carte__titre"><h3>${esc(TYPES_INCIDENT[i.type] || i.type)}</h3>${badge(STATUTS_INCIDENT, i.statut)}</div>
      <dl class="details">
        <dt>Commande</dt><dd>${esc(c?.reference || '—')} ${c ? badge(STATUTS_COMMANDE, c.statut) : ''}</dd>
        <dt>Client</dt><dd>${esc(client ? `${client.prenom} ${client.nom}` : '—')}</dd>
        <dt>Partenaire</dt><dd>${esc(nomPartenaire(i))}${i.partenaire_type ? ` (${esc(i.partenaire_type.replace('_', ' '))})` : ''}</dd>
        <dt>Ouvert le</dt><dd>${formatDateHeure(i.created_at)}</dd>
        ${c?.total_livre ? `<dt>Prix livré</dt><dd>${formatFCFA(c.total_livre)}</dd>` : ''}
      </dl>
      <p style="margin-top:12px">${esc(i.description)}</p>
      ${i.photos?.length ? `<div class="photos-apercu" data-photos="${i.id}"></div>` : ''}
      ${i.statut === 'ouvert' ? `
        <form class="formulaire" data-incident="${i.id}" style="margin-top:12px" novalidate>
          <div class="champ"><label for="resp-${i.id}">Responsabilité</label>
            <select id="resp-${i.id}" name="responsabilite">${Object.entries(RESPONSABILITES).map(([k, v]) =>
              `<option value="${k}" ${k === (i.responsabilite || (i.type === 'client_absent' ? 'client' : 'agriconnect')) ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="champ"><label for="dec-${i.id}">Décision</label><textarea id="dec-${i.id}" name="decision" required placeholder="Décision communiquée au client et au partenaire"></textarea></div>
          ${remboursable ? `<label class="case"><input type="checkbox" name="rembourser"><span>Rembourser le client : ${formatFCFA(c.total_livre)} (simulé)</span></label>` : ''}
          <button class="btn" type="submit">Enregistrer la décision</button>
        </form>`
        : `<p class="encadre petit"><strong>Responsabilité : ${esc(RESPONSABILITES[i.responsabilite] || '—')}</strong><br>${esc(i.decision || '')}<br>Traité le ${formatDateHeure(i.traite_le)}</p>`}
    </article>`;
  }).join('')}</div>`;

  zone.querySelectorAll('[data-photos]').forEach(async (el) => {
    const i = d.incidents.find((x) => x.id === el.dataset.photos);
    const urls = await urlsPhotosPrivees(i.photos, 'incidents');
    el.innerHTML = urls.map((u, n) => `<figure><img src="${esc(u)}" alt="Photo ${n + 1} de l’incident"></figure>`).join('');
  });
}

zone.addEventListener('change', (e) => {
  const form = e.target.closest('form[data-incident]');
  if (!form || e.target.name !== 'responsabilite') return;
  const caseR = form.querySelector('[name="rembourser"]');
  if (caseR) {
    caseR.disabled = e.target.value === 'client';
    if (caseR.disabled) caseR.checked = false;
  }
});

zone.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-incident]');
  if (!form) return;
  e.preventDefault();
  const decision = form.decision.value.trim();
  if (!decision) return afficherMessage('Écrivez la décision.', 'erreur');
  const rembourser = !!form.rembourser?.checked;
  if (rembourser && form.responsabilite.value === 'client') return afficherMessage('Pas de remboursement quand le client est responsable.', 'erreur');
  await pendant(e.submitter, async () => {
    const { error } = await supabase.rpc('traiter_incident', {
      p_incident_id: form.dataset.incident, p_responsabilite: form.responsabilite.value, p_decision: decision, p_rembourser: rembourser
    });
    if (error) return afficherErreur(error);
    afficherMessage(rembourser ? 'Décision enregistrée : client remboursé (simulé).' : 'Décision enregistrée.', 'succes');
    charger();
  }, 'Enregistrement…');
});

charger();
