// =====================================================================
// AgriConnect — profil.js                                       (Lot 2)
// Mon profil : informations, contrat accepté, modification, déconnexion.
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole, getProfil, deconnecter } from '../commun/auth.js';
import { afficherLayout, libelleRole } from '../commun/layout.js';
import { esc, formatDate, formatTelephone } from '../commun/format.js';
import { afficherMessage, afficherErreur, pendant, etoiles } from '../commun/ui.js';
import { TYPES_CLIENT } from '../commun/statuts.js';

let profil = await exigerRole();
afficherLayout(profil);

const zone = document.getElementById('zone-profil');
document.getElementById('sous-titre').textContent = `${libelleRole(profil)} · ${profil.email}`;

// Informations propres au rôle
let infoRole = '';
if (profil.role === 'point_relais') {
  const { data: point } = await supabase.from('points').select('nom, commune, region, horaires').eq('responsable_id', profil.id).maybeSingle();
  if (point) infoRole = `<dt>Point relais</dt><dd>${esc(point.nom)}</dd><dt>Lieu</dt><dd>${esc(point.commune)}, ${esc(point.region)}</dd>`;
}
if (profil.role === 'producteur') {
  const { data: fiche } = await supabase.from('producteurs').select('village, commune, qualifie').eq('profil_id', profil.id).maybeSingle();
  if (fiche) infoRole = `<dt>Village</dt><dd>${esc(fiche.village)}, ${esc(fiche.commune)}</dd><dt>Qualification</dt><dd>${fiche.qualifie ? 'Producteur qualifié' : 'En attente'}</dd>`;
}
const estPartenaire = ['point_relais', 'livreur'].includes(profil.role);

function dessiner() {
  zone.innerHTML = `
    <div class="carte section">
      <dl class="details">
        <dt>Rôle</dt><dd>${esc(libelleRole(profil))}</dd>
        <dt>Téléphone</dt><dd>${esc(formatTelephone(profil.telephone))}</dd>
        ${profil.role === 'livreur' ? `<dt>Capacité</dt><dd>${esc(profil.capacite_kg ?? '—')} kg</dd>` : ''}
        ${infoRole}
        <dt>Statut</dt><dd>${profil.statut === 'actif' ? 'Actif' : 'Suspendu'}</dd>
        ${estPartenaire ? `<dt>Ma note</dt><dd>${etoiles(profil.note_moyenne, profil.nb_notes)}</dd>` : ''}
        <dt>Contrat</dt><dd>${profil.contrat_version ? `Version ${esc(profil.contrat_version)}, accepté le ${formatDate(profil.contrat_accepte_le)}` : '—'}</dd>
      </dl>
    </div>
    <form id="form-profil" class="carte formulaire section" novalidate>
      <h2>Modifier mes informations</h2>
      <div class="ligne-champs">
        <div class="champ"><label for="prenom">Prénom</label><input id="prenom" type="text" value="${esc(profil.prenom)}" required></div>
        <div class="champ"><label for="nom">Nom</label><input id="nom" type="text" value="${esc(profil.nom)}" required></div>
      </div>
      <div class="champ"><label for="telephone">Téléphone</label>
        <input id="telephone" type="tel" inputmode="numeric" value="${esc(formatTelephone(profil.telephone).replace('—', ''))}"></div>
      ${profil.role === 'client' ? `<div class="champ"><label for="type_client">Type d’acheteur</label><select id="type_client">
        ${Object.entries(TYPES_CLIENT).map(([k, v]) => `<option value="${k}" ${profil.type_client === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>` : ''}
      ${profil.role === 'livreur' ? `<div class="champ"><label for="capacite_kg">Capacité (kg)</label>
        <input id="capacite_kg" type="number" min="50" step="50" value="${esc(profil.capacite_kg ?? '')}"></div>` : ''}
      <button class="btn" type="submit">Enregistrer</button>
    </form>
    <button class="btn btn--danger btn--bloc" type="button" id="deconnexion">Se déconnecter</button>`;

  document.getElementById('deconnexion').addEventListener('click', deconnecter);
  document.getElementById('form-profil').addEventListener('submit', async (e) => {
    e.preventDefault();
    const tel = document.getElementById('telephone').value.replace(/\D/g, '').replace(/^221/, '');
    if (tel && !/^7\d{8}$/.test(tel)) return afficherMessage('Téléphone : 9 chiffres commençant par 7.', 'erreur');
    const modifs = {
      prenom: document.getElementById('prenom').value.trim(),
      nom: document.getElementById('nom').value.trim(),
      telephone: tel ? `221${tel}` : null
    };
    if (document.getElementById('type_client')) modifs.type_client = document.getElementById('type_client').value;
    if (document.getElementById('capacite_kg')) modifs.capacite_kg = Number(document.getElementById('capacite_kg').value) || null;
    await pendant(e.submitter, async () => {
      const { error } = await supabase.from('profils').update(modifs).eq('id', profil.id);
      if (error) return afficherErreur(error);
      profil = await getProfil(true);
      afficherLayout(profil);
      afficherMessage('Informations enregistrées.', 'succes');
      dessiner();
    }, 'Enregistrement…');
  });
}
dessiner();
