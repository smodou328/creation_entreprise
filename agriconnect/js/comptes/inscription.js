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

export const VERSION_CONTRAT = '2026-12-v2';

// Contrats structurés par rôle (référentiel Sénégal : COCC, OHADA, loi CDP n° 2008-12)
const CLAUSES_COMMUNES = [
  ['Données personnelles (CDP)', 'Conformément à la loi sénégalaise n° 2008-12 sur la protection des données à caractère personnel, vos coordonnées (identité, téléphone, commune) sont utilisées uniquement pour l’exécution des commandes et ne sont jamais revendues. Vous pouvez les modifier ou demander la fermeture et l’anonymisation de votre compte depuis Mon profil.'],
  ['Prototype & paiements simulés', 'Dans la version actuelle de démonstration, les paiements Wave et Orange Money sont simulés : aucun prélèvement réel n’est effectué.'],
  ['Droit applicable et litiges', 'Le présent contrat est régi par le droit sénégalais et les Actes uniformes OHADA applicables. À défaut d’accord amiable via l’équipe AgriConnect, tout litige relève des juridictions compétentes de Dakar.']
];

const CONTRATS = {
  client: {
    titre: 'Contrat de vente (acheteur)',
    resume: [
      'Commande ferme et paiement intégral avant enlèvement et livraison',
      'Validité limitée du devis de transport et du stock réservé',
      'Vérification à la réception avec code secret ; contestation immédiate avec photos',
      'Absence au créneau : dépôt au point de retrait sans remboursement ; remboursement si la faute incombe à AgriConnect'
    ],
    articles: [
      ['1. Objet et formation de la commande', 'AgriConnect commercialise des lots agricoles vérifiés par ses points relais partenaires. La commande devient ferme dès acceptation du devis et paiement du prix total livré (marchandise + transport). Le stock est réservé pendant la durée indiquée ; passé ce délai sans paiement, la commande est automatiquement annulée.'],
      ['2. Prix et paiement', 'Le prix unitaire du lot est garanti pendant sa durée de validité affichée au catalogue. Le transport est facturé selon la grille officielle (poids, route, point de retrait ou zone). Le paiement intégral intervient avant tout achat au producteur.'],
      ['3. Réception, code de retrait et absence', 'La marchandise est remise au lieu et au créneau convenus contre présentation du code secret à 6 chiffres. En cas d’absence ou d’impossibilité de remise imputable à l’acheteur, la commande est déposée au point de retrait de la route sans remboursement.'],
      ['4. Qualité, contestation et remboursement', 'Des tolérances naturelles de calibre et de poids propres aux produits agricoles frais s’appliquent. Toute non-conformité, perte ou avarie doit être signalée dès la livraison depuis Mes commandes, photos à l’appui. Un remboursement intégral est accordé lorsque la responsabilité d’AgriConnect ou d’un partenaire est établie.'],
      ...CLAUSES_COMMUNES
    ]
  },
  producteur: {
    titre: 'Contrat d’achat (producteur)',
    resume: [
      'Qualification préalable de l’exploitation et vérification physique de chaque lot au point relais',
      'Prix d’achat producteur fixe pendant toute la durée de validité du lot',
      'Confirmation rapide du bon d’achat et enlèvement avec contrôle qualité/poids',
      'Paiement déclenché après contrôle conforme à l’enlèvement'
    ],
    articles: [
      ['1. Qualification et déclaration des lots', 'Tout producteur doit être qualifié par AgriConnect avant sa première vente. Chaque lot déclaré précise le produit, l’unité, le poids unitaire et la quantité disponible. Le producteur peut modifier, renouveler ou retirer un lot tant qu’il n’est pas réservé par une commande payée.'],
      ['2. Prix et engagement de disponibilité', 'Le prix d’achat unitaire convenu lors de la vérification au point relais reste ferme pendant la durée de validité du lot. Lorsqu’un client paie une commande, un bon d’achat est émis : le producteur s’engage à le confirmer rapidement et à livrer la quantité convenue.'],
      ['3. Contrôle à l’enlèvement et droit de refus', 'À l’enlèvement, le point relais pèse la marchandise et contrôle sa conformité aux critères vérifiés, photos à l’appui. En cas de non-conformité ou de défection, le lot peut être refusé et remplacé par un producteur de réserve, avec inscription d’un incident sur la fiche fiabilité.'],
      ['4. Règlement et suspension', 'Le paiement producteur est déclenché dès validation conforme du contrôle à l’enlèvement. Des incidents répétés (au-delà du seuil fixé) ou une fausse déclaration peuvent entraîner la suspension du compte.'],
      ...CLAUSES_COMMUNES
    ]
  },
  point_relais: {
    titre: 'Contrat de service (point relais)',
    resume: [
      'Vérification physique obligatoire des lots : photos réelles, pesée et contrôle des critères',
      'Enregistrement fidèle des producteurs sans smartphone avec leur consentement',
      'Contrôle impartial de l’enlèvement et droit de refus des lots non conformes',
      'Rémunération forfaitaire par lot vérifié ; responsabilité en cas de fausse déclaration'
    ],
    articles: [
      ['1. Missions de vérification et d’intermédiation', 'Le point relais reçoit les producteurs rattachés, vérifie physiquement chaque lot (pesée, critères qualité, photographies réelles prises sur place) et saisit les informations exactes sur AgriConnect. Pour les producteurs sans smartphone, il recueille leur consentement exprès avant tout enregistrement.'],
      ['2. Contrôle des enlèvements', 'Après paiement du client, le point relais recueille la confirmation du producteur si nécessaire, contrôle le poids et la qualité lors de la remise au livreur et documente l’opération par photos. Il doit refuser toute marchandise non conforme.'],
      ['3. Rémunération', 'Le point relais perçoit la rémunération fixe définie dans les paramètres de la plateforme pour chaque lot vérifié et publié.'],
      ['4. Responsabilité et intégrité', 'Toute complaisance, pesée inexacte ou fausse déclaration engage la responsabilité du point relais, génère un incident sur sa note de fiabilité et peut entraîner sa suspension immédiate.'],
      ...CLAUSES_COMMUNES
    ]
  },
  livreur: {
    titre: 'Contrat de transport (livreur)',
    resume: [
      'Transport rémunéré selon la grille officielle, déduction faite de la commission AgriConnect',
      'Respect impératif des créneaux acceptés et mise à jour des étapes de suivi',
      'Garde et responsabilité de la marchandise du chargement jusqu’à la remise au client',
      'Preuves obligatoires (photos + code secret) ; paiement déclenché après confirmation de livraison'
    ],
    articles: [
      ['1. Acceptation des missions et tarifs', 'Le livreur accepte librement les missions sur sa route dans la limite de sa capacité déclarée. La rémunération correspond au tarif de transport de la grille officielle, diminué de la commission AgriConnect affichée lors de l’acceptation.'],
      ['2. Exécution, créneaux et suivi', 'Le livreur respecte le créneau convenu, vérifie le chargement au point relais et met à jour les étapes de transport dans l’application afin d’informer le client.'],
      ['3. Responsabilité et assurance', 'Conformément aux règles du transport routier de marchandises (Acte uniforme OHADA), le livreur assume la garde et la responsabilité de la marchandise depuis le chargement au point relais jusqu’à sa remise effective au destinataire ou au point de retrait, et s’engage à disposer des assurances réglementaires pour son véhicule.'],
      ['4. Preuves de livraison et règlement', 'La livraison est validée par la saisie du code secret à 6 chiffres fourni par le client et l’ajout de photographies de livraison. En cas d’absence du client, le livreur dépose la marchandise au point de retrait désigné avec preuve photo. Le paiement livreur est déclenché dès validation de la livraison ou du dépôt conforme.'],
      ...CLAUSES_COMMUNES
    ]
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
    <ul class="petit">${contrat.resume.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    <details class="contrat-details">
      <summary>Lire les clauses complètes (${contrat.articles.length} articles)</summary>
      <div class="contrat-articles">
        ${contrat.articles.map(([t, p]) => `<p class="petit"><strong>${esc(t)} :</strong> ${esc(p)}</p>`).join('')}
      </div>
    </details>
    <p class="petit texte-doux" style="margin-top:8px">Version ${VERSION_CONTRAT} — Modèle structuré (COCC / OHADA / loi CDP n° 2008-12), à faire valider par un juriste avant tout lancement commercial.</p>`;
  document.getElementById('libelle-accepte').textContent = `J’ai lu et j’accepte le ${contrat.titre.toLowerCase()}`;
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
    options: { data: donnees, emailRedirectTo: new URL(`${RACINE}connexion.html`, location.href).href }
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
