// =====================================================================
// AgriConnect — profil.js                                       (Lot 2)
// Mon profil : informations, contrat accepté, modification, déconnexion.
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole, getProfil, deconnecter } from '../commun/auth.js';
import { afficherLayout, libelleRole, avatarHtml } from '../commun/layout.js';
import { esc, formatDate, formatTelephone } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { afficherMessage, afficherErreur, confirmer, demanderTexte, pendant, etoiles } from '../commun/ui.js';
import { TYPES_CLIENT } from '../commun/statuts.js';
import { envoyerAvatar } from '../relais/photos.js';

let profil = await exigerRole();
afficherLayout(profil);

const zone = document.getElementById('zone-profil');
document.getElementById('sous-titre').textContent = `${libelleRole(profil)} · ${profil.email}`;

// Informations propres au rôle
let point = null;
let fiche = null;
let routes = [];
if (['livreur', 'point_relais'].includes(profil.role)) {
  const { data } = await supabase.from('routes').select('id, nom, active').order('nom');
  routes = data || [];
}
if (profil.role === 'point_relais') {
  const { data } = await supabase.from('points').select('id, nom, commune, region, horaires, route_id')
    .eq('responsable_id', profil.id).eq('type', 'relais').maybeSingle();
  point = data;
}
if (profil.role === 'producteur') {
  const { data } = await supabase.from('producteurs').select('village, commune, qualifie').eq('profil_id', profil.id).maybeSingle();
  fiche = data;
}
const estPartenaire = ['point_relais', 'livreur'].includes(profil.role);
const nomRoute = (id) => routes.find((r) => r.id === id)?.nom || '—';
const optionsRoutes = (id) => routes
  .filter((r) => r.active || r.id === id)
  .map((r) => `<option value="${r.id}" ${r.id === id ? 'selected' : ''}>${esc(r.nom)}${r.active ? '' : ' (inactive)'}</option>`)
  .join('');

