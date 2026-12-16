// =====================================================================
// AgriConnect — inscription.js                                  (Lot 2)
// Création de compte : rôle, téléphone, acceptation du contrat.
// Le rôle « admin » n'est pas proposé (et refusé par la base).
// =====================================================================

import { lien, RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { getProfil, accueilDuRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { afficherMessage, messageErreur } from '../commun/ui.js';

export const VERSION_CONTRAT = '2026-12';

// Clauses essentielles de chaque contrat (CDC §3)
const CONTRATS = {
  client: {
    titre: 'Contrat de vente (client)',
    clauses: ['Commande ferme ; paiement avant la livraison', 'Durée limitée du devis', 'Lieu et créneau de réception choisis à la commande',
      'Tolérances de qualité et de poids', 'Contestation à la réception, avec photos', 'Client absent : dépôt au point de retrait, sans remboursement',
      'Remboursement si la faute vient d’AgriConnect']
  },
  producteur: {
    titre: 'Contrat d’achat (producteur)',
    clauses: ['Produit, quantité, critères et durée de validité du lot', 'Prix fixe pendant la validité', 'Confirmation rapide après notre commande',
      'Enlèvement au point relais, avec droit de refus', 'Paiement après le contrôle à l’enlèvement']
  },
  point_relais: {
    titre: 'Contrat de service (point relais)',
    clauses: ['Vérification selon les critères : photo et pesée', 'Enregistrement exact des lots', 'Responsabilité en cas de fausse déclaration',
      'Rémunération par lot vérifié']
  },
  livreur: {
    titre: 'Contrat de transport (livreur)',
    clauses: ['Grille de tarifs et commission sur le transport', 'Respect des créneaux', 'Responsabilité de la marchandise du chargement à la livraison',
      'Assurance', 'Preuves de livraison : photos et code du client', 'Paiement après la confirmation de la livraison']
  }
};

const ROLES_PROPOSES = [
  ['client', 'Acheteur', 'Banabana, grossiste', 'panier'],
  ['producteur', 'Producteur', 'Agriculteur, coopérative', 'feuille'],
  ['point_relais', 'Point relais', 'Commerce de village', 'magasin'],
  ['livreur', 'Livreur', 'Transporteur', 'camion']
];

const profil = await getProfil();
afficherLayout(profil);

const form = document.getElementById('form-inscription');
const zoneRole = document.getElementById('choix-role');
const zoneChamps = document.getElementById('champs-role');
const zoneContrat = document.getElementById('contrat');
const erreur = document.getElementById('erreur-formulaire');

const roleDemande = new URLSearchParams(location.search).get('role');
zoneRole.innerHTML = ROLES_PROPOSES.map(([code, libelle, detail, ic], i) => `
  <label class="tuile">
    <input type="radio" name="role" value="${code}" ${code === roleDemande || (!roleDemande && i === 0) ? 'checked' : ''}>
    ${icone(ic)}<span>${libelle}</span><small>${detail}</small>
  </label>`).join('');

// Listes pour les champs propres à chaque rôle
const [{ data: pointsRelais }, { data: routes }] = await Promise.all([
  supabase.from('points').select('id, nom, commune, region').eq('type', 'relais').order('nom'),
  supabase.from('routes').select('id, nom').eq('active', true).order('nom')
]);

function roleChoisi() {
  return form.querySelector('input[name="role"]:checked')?.value || 'client';
}

function afficherChampsRole() {
  const role = roleChoisi();
  let html = '';
  if (role === 'client') {
    html = `<div class="champ"><label for="type_client">Type d’acheteur</label>
      <select id="type_client"><option value="banabana">Banabana</option><option value="grossiste">Grossiste</option></select></div>`;
  } else if (role === 'producteur') {
    html = `<div class="ligne-champs">
        <div class="champ"><label for="village">Village</label><input id="village" type="text" required></div>
        <div class="champ"><label for="commune">Commune</label><input id="commune" type="text" required></div>
      </div>
      <div class="champ"><label for="point_relais_id">Mon point relais</label>
        <select id="point_relais_id" required>${(pointsRelais || []).map((p) =>
          `<option value="${p.id}">${esc(p.nom)} — ${esc(p.commune)}</option>`).join('') || '<option value="">Aucun point relais pour le moment</option>'}</select>
        <p class="aide">AgriConnect vous qualifie avant votre première vente.</p></div>`;
  } else if (role === 'point_relais') {
    html = `<div class="champ"><label for="point_nom">Nom du point relais</label><input id="point_nom" type="text" placeholder="Boutique de …" required></div>
      <div class="ligne-champs">
        <div class="champ"><label for="commune">Commune</label><input id="commune" type="text" required></div>
        <div class="champ"><label for="region">Région</label><input id="region" type="text" required></div>
      </div>
      <div class="champ"><label for="horaires">Horaires d’ouverture</label><input id="horaires" type="text" placeholder="Lun–Sam, 8 h – 19 h"></div>`;
  } else if (role === 'livreur') {
    html = `<div class="ligne-champs">
        <div class="champ"><label for="capacite_kg">Capacité (kg)</label><input id="capacite_kg" type="number" min="50" step="50" inputmode="numeric" required placeholder="1500"></div>
        <div class="champ"><label for="route_id">Ma route</label><select id="route_id">${(routes || []).map((r) =>
          `<option value="${r.id}">${esc(r.nom)}</option>`).join('')}</select></div>
      </div>`;
  }
  zoneChamps.innerHTML = html;
  const contrat = CONTRATS[role];
  zoneContrat.innerHTML = `<h2>${esc(contrat.titre)}</h2>
    <ul class="petit">${contrat.clauses.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    <p class="petit texte-doux">Version ${VERSION_CONTRAT}. Contrat à faire relire par un juriste avant tout lancement réel.</p>`;
  document.getElementById('libelle-accepte').textContent = `J’accepte le ${contrat.titre.toLowerCase()}`;
}

zoneRole.addEventListener('change', afficherChampsRole);
afficherChampsRole();

function valeur(id) {
  return document.getElementById(id)?.value.trim() ?? '';
}

function montrerErreur(texte, champ) {
  erreur.textContent = texte;
  erreur.classList.remove('cache');
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  if (champ) {
    const el = document.getElementById(champ);
    el?.setAttribute('aria-invalid', 'true');
    el?.focus();
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  erreur.classList.add('cache');
  const role = roleChoisi();
  const telephone = valeur('telephone').replace(/\D/g, '').replace(/^221/, '');

  if (!valeur('prenom')) return montrerErreur('Indiquez votre prénom.', 'prenom');
  if (!valeur('nom')) return montrerErreur('Indiquez votre nom.', 'nom');
  if (!/^7\d{8}$/.test(telephone)) return montrerErreur('Téléphone : 9 chiffres commençant par 7 (ex. 77 123 45 67).', 'telephone');
  for (const champ of zoneChamps.querySelectorAll('[required]')) {
    if (!champ.value.trim()) return montrerErreur('Complétez tous les champs.', champ.id);
  }
  if (!/^\S+@\S+\.\S+$/.test(valeur('email'))) return montrerErreur('Adresse e-mail invalide.', 'email');
  if (valeur('mdp').length < 6) return montrerErreur('Le mot de passe doit contenir au moins 6 caractères.', 'mdp');
  if (!document.getElementById('accepte').checked) return montrerErreur('Vous devez accepter le contrat pour créer un compte.', 'accepte');

  const donnees = {
    role, prenom: valeur('prenom'), nom: valeur('nom'), telephone,
    contrat_version: VERSION_CONTRAT
  };
  for (const id of ['type_client', 'village', 'commune', 'point_relais_id', 'point_nom', 'region', 'horaires', 'capacite_kg', 'route_id']) {
    if (document.getElementById(id)) donnees[id] = valeur(id);
  }

  const bouton = form.querySelector('button[type="submit"]');
  bouton.disabled = true;
  bouton.textContent = 'Création du compte…';
  const { data, error } = await supabase.auth.signUp({
    email: valeur('email'),
    password: valeur('mdp'),
    options: { data: donnees, emailRedirectTo: `${location.origin}/connexion.html` }
  });
  bouton.disabled = false;
  bouton.textContent = 'Créer mon compte';

  if (error) return montrerErreur(messageErreur(error));
  if (!data.session) {
    form.innerHTML = `<div class="encadre"><h2>Vérifiez votre e-mail</h2>
      <p>Un lien de confirmation vous a été envoyé. Ouvrez-le, puis connectez-vous.</p>
      <a class="btn" href="${RACINE}connexion.html">Aller à la connexion</a></div>`;
    return;
  }
  afficherMessage('Compte créé. Bienvenue sur AgriConnect !', 'succes');
  const nouveau = await getProfil(true);
  location.href = accueilDuRole(nouveau?.role || role);
});
