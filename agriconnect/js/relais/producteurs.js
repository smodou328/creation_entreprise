// =====================================================================
// AgriConnect — producteurs.js                                  (Lot 3)
// Producteurs rattachés au point relais ; ajout d'un producteur sans
// smartphone, avec son consentement (exigences §9).
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatTelephone, formatDate } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, ouvrirFenetre, pendant, etoiles } from '../commun/ui.js';

const profil = await exigerRole(['point_relais']);
afficherLayout(profil);

const liste = document.getElementById('liste-producteurs');
const zoneAjout = document.getElementById('zone-ajout');
const boutonAjout = document.getElementById('bouton-ajout');
boutonAjout.innerHTML = `${icone('plus')}Ajouter`;

const { data: point } = await supabase.from('points').select('id, nom, commune').eq('responsable_id', profil.id).eq('type', 'relais').maybeSingle();
let producteurs = [];

async function charger() {
  const { data, error } = await supabase.from('producteurs').select('*').eq('point_relais_id', point?.id).order('nom');
  if (error) {
    afficherErreur(error);
    return etatVide(liste, 'Impossible de charger les producteurs.', '', 'alerte');
  }
  producteurs = data || [];
  if (!producteurs.length) return etatVide(liste, 'Aucun producteur rattaché pour le moment.', '', 'partenaires');
  liste.innerHTML = `<div class="grille-cartes">${producteurs.map((p) => {
    const nom = `${p.prenom} ${p.nom}`.trim();
    const initiales = nom.split(/\s+/).map((m) => m[0]).slice(0, 2).join('').toUpperCase();
    return `<article class="carte carte-producteur">
      <span class="avatar" aria-hidden="true">${esc(initiales)}</span>
      <div class="carte-producteur__corps">
        <h3>${esc(nom)}</h3>
        <p class="texte-doux">${esc(p.village)}${p.commune ? `, ${esc(p.commune)}` : ''}</p>
        <p>${icone('telephone', 'sr-only')}<a href="tel:+${esc(p.telephone || '')}">${esc(formatTelephone(p.telephone))}</a></p>
        <p>${etoiles(p.note_moyenne, p.nb_notes)}</p>
        <div class="badges">
          ${p.qualifie ? '<span class="badge badge--succes">Qualifié</span>' : '<span class="badge badge--alerte">En attente de qualification</span>'}
          ${p.statut === 'suspendu' ? '<span class="badge badge--danger">Suspendu</span>' : ''}
          <span class="badge">${p.profil_id ? 'Avec smartphone' : 'Sans smartphone'}</span>
          ${p.nb_incidents ? `<span class="badge badge--alerte">${p.nb_incidents} incident${p.nb_incidents > 1 ? 's' : ''}</span>` : ''}
        </div>
        <p class="petit texte-doux">Consentement enregistré le ${formatDate(p.consentement_le)}</p>
        <div class="actions">
          ${p.qualifie && p.statut === 'actif' ? `<a class="btn btn--secondaire btn--petit" href="${RACINE}relais.html?declarer=${encodeURIComponent(p.id)}">Déclarer un lot</a>` : ''}
          <button class="btn btn--texte btn--petit" type="button" data-modifier="${p.id}">Modifier</button>
        </div>
      </div>
    </article>`;
  }).join('')}</div>`;
}

zoneAjout.innerHTML = `
  <h2>Ajouter un producteur sans smartphone</h2>
  <p class="petit texte-doux">Vous saisirez ses lots pour lui après chacun de ses appels. AgriConnect le qualifie avant sa première vente.</p>
  <form class="formulaire" id="form-ajout" novalidate>
    <div class="ligne-champs">
      <div class="champ"><label for="prenom">Prénom</label><input id="prenom" type="text" required></div>
      <div class="champ"><label for="nom">Nom (ou coopérative)</label><input id="nom" type="text" required></div>
    </div>
    <div class="ligne-champs">
      <div class="champ"><label for="village">Village</label><input id="village" type="text" required></div>
      <div class="champ"><label for="commune">Commune</label><input id="commune" type="text" value="${esc(point?.commune || '')}"></div>
    </div>
    <div class="champ"><label for="telephone">Téléphone</label><input id="telephone" type="tel" inputmode="numeric" placeholder="77 123 45 67" required></div>
    <label class="case"><input type="checkbox" id="consentement"><span>Le producteur m’a donné son accord par téléphone pour que j’enregistre ses informations et ses lots.</span></label>
    <div class="actions"><button class="btn" type="submit">Enregistrer le producteur</button>
      <button class="btn btn--texte" type="button" id="annuler-ajout">Annuler</button></div>
  </form>`;