function dessiner() {
  let infoRole = '';
  if (profil.role === 'point_relais' && point) {
    infoRole = `<dt>Point relais</dt><dd>${esc(point.nom)}</dd>
      <dt>Lieu</dt><dd>${esc(point.commune)}${point.region ? `, ${esc(point.region)}` : ''}</dd>
      <dt>Horaires</dt><dd>${esc(point.horaires || '—')}</dd>
      <dt>Route</dt><dd>${esc(nomRoute(point.route_id))}</dd>`;
  }
  if (profil.role === 'producteur' && fiche) {
    infoRole = `<dt>Village</dt><dd>${esc(fiche.village)}${fiche.commune ? `, ${esc(fiche.commune)}` : ''}</dd>
      <dt>Qualification</dt><dd>${fiche.qualifie ? 'Producteur qualifié' : 'En attente'}</dd>`;
  }

  const nomComplet = `${profil.prenom || ''} ${profil.nom || ''}`.trim() || 'Mon compte';

  zone.innerHTML = `
    <section class="carte profil-banniere section" aria-label="Photo de profil">
      <div class="profil-avatar-wrap">
        <button type="button" class="profil-avatar-declencheur" id="btn-avatar-cercle" aria-label="Changer ma photo de profil" title="Changer ma photo de profil">
          ${avatarHtml(profil, 'avatar-profil-grand')}
          <span class="profil-avatar-badge" aria-hidden="true">${icone('photo')}</span>
        </button>
      </div>
      <div class="profil-banniere__infos">
        <div class="profil-banniere__ligne">
          <h2>${esc(nomComplet)}</h2>
          <span class="badge badge--succes">${esc(libelleRole(profil))}</span>
        </div>
        <p class="petit texte-doux" style="margin:2px 0 0">${esc(profil.email)}</p>
        <p class="petit texte-doux" style="margin:6px 0 0">Visible sur votre espace, votre menu et votre en-tête (JPG/PNG, recadrée automatiquement en carré).</p>
        <div class="profil-banniere__actions">
          <input type="file" id="input-photo-profil" accept="image/*" class="sr-only">
          <button type="button" class="btn btn--petit" id="btn-changer-photo">${icone('photo')}${profil.photo_profil ? 'Changer ma photo' : 'Ajouter une photo'}</button>
          ${profil.photo_profil ? `<button type="button" class="btn btn--texte btn--petit" id="btn-supprimer-photo">Retirer la photo</button>` : ''}
        </div>
      </div>
    </section>
    <div class="grille-2 grille-2--large">
      <div>
        <div class="carte section">
          <dl class="details">
            <dt>Rôle</dt><dd>${esc(libelleRole(profil))}</dd>
            <dt>Téléphone</dt><dd>${esc(formatTelephone(profil.telephone))}</dd>
            ${profil.role === 'livreur' ? `<dt>Capacité</dt><dd>${esc(profil.capacite_kg ?? '—')} kg</dd><dt>Route</dt><dd>${esc(nomRoute(profil.route_id))}</dd>` : ''}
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
          ${profil.role === 'livreur' ? `<div class="ligne-champs">
            <div class="champ"><label for="capacite_kg">Capacité (kg)</label>
              <input id="capacite_kg" type="number" min="50" step="50" value="${esc(profil.capacite_kg ?? '')}"></div>
            <div class="champ"><label for="route_id">Route desservie</label>
              <select id="route_id"><option value="">— Aucune —</option>${optionsRoutes(profil.route_id)}</select></div>
          </div>` : ''}
          <button class="btn" type="submit">Enregistrer</button>
        </form>
        ${profil.role === 'point_relais' && point ? `<form id="form-point" class="carte formulaire section" novalidate>
          <h2>Modifier mon point relais</h2>
          <div class="champ"><label for="point_nom">Nom de la boutique / du point relais</label>
            <input id="point_nom" type="text" value="${esc(point.nom)}" required></div>
          <div class="ligne-champs">
            <div class="champ"><label for="point_commune">Commune</label>
              <input id="point_commune" type="text" value="${esc(point.commune)}" required></div>
            <div class="champ"><label for="point_region">Région</label>
              <input id="point_region" type="text" value="${esc(point.region)}" required></div>
          </div>
          <div class="ligne-champs">
            <div class="champ"><label for="point_horaires">Horaires d’ouverture</label>
              <input id="point_horaires" type="text" value="${esc(point.horaires || '')}" placeholder="Ex. Lun–Sam 8h–18h"></div>
            <div class="champ"><label for="point_route_id">Route rattachée</label>
              <select id="point_route_id">${point.route_id ? '' : '<option value="">— Choisir —</option>'}${optionsRoutes(point.route_id)}</select></div>
          </div>
          <button class="btn" type="submit">Enregistrer le point relais</button>
        </form>` : ''}
      </div>
      <div>
        <form id="form-mdp" class="carte formulaire section" novalidate>
          <h2>Changer mon mot de passe</h2>
          <div class="champ"><label for="mdp-actuel">Mot de passe actuel</label>
            <input id="mdp-actuel" type="password" autocomplete="current-password" required></div>
          <div class="ligne-champs">
            <div class="champ"><label for="mdp-nouveau">Nouveau mot de passe</label>
              <input id="mdp-nouveau" type="password" autocomplete="new-password" minlength="6" required>
              <p class="aide">6 caractères au minimum.</p></div>
            <div class="champ"><label for="mdp-confirme">Confirmer le nouveau mot de passe</label>
              <input id="mdp-confirme" type="password" autocomplete="new-password" minlength="6" required></div>
          </div>
          <button class="btn btn--secondaire" type="submit">Mettre à jour le mot de passe</button>
        </form>
        <div class="actions actions--colonne section" style="margin-top:0">
          <button class="btn btn--secondaire btn--bloc" type="button" id="deconnexion">Se déconnecter</button>
        </div>
        <section class="carte carte--danger section">
          <h2>Fermer mon compte</h2>
          <p class="petit texte-doux">La fermeture désactive votre accès, retire vos lots en cours du catalogue et anonymise vos données personnelles (nom, prénom, téléphone). L’historique comptable des commandes déjà passées est conservé conformément aux obligations légales.</p>
          <button class="btn btn--danger" type="button" id="fermer-compte">Fermer définitivement mon compte</button>
        </section>
      </div>
    </div>`;

  document.getElementById('deconnexion').addEventListener('click', deconnecter);

  const inputPhoto = document.getElementById('input-photo-profil');
  const btnPhoto = document.getElementById('btn-changer-photo');
  const ouvrirSelecteur = () => inputPhoto?.click();
  btnPhoto?.addEventListener('click', ouvrirSelecteur);
  document.getElementById('btn-avatar-cercle')?.addEventListener('click', ouvrirSelecteur);

  inputPhoto?.addEventListener('change', async () => {
    const fichier = inputPhoto.files?.[0];
    inputPhoto.value = '';
    if (!fichier) return;
    const ancienChemin = profil.photo_profil;
    await pendant(btnPhoto, async () => {
      try {
        const chemin = await envoyerAvatar(fichier, profil.id);
        const { error } = await supabase.rpc('definir_photo_profil', { p_chemin: chemin });
        if (error) {
          if (/definir_photo_profil|PGRST202|42883/i.test(`${error.code || ''} ${error.message || ''}`)) {
            throw new Error('Exécutez le script SQL 16_photo_profil.sql dans Supabase pour activer les photos de profil.');
          }
          throw error;
        }
        if (ancienChemin && ancienChemin.startsWith(`${profil.id}/`)) {
          supabase.storage.from('avatars').remove([ancienChemin]).catch(() => {});
        }
        profil = await getProfil(true);
        afficherLayout(profil);
        afficherMessage('Photo de profil mise à jour !', 'succes');
        dessiner();
      } catch (err) {
        if (/Bucket not found|not found/i.test(err?.message || '')) {
          afficherMessage('Exécutez le script SQL 16_photo_profil.sql dans Supabase pour créer le dossier avatars.', 'erreur', 7000);
        } else {
          afficherErreur(err);
        }
      }
    }, 'Envoi de la photo…');
  });

  document.getElementById('btn-supprimer-photo')?.addEventListener('click', async (e) => {
    if (!await confirmer('Votre photo de profil sera remplacée par vos initiales.', {
      titre: 'Retirer la photo de profil ?', oui: 'Retirer', danger: true
    })) return;
    const ancienChemin = profil.photo_profil;
    await pendant(e.currentTarget, async () => {
      const { error } = await supabase.rpc('definir_photo_profil', { p_chemin: null });
      if (error) return afficherErreur(error);
      if (ancienChemin && ancienChemin.startsWith(`${profil.id}/`)) {
        supabase.storage.from('avatars').remove([ancienChemin]).catch(() => {});
      }
      profil = await getProfil(true);
      afficherLayout(profil);
      afficherMessage('Photo de profil retirée.', 'succes');
      dessiner();
    }, 'Suppression…');
  });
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
    if (document.getElementById('route_id')) modifs.route_id = document.getElementById('route_id').value || null;
    await pendant(e.submitter, async () => {
      const { error } = await supabase.from('profils').update(modifs).eq('id', profil.id);
      if (error) return afficherErreur(error);
      profil = await getProfil(true);
      afficherLayout(profil);
      afficherMessage('Informations enregistrées.', 'succes');
      dessiner();
    }, 'Enregistrement…');
  });

  document.getElementById('form-point')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nom = document.getElementById('point_nom').value.trim();
    const commune = document.getElementById('point_commune').value.trim();
    const region = document.getElementById('point_region').value.trim();
    const horaires = document.getElementById('point_horaires').value.trim();
    const routeId = document.getElementById('point_route_id').value || null;
    if (!nom || !commune || !region) return afficherMessage('Complétez le nom, la commune et la région du point relais.', 'erreur');
    await pendant(e.submitter, async () => {
      const { error } = await supabase.rpc('modifier_mon_point_relais', {
        p_nom: nom, p_commune: commune, p_region: region, p_horaires: horaires, p_route_id: routeId
      });
      if (error) return afficherErreur(error);
      const { data } = await supabase.from('points').select('id, nom, commune, region, horaires, route_id')
        .eq('id', point.id).maybeSingle();
      if (data) point = data;
      afficherMessage('Point relais mis à jour.', 'succes');
      dessiner();
    }, 'Enregistrement…');
  });

  document.getElementById('form-mdp').addEventListener('submit', async (e) => {
    e.preventDefault();
    const actuel = document.getElementById('mdp-actuel').value;
    const nouveau = document.getElementById('mdp-nouveau').value;
    const confirme = document.getElementById('mdp-confirme').value;
    if (!actuel) return afficherMessage('Saisissez votre mot de passe actuel.', 'erreur');
    if (nouveau.length < 6) return afficherMessage('Le nouveau mot de passe doit contenir au moins 6 caractères.', 'erreur');
    if (nouveau !== confirme) return afficherMessage('La confirmation ne correspond pas au nouveau mot de passe.', 'erreur');
    if (nouveau === actuel) return afficherMessage('Choisissez un mot de passe différent de l’actuel.', 'erreur');
    await pendant(e.submitter, async () => {
      const { error: errAuth } = await supabase.auth.signInWithPassword({ email: profil.email, password: actuel });
      if (errAuth) return afficherMessage('Mot de passe actuel incorrect.', 'erreur');
      const { error } = await supabase.auth.updateUser({ password: nouveau });
      if (error) return afficherErreur(error);
      e.target.reset();
      afficherMessage('Mot de passe mis à jour.', 'succes');
    }, 'Mise à jour…');
  });

  document.getElementById('fermer-compte').addEventListener('click', async (e) => {
    const saisie = await demanderTexte(
      'Pour confirmer la fermeture définitive de votre compte (accès désactivé et données personnelles anonymisées), saisissez FERMER ci-dessous.',
      { titre: 'Fermer définitivement mon compte ?', oui: 'Fermer mon compte', placeholder: 'Tapez FERMER' }
    );
    if (saisie === null) return;
    if (saisie.trim().toUpperCase() !== 'FERMER') {
      return afficherMessage('Saisissez exactement FERMER pour confirmer.', 'erreur');
    }
    await pendant(e.currentTarget, async () => {
      const { error } = await supabase.rpc('fermer_mon_compte', { p_motif: 'Fermeture demandée par l’utilisateur' });
      if (error) return afficherErreur(error);
      afficherMessage('Votre compte a été fermé.', 'succes');
      await deconnecter();
    }, 'Fermeture…');
  });
}
dessiner();
