// =====================================================================
// AgriConnect — layout.js                                       (Lot 2)
// En-tête, navigation (en bas sur mobile, en haut sur ordinateur) et
// pied de page, insérés dans chaque page selon le rôle connecté.
// =====================================================================

import { lien, RACINE } from './chemins.js';
import { CONFIG_OK } from './config.js';
import { esc } from './format.js';
import { icone } from './icones.js';
import { ROLES, TYPES_CLIENT } from './statuts.js';

const NAVIGATION = {
  visiteur: [
    [lien('/index.html'), 'Accueil', 'accueil'],
    [lien('/catalogue.html'), 'Catalogue', 'panier'],
    [lien('/connexion.html'), 'Connexion', 'profil']
  ],
  client: [
    [lien('/index.html'), 'Accueil', 'accueil'],
    [lien('/catalogue.html'), 'Catalogue', 'panier'],
    [lien('/commandes.html'), 'Commandes', 'commandes', 'commandes'],
    [lien('/profil.html'), 'Profil', 'profil']
  ],
  producteur: [
    [lien('/producteur.html'), 'Mon espace', 'feuille', 'bons'],
    [lien('/catalogue.html'), 'Catalogue', 'panier'],
    [lien('/profil.html'), 'Profil', 'profil']
  ],
  point_relais: [
    [lien('/relais.html'), 'Tableau', 'magasin', 'relais'],
    [lien('/relais/producteurs.html'), 'Producteurs', 'partenaires'],
    [lien('/catalogue.html'), 'Catalogue', 'panier'],
    [lien('/profil.html'), 'Profil', 'profil']
  ],
  livreur: [
    [lien('/livreur.html'), 'Missions', 'camion', 'missions'],
    [lien('/catalogue.html'), 'Catalogue', 'panier'],
    [lien('/profil.html'), 'Profil', 'profil']
  ],
  admin: [
    [lien('/admin.html'), 'Tableau', 'graphique'],
    [lien('/admin/partenaires.html'), 'Partenaires', 'partenaires'],
    [lien('/admin/commandes.html'), 'Commandes', 'commandes'],
    [lien('/admin/incidents.html'), 'Incidents', 'alerte', 'incidents'],
    [lien('/admin/parametres.html'), 'Paramètres', 'reglages']
  ]
};

// « /catalogue », « /catalogue.html » et « /index.html » → même clé
function normaliser(chemin) {
  let c = chemin.startsWith(RACINE) ? '/' + chemin.slice(RACINE.length) : chemin;
  c = c.replace(/\.html$/, '').replace(/\/$/, '');
  if (c === '' || c === '/index') c = '/';
  return c;
}

export function libelleRole(profil) {
  if (!profil) return '';
  if (profil.role === 'client' && profil.type_client) return TYPES_CLIENT[profil.type_client];
  return ROLES[profil.role] || profil.role;
}

// compteurs : { commandes: 2, bons: 1, ... } → pastille sur l'onglet
export function afficherLayout(profil, compteurs = {}) {
  const role = profil?.role || 'visiteur';
  const ici = normaliser(location.pathname);

  const entete = document.getElementById('entete') || document.body.insertAdjacentElement('afterbegin', document.createElement('header'));
  entete.className = 'entete';
  entete.innerHTML = `
    <a class="logo" href="${RACINE}index.html" aria-label="AgriConnect, accueil">
      <img src="${RACINE}img/logo-picto.svg" alt="" width="40" height="40">
      <span class="logo__texte"><span class="logo__agri">Agri</span><span class="logo__connect">Connect</span></span>
    </a>
    <div class="entete__actions">
      ${profil
        ? `<a class="puce-compte" href="${RACINE}profil.html" title="Mon profil">${icone('profil')}<span>${esc(profil.prenom || 'Mon compte')} · ${esc(libelleRole(profil))}</span></a>`
        : `<a class="btn btn--secondaire btn--petit" href="${RACINE}inscription.html">S’inscrire</a>`}
    </div>`;

  const nav = document.getElementById('navigation') || document.createElement('nav');
  nav.id = 'navigation';
  nav.className = 'nav-principale';
  nav.setAttribute('aria-label', 'Navigation principale');
  nav.innerHTML = (NAVIGATION[role] || NAVIGATION.visiteur).map(([href, libelle, ic, cle]) => {
    const actif = normaliser(href) === ici
      || (href.startsWith(lien('/admin/')) && ici.startsWith(normaliser(href)))
      || (href === lien('/relais.html') && ici === lien('/relais/verifier'));
    const n = cle ? compteurs[cle] : 0;
    return `<a href="${href}" ${actif ? 'aria-current="page"' : ''}>${icone(ic)}<span>${esc(libelle)}</span>${n ? `<span class="compteur" aria-label="${n} en attente">${n}</span>` : ''}</a>`;
  }).join('');
  if (!nav.parentElement) entete.insertAdjacentElement('afterend', nav);

  let pied = document.getElementById('pied');
  if (!pied) {
    pied = document.createElement('footer');
    pied.id = 'pied';
    document.body.appendChild(pied);
  }
  pied.className = 'pied';
  pied.innerHTML = `
    <p class="pied__signature">AgriConnect, du champ à votre table !</p>
    <p>Prototype de démonstration — paiements simulés, aucune transaction réelle.</p>`;

  if (!CONFIG_OK) {
    const bandeau = document.createElement('div');
    bandeau.className = 'bandeau bandeau--erreur';
    bandeau.textContent = 'Projet Supabase non configuré : renseignez l’adresse et la clé publique dans js/commun/config.js (voir README).';
    entete.insertAdjacentElement('afterend', bandeau);
  } else if (profil?.statut === 'suspendu') {
    const bandeau = document.createElement('div');
    bandeau.className = 'bandeau bandeau--erreur';
    bandeau.textContent = 'Votre compte est suspendu : contactez AgriConnect.';
    entete.insertAdjacentElement('afterend', bandeau);
  }
}

// Met à jour une pastille après le chargement des données
export function majCompteur(cle, valeur) {
  const nav = document.getElementById('navigation');
  if (!nav) return;
  nav.querySelectorAll('a').forEach((a) => {
    const role = Object.values(NAVIGATION).flat().find(([href, , , c]) => c === cle && href === a.getAttribute('href'));
    if (!role) return;
    a.querySelector('.compteur')?.remove();
    if (valeur > 0) a.insertAdjacentHTML('beforeend', `<span class="compteur" aria-label="${valeur} en attente">${valeur}</span>`);
  });
}
