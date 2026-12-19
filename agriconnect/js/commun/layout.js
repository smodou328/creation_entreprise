// =====================================================================
// AgriConnect — layout.js                                       (Lot 2)
// En-tête, navigation (en bas sur mobile, en haut sur ordinateur) et
// pied de page, insérés dans chaque page selon le rôle connecté.
// =====================================================================

import { lien, RACINE } from './chemins.js';
import { CONFIG_OK } from './config.js';
import { deconnecter } from './auth.js';
import { esc } from './format.js';
import { icone } from './icones.js';
import { ROLES, TYPES_CLIENT } from './statuts.js';

const NAVIGATION = {
  visiteur: [
    [lien('/index.html'), 'Accueil', 'accueil', null, 'Découvrir AgriConnect et les 4 étapes'],
    [lien('/catalogue.html'), 'Catalogue', 'panier', null, 'Lots vérifiés et prix garantis']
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

const TITRES_ESPACE = {
  visiteur: 'Navigation',
  client: 'Espace acheteur',
  producteur: 'Espace producteur',
  point_relais: 'Point relais',
  livreur: 'Espace livreur',
  admin: 'Administration'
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
  document.body.classList.toggle('avec-sidebar', Boolean(profil));

  const liensVisiteurInline = (NAVIGATION.visiteur).map(([href, libelle, ic]) => {
    const actif = normaliser(href) === ici;
    return `<a href="${href}" ${actif ? 'aria-current="page"' : ''}>${icone(ic)}<span>${esc(libelle)}</span></a>`;
  }).join('');

  const entete = document.getElementById('entete') || document.body.insertAdjacentElement('afterbegin', document.createElement('header'));
  entete.className = 'entete';
  entete.innerHTML = `
    <div class="entete__gauche">
      ${profil ? `<button class="btn-menu-mobile" type="button" id="btn-menu-mobile" aria-label="Ouvrir le menu" aria-controls="navigation" aria-expanded="false">${icone('menu')}</button>` : ''}
      <a class="logo" href="${RACINE}index.html" aria-label="AgriConnect, accueil">
        <img src="${RACINE}img/logo-picto.svg" alt="" width="40" height="40">
        <span class="logo__texte"><span class="logo__agri">Agri</span><span class="logo__connect">Connect</span></span>
      </a>
    </div>
    ${profil ? '' : `<div class="nav-inline" role="navigation" aria-label="Navigation principale">${liensVisiteurInline}</div>`}
    <div class="entete__actions">
      ${profil
        ? `<a class="puce-compte" href="${RACINE}profil.html" title="Mon profil">${icone('profil')}<span>${esc(profil.prenom || 'Mon compte')} · ${esc(libelleRole(profil))}</span></a>
           <button class="btn-deconnexion-mobile" type="button" data-deconnexion aria-label="Se déconnecter" title="Se déconnecter">${icone('deconnexion')}</button>`
        : `<a class="btn btn--petit btn-entete" href="${RACINE}connexion.html">Connexion</a>
           <a class="btn btn--secondaire btn--petit btn-entete btn-inscrire-web" href="${RACINE}inscription.html">S’inscrire</a>
           <button class="btn-menu-mobile" type="button" id="btn-menu-mobile" aria-label="Ouvrir le menu" aria-controls="navigation" aria-expanded="false">${icone('menu')}</button>`}
    </div>`;

  const nav = document.getElementById('navigation') || document.createElement('nav');
  nav.id = 'navigation';
  nav.className = 'nav-principale';
  nav.setAttribute('aria-label', 'Menu de navigation');
  const liens = (NAVIGATION[role] || NAVIGATION.visiteur).map(([href, libelle, ic, cle, detail]) => {
    const actif = normaliser(href) === ici
      || (href.startsWith(lien('/admin/')) && ici.startsWith(normaliser(href)))
      || (href === lien('/relais.html') && ici === lien('/relais/verifier'));
    const n = cle ? compteurs[cle] : 0;
    const texte = detail
      ? `<span class="nav-lien__texte"><strong>${esc(libelle)}</strong><small>${esc(detail)}</small></span>`
      : `<span>${esc(libelle)}</span>`;
    return `<a href="${href}" ${actif ? 'aria-current="page"' : ''}>${icone(ic)}${texte}${n ? `<span class="compteur" aria-label="${n} en attente">${n}</span>` : ''}</a>`;
  }).join('');
  const lienConnexionMenu = profil ? '' : `<a href="${RACINE}connexion.html" ${ici === '/connexion' ? 'aria-current="page"' : ''}>${icone('profil')}<span class="nav-lien__texte"><strong>Connexion</strong><small>Accéder à votre espace personnel</small></span></a>`;
  nav.innerHTML = `
    <div class="nav-entete">
      <span>${esc(profil ? (TITRES_ESPACE[role] || 'Navigation') : 'Menu AgriConnect')}</span>
      <button class="nav-fermer" type="button" id="nav-fermer" aria-label="Fermer le menu">${icone('croix')}</button>
    </div>
    <div class="nav-liens">${liens}${lienConnexionMenu}</div>
    <div class="nav-pied">
      ${profil
        ? `<a class="nav-compte" href="${RACINE}profil.html" ${ici === '/profil' ? 'aria-current="page"' : ''}>${icone('profil')}<div><strong>${esc(profil.prenom || 'Mon compte')}</strong><small>${esc(libelleRole(profil))}</small></div></a>
           <button class="nav-deconnexion" type="button" data-deconnexion>${icone('deconnexion')}<span>Se déconnecter</span></button>`
        : `<a class="btn btn--bloc" href="${RACINE}inscription.html">Créer un compte</a>
           <p class="petit texte-doux centre" style="margin:4px 0 0">Acheteur, producteur, point relais ou livreur</p>`}
    </div>`;
  if (!nav.parentElement) entete.insertAdjacentElement('afterend', nav);

  // Voile et ouverture/fermeture du menu tiroir sur mobile (visiteur et connecté)
  document.getElementById('nav-voile')?.remove();
  document.body.classList.remove('menu-ouvert');
  const voile = document.createElement('div');
  voile.id = 'nav-voile';
  voile.className = 'nav-voile';
  nav.insertAdjacentElement('afterend', voile);
  const btnMenu = document.getElementById('btn-menu-mobile');
  const basculerMenu = (ouvrir) => {
    document.body.classList.toggle('menu-ouvert', ouvrir);
    btnMenu?.setAttribute('aria-expanded', String(ouvrir));
  };
  btnMenu?.addEventListener('click', () => basculerMenu(!document.body.classList.contains('menu-ouvert')));
  document.getElementById('nav-fermer')?.addEventListener('click', () => basculerMenu(false));
  voile.addEventListener('click', () => basculerMenu(false));
  nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => basculerMenu(false)));
  if (!window._agriEscMenu) {
    window._agriEscMenu = true;
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('menu-ouvert')) {
        document.body.classList.remove('menu-ouvert');
        document.getElementById('btn-menu-mobile')?.setAttribute('aria-expanded', 'false');
      }
    });
  }

  document.querySelectorAll('[data-deconnexion]').forEach((b) => {
    b.addEventListener('click', () => deconnecter());
  });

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