boutonAjout.addEventListener('click', () => {
  zoneAjout.classList.toggle('cache');
  if (!zoneAjout.classList.contains('cache')) document.getElementById('prenom').focus();
});
document.getElementById('annuler-ajout').addEventListener('click', () => zoneAjout.classList.add('cache'));

document.getElementById('form-ajout').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const tel = f.telephone.value.replace(/\D/g, '').replace(/^221/, '');
  if (!f.prenom.value.trim() || !f.nom.value.trim() || !f.village.value.trim()) return afficherMessage('Complétez le prénom, le nom et le village.', 'erreur');
  if (!/^7\d{8}$/.test(tel)) return afficherMessage('Téléphone : 9 chiffres commençant par 7.', 'erreur');
  if (!f.consentement.checked) return afficherMessage('Le consentement du producteur est obligatoire.', 'erreur');
  await pendant(e.submitter, async () => {
    const { error } = await supabase.from('producteurs').insert({
      prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), village: f.village.value.trim(),
      commune: f.commune.value.trim(), telephone: `221${tel}`, point_relais_id: point.id,
      consentement_le: new Date().toISOString()
    });
    if (error) return afficherErreur(error);
    afficherMessage('Producteur enregistré : AgriConnect va le qualifier.', 'succes');
    f.reset();
    zoneAjout.classList.add('cache');
    charger();
  }, 'Enregistrement…');
});

liste.addEventListener('click', (e) => {
  const b = e.target.closest('[data-modifier]');
  if (!b) return;
  const p = producteurs.find((x) => x.id === b.dataset.modifier);
  if (!p) return;
  const { element, fermer } = ouvrirFenetre(`
    <h2>Modifier le producteur</h2>
    <form class="formulaire" id="form-modif-prod" novalidate>
      <div class="ligne-champs">
        <div class="champ"><label for="m-prenom">Prénom</label><input id="m-prenom" type="text" value="${esc(p.prenom)}"></div>
        <div class="champ"><label for="m-nom">Nom (ou coopérative)</label><input id="m-nom" type="text" value="${esc(p.nom)}" required></div>
      </div>
      <div class="ligne-champs">
        <div class="champ"><label for="m-village">Village</label><input id="m-village" type="text" value="${esc(p.village)}" required></div>
        <div class="champ"><label for="m-commune">Commune</label><input id="m-commune" type="text" value="${esc(p.commune)}"></div>
      </div>
      <div class="champ"><label for="m-tel">Téléphone</label>
        <input id="m-tel" type="tel" inputmode="numeric" value="${esc(formatTelephone(p.telephone).replace('—', ''))}" required></div>
      <div class="actions actions--colonne">
        <button class="btn" type="submit">Enregistrer</button>
        <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
      </div>
    </form>`);
  element.querySelector('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nom = element.querySelector('#m-nom').value.trim();
    const prenom = element.querySelector('#m-prenom').value.trim();
    const village = element.querySelector('#m-village').value.trim();
    const commune = element.querySelector('#m-commune').value.trim();
    const tel = element.querySelector('#m-tel').value.replace(/\D/g, '').replace(/^221/, '');
    if (!nom || !village) return afficherMessage('Complétez le nom et le village.', 'erreur');
    if (tel && !/^7\d{8}$/.test(tel)) return afficherMessage('Téléphone : 9 chiffres commençant par 7.', 'erreur');
    await pendant(ev.submitter, async () => {
      const { error } = await supabase.from('producteurs').update({
        nom, prenom, village, commune, telephone: tel ? `221${tel}` : null
      }).eq('id', p.id);
      if (error) return afficherErreur(error);
      fermer();
      afficherMessage('Producteur mis à jour.', 'succes');
      charger();
    }, 'Enregistrement…');
  });
});

charger();
