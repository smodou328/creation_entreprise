// =====================================================================
// AgriConnect — partenaires.js                                  (Lot 6)
// Producteurs, points relais, livreurs, clients : qualification, notes,
// incidents (alerte au seuil), suspension et réactivation.
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatTelephone, formatPoids } from '../commun/format.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, activerOnglets, etoiles } from '../commun/ui.js';
import { TYPES_CLIENT } from '../commun/statuts.js';

const profil = await exigerRole(['admin']);
afficherLayout(profil);

const zone = document.getElementById('zone-partenaires');
let onglet = 'producteurs';
const d = { producteurs: [], profils: [], points: [], routes: [], seuil: 3 };

activerOnglets(document.getElementById('onglets'), (o) => { onglet = o; dessiner(); });

async function charger() {
  const [prod, prof, pts, rts, par] = await Promise.all([
    supabase.from('producteurs').select('*').order('nom'),
    supabase.from('profils').select('*').order('prenom'),
    supabase.from('points').select('id, nom, commune, type, responsable_id'),
    supabase.from('routes').select('id, nom'),
    supabase.from('parametres').select('valeur').eq('cle', 'seuil_incidents').maybeSingle()
  ]);
  if (prod.error || prof.error) {
    afficherErreur(prod.error || prof.error);
    return etatVide(zone, 'Impossible de charger les partenaires.', '', 'alerte');
  }
  Object.assign(d, { producteurs: prod.data, profils: prof.data, points: pts.data || [], routes: rts.data || [], seuil: Number(par.data?.valeur ?? 3) });
  dessiner();
}

const badgeIncidents = (n) => n ? `<span class="badge ${n >= d.seuil ? 'badge--danger' : 'badge--alerte'}">${n}${n >= d.seuil ? ' — alerte' : ''}</span>` : '0';
const badgeStatut = (s) => s === 'actif' ? '<span class="badge badge--succes">Actif</span>' : '<span class="badge badge--danger">Suspendu</span>';

function boutons(type, id, statut, qualifie = true) {
  const b = [];
  if (!qualifie) b.push(`<button class="btn btn--petit" type="button" data-type="${type}" data-id="${id}" data-action="qualifier">Qualifier</button>`);
  b.push(statut === 'actif'
    ? `<button class="btn btn--danger btn--petit" type="button" data-type="${type}" data-id="${id}" data-action="suspendre">Suspendre</button>`
    : `<button class="btn btn--secondaire btn--petit" type="button" data-type="${type}" data-id="${id}" data-action="reactiver">Réactiver</button>`);
  return `<div class="cellule-actions">${b.join('')}</div>`;
}

function dessiner() {
  let entetes; let lignes;
  if (onglet === 'producteurs') {
    entetes = ['Producteur', 'Village', 'Point relais', 'Compte', 'Qualifié', 'Note', 'Incidents', 'Statut', ''];
    lignes = d.producteurs.map((p) => [
      `<strong>${esc(`${p.prenom} ${p.nom}`.trim())}</strong><br><span class="petit texte-doux">${esc(formatTelephone(p.telephone))}</span>`,
      esc(p.village), esc(d.points.find((x) => x.id === p.point_relais_id)?.nom || '—'),
      p.profil_id ? 'Smartphone' : 'Sans smartphone',
      p.qualifie ? '<span class="badge badge--succes">Oui</span>' : '<span class="badge badge--alerte">À qualifier</span>',
      etoiles(p.note_moyenne, p.nb_notes), badgeIncidents(p.nb_incidents), badgeStatut(p.statut),
      boutons('producteur', p.id, p.statut, p.qualifie)
    ]);
  } else {
    const comptes = d.profils.filter((p) => p.role === onglet);
    if (onglet === 'point_relais') {
      entetes = ['Responsable', 'Point relais', 'Téléphone', 'Note', 'Incidents', 'Statut', ''];
      lignes = comptes.map((p) => {
        const pt = d.points.find((x) => x.responsable_id === p.id);
        return [`<strong>${esc(`${p.prenom} ${p.nom}`)}</strong>`, `${esc(pt?.nom || '—')}<br><span class="petit texte-doux">${esc(pt?.commune || '')}</span>`,
          esc(formatTelephone(p.telephone)), etoiles(p.note_moyenne, p.nb_notes), badgeIncidents(p.nb_incidents), badgeStatut(p.statut), boutons('profil', p.id, p.statut)];
      });
    } else if (onglet === 'livreur') {
      entetes = ['Livreur', 'Route', 'Capacité', 'Téléphone', 'Note', 'Incidents', 'Statut', ''];
      lignes = comptes.map((p) => [`<strong>${esc(`${p.prenom} ${p.nom}`)}</strong>`, esc(d.routes.find((r) => r.id === p.route_id)?.nom || '—'),
        p.capacite_kg ? formatPoids(p.capacite_kg) : '—', esc(formatTelephone(p.telephone)), etoiles(p.note_moyenne, p.nb_notes),
        badgeIncidents(p.nb_incidents), badgeStatut(p.statut), boutons('profil', p.id, p.statut)]);
    } else {
      entetes = ['Client', 'Type', 'Téléphone', 'Contrat', 'Statut', ''];
      lignes = comptes.map((p) => [`<strong>${esc(`${p.prenom} ${p.nom}`)}</strong>`, esc(TYPES_CLIENT[p.type_client] || '—'),
        esc(formatTelephone(p.telephone)), esc(p.contrat_version || '—'), badgeStatut(p.statut), boutons('profil', p.id, p.statut)]);
    }
  }
  if (!lignes.length) return etatVide(zone, 'Aucun partenaire dans cette catégorie.', '', 'partenaires');
  zone.innerHTML = `<p class="petit texte-doux">Alerte à partir de ${d.seuil} incidents. Un partenaire suspendu ne reçoit plus de commande ni de mission ; ses lots sortent du catalogue.</p>
    <div class="tableau-conteneur"><table><thead><tr>${entetes.map((e) => `<th>${e}</th>`).join('')}</tr></thead>
    <tbody>${lignes.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

zone.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const textes = {
    qualifier: ['Qualifier ce producteur ?', 'Il pourra déclarer des lots, vérifiés par son point relais.', 'Qualifier'],
    suspendre: ['Suspendre ce partenaire ?', 'Il ne recevra plus de commande ni de mission, et ses lots disparaîtront du catalogue.', 'Suspendre'],
    reactiver: ['Réactiver ce partenaire ?', 'Il pourra de nouveau travailler avec AgriConnect. Ses lots retirés devront être de nouveau déclarés.', 'Réactiver']
  }[b.dataset.action];
  if (!await confirmer(textes[1], { titre: textes[0], oui: textes[2], danger: b.dataset.action === 'suspendre' })) return;
  const { error } = await supabase.rpc('changer_statut_partenaire', { p_type: b.dataset.type, p_id: b.dataset.id, p_action: b.dataset.action });
  if (error) return afficherErreur(error);
  afficherMessage('Statut mis à jour.', 'succes');
  charger();
});

charger();
