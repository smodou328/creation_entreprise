// =====================================================================
// AgriConnect — layout.js                                       (Lot 2)
// En-tête, navigation (en bas sur mobile, en haut sur ordinateur) et
// pied de page, insérés dans chaque page selon le rôle connecté.
// =====================================================================

import { lien, RACINE } from './chemins.js';
import { CONFIG_OK, SUPABASE_URL } from './config.js';
import { deconnecter, accueilDuRole } from './auth.js';
import { esc } from './format.js';
import { icone } from './icones.js';
import { ouvrirFenetre, activerBoutonsMdp, activerLightbox } from './ui.js';
import { ROLES, TYPES_CLIENT } from './statuts.js';
import { initialiserClocheNotifications } from './notifications.js';
import { getLangue, setLangue, t } from './langue.js';

const NAVIGATION = {
  visiteur: [
    [lien('/index.html'), 'Accueil', 'accueil'],
    [lien('/catalogue.html'), 'Catalogue', 'panier'],
    [lien('/index.html#comment-ca-marche'), 'Comment ça marche', 'info'],
    ['#contact', 'Contact', 'telephone']
  ],
  client: [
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
    [lien('/admin/parametres.html'), 'Paramètres', 'reglages'],
    [lien('/profil.html'), 'Profil', 'profil']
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

function initialesProfil(profil) {
  const txt = `${profil?.prenom || ''} ${profil?.nom || ''}`.trim() || profil?.email || 'A';
  return txt.split(/\s+/).map((m) => m[0]).slice(0, 2).join('').toUpperCase();
}

export function urlAvatar(chemin) {
  if (!chemin) return '';
  if (chemin.startsWith('http') || chemin.startsWith('blob:') || chemin.startsWith('data:')) return chemin;
  if (chemin.startsWith('/')) return lien(chemin);
  return `${SUPABASE_URL}/storage/v1/object/public/avatars/${chemin}`;
}

export function avatarHtml(profil, classe = '') {
  const init = initialesProfil(profil);
  const src = urlAvatar(profil?.photo_profil);
  const cls = `avatar-initiales${src ? ' avatar-initiales--photo' : ''}${classe ? ` ${classe}` : ''}`;
  return `<span class="${cls}" aria-hidden="true"><span>${esc(init)}</span>${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''}</span>`;
}

let dernierProfil = null;
let derniersCompteurs = {};

// compteurs : { commandes: 2, bons: 1, ... } → pastille sur l'onglet
export function afficherLayout(profil, compteurs = {}) {
  dernierProfil = profil;
  derniersCompteurs = compteurs;
  const role = profil?.role || 'visiteur';
  const ici = normaliser(location.pathname);
  const lang = getLangue();
  document.documentElement.lang = lang;
  document.body.classList.toggle('avec-sidebar', Boolean(profil));

  const tradNav = (libelle) => t(`nav_${libelle}`, libelle);

  const resoudreHref = (href) => {
    if (href.endsWith('#comment-ca-marche') && ici === '/') return '#comment-ca-marche';
    return href;
  };

  const liensVisiteurInline = (NAVIGATION.visiteur).map(([href, libelle, ic]) => {
    const actif = !href.includes('#') && normaliser(href) === ici;
    return `<a href="${resoudreHref(href)}" ${actif ? 'aria-current="page"' : ''}>${icone(ic)}<span>${esc(tradNav(libelle))}</span></a>`;
  }).join('');

  const boutonLangue = `<button class="btn-langue" type="button" id="btn-langue" title="${lang === 'wo' ? 'Passer en Français' : 'Wàll ci Wolof'}" aria-label="${lang === 'wo' ? 'Passer en Français' : 'Passer en Wolof'}">${icone('globe')}<span>${lang === 'wo' ? 'FR' : 'WO'}</span></button>`;

  const clocheHtml = profil ? `
    <div class="zone-notifs" id="zone-notifs">
      <button class="btn-notifs" type="button" id="btn-notifs" aria-label="${esc(t('notifs_titre', 'Notifications'))}" aria-expanded="false" aria-controls="panneau-notifs" title="${esc(t('notifs_titre', 'Notifications'))}">${icone('cloche')}</button>
      <div class="notifs-panneau cache" id="panneau-notifs" role="region" aria-label="${esc(t('notifs_titre', 'Notifications'))}"></div>
    </div>` : '';

  const entete = document.getElementById('entete') || document.body.insertAdjacentElement('afterbegin', document.createElement('header'));
  entete.className = 'entete';
  entete.innerHTML = `
    <div class="entete__gauche">
      ${profil ? `<button class="btn-menu-mobile" type="button" id="btn-menu-mobile" aria-label="Ouvrir le menu" aria-controls="navigation" aria-expanded="false">${icone('menu')}</button>` : ''}
      <a class="logo" href="${profil ? accueilDuRole(profil.role) : `${RACINE}index.html`}" aria-label="${profil ? 'AgriConnect, mon espace' : 'AgriConnect, accueil'}">
        <img src="${RACINE}img/logo-picto.svg" alt="" width="40" height="40">
        <span class="logo__texte"><span class="logo__agri">Agri</span><span class="logo__connect">Connect</span></span>
      </a>
    </div>
    ${profil ? '' : `<div class="nav-inline" role="navigation" aria-label="Navigation principale">${liensVisiteurInline}</div>`}
    <div class="entete__actions">
      ${boutonLangue}
      ${profil
        ? `${clocheHtml}
           <a class="puce-compte" href="${RACINE}profil.html" title="Mon profil">${avatarHtml(profil)}<span class="puce-compte__nom">${esc(profil.prenom || 'Mon compte')} · ${esc(libelleRole(profil))}</span></a>
           <button class="btn-deconnexion-mobile" type="button" data-deconnexion aria-label="${esc(t('deconnexion', 'Se déconnecter'))}" title="${esc(t('deconnexion', 'Se déconnecter'))}">${icone('deconnexion')}</button>`
        : `<a class="btn btn--petit btn-entete" href="${RACINE}connexion.html">${esc(t('connexion', 'Connexion'))}</a>
           <a class="btn btn--secondaire btn--petit btn-entete btn-inscrire-web" href="${RACINE}inscription.html">${esc(t('inscrire', 'S’inscrire'))}</a>
           <button class="btn-menu-mobile" type="button" id="btn-menu-mobile" aria-label="Ouvrir le menu" aria-controls="navigation" aria-expanded="false">${icone('menu')}</button>`}
    </div>`;

  const nav = document.getElementById('navigation') || document.createElement('nav');
  nav.id = 'navigation';
  nav.className = 'nav-principale';
  nav.setAttribute('aria-label', 'Menu de navigation');
  const liens = (NAVIGATION[role] || NAVIGATION.visiteur).map(([href, libelle, ic, cle]) => {
    const actif = !href.includes('#') && (normaliser(href) === ici
      || (href.startsWith(lien('/admin/')) && ici.startsWith(normaliser(href)))
      || (href === lien('/relais.html') && ici === lien('/relais/verifier')));
    const n = cle ? compteurs[cle] : 0;
    const lib = tradNav(libelle);
    return `<a href="${resoudreHref(href)}" ${actif ? 'aria-current="page"' : ''}>${icone(ic)}<span>${esc(lib)}</span>${n ? `<span class="compteur" aria-label="${n} en attente">${n}</span>` : ''}</a>`;
  }).join('');
  const lienInscrireMenu = profil ? '' : `<a href="${RACINE}inscription.html" ${ici === '/inscription' ? 'aria-current="page"' : ''}>${icone('profil')}<span>${esc(t('inscrire', 'S’inscrire'))}</span></a>`;
  nav.innerHTML = `
    <div class="nav-entete">
      <a class="nav-marque" href="${profil ? accueilDuRole(profil.role) : `${RACINE}index.html`}" aria-label="AgriConnect">
        <span class="nav-marque__badge"><img src="${RACINE}img/logo-picto.svg" alt="" width="30" height="30"></span>
        <span class="nav-marque__texte">
          <span class="nav-marque__nom"><span class="logo__agri">Agri</span><span class="logo__connect">Connect</span></span>
          <span class="nav-marque__role">${esc(profil ? (TITRES_ESPACE[role] || 'Mon espace') : 'Menu')}</span>
        </span>
      </a>
      <button class="nav-fermer" type="button" id="nav-fermer" aria-label="Fermer le menu">${icone('croix')}</button>
    </div>
    <div class="nav-liens">${liens}${lienInscrireMenu}</div>
    ${profil ? `<div class="nav-pied">
      <a class="nav-compte" href="${RACINE}profil.html" ${ici === '/profil' ? 'aria-current="page"' : ''}>${avatarHtml(profil)}<div><strong>${esc(profil.prenom || 'Mon compte')}</strong><small>${esc(libelleRole(profil))}</small></div></a>
      <button class="nav-deconnexion" type="button" data-deconnexion>${icone('deconnexion')}<span>${esc(t('deconnexion', 'Se déconnecter'))}</span></button>
    </div>` : ''}`;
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

  document.getElementById('btn-langue')?.addEventListener('click', () => {
    const suivante = getLangue() === 'wo' ? 'fr' : 'wo';
    setLangue(suivante);
    afficherLayout(dernierProfil, derniersCompteurs);
  });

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
  const annee = new Date().getFullYear();
  pied.innerHTML = `
    <div class="pied__grille">
      <div class="pied__marque">
        <a class="pied__logo" href="${RACINE}index.html">
          <img src="${RACINE}img/logo-carre-blanc.svg" alt="" width="34" height="34">
          <span>Agri<strong>Connect</strong></span>
        </a>
        <p class="pied__signature">Du champ à votre table, en toute confiance.</p>
        <p>Plateforme sénégalaise de mise en relation agricole : lots vérifiés par nos points relais, prix garantis et livraison suivie jusqu’à votre point de retrait ou votre adresse.</p>
      </div>
      <div class="pied__col">
        <h3>Navigation</h3>
        <ul>
          <li><a href="${RACINE}index.html">Accueil</a></li>
          <li><a href="${RACINE}catalogue.html">Catalogue des lots vérifiés</a></li>
          ${profil
            ? `<li><a href="${RACINE}profil.html">Mon profil</a></li>`
            : `<li><a href="${RACINE}connexion.html">Connexion</a></li>
               <li><a href="${RACINE}inscription.html">Créer un compte</a></li>`}
        </ul>
      </div>
      <div class="pied__col">
        <h3>Rejoindre AgriConnect</h3>
        <ul>
          <li><a href="${RACINE}inscription.html?role=client">Acheteurs (Banabana, grossistes)</a></li>
          <li><a href="${RACINE}inscription.html?role=producteur">Producteurs &amp; coopératives</a></li>
          <li><a href="${RACINE}inscription.html?role=point_relais">Points relais de village</a></li>
          <li><a href="${RACINE}inscription.html?role=livreur">Livreurs partenaires</a></li>
        </ul>
      </div>
      <div class="pied__col" id="contact">
        <h3>Contact</h3>
        <ul class="pied__infos">
          <li>${icone('lieu')}<span>Dakar &amp; zone des Niayes (Mboro, Notto, Pikine), Sénégal</span></li>
          <li>${icone('telephone')}<span><a href="tel:+221330000000">+221 33 000 00 00</a> · Lun–Sam, 8 h – 19 h</span></li>
          <li>${icone('info')}<span><a href="mailto:contact@agriconnect.sn">contact@agriconnect.sn</a></span></li>
        </ul>
      </div>
    </div>
    <div class="pied__bas">
      <p>© ${annee} AgriConnect Sénégal. Tous droits réservés.</p>
      <div class="pied__liens-legaux">
        <button type="button" data-legal="mentions">Mentions légales</button>
        <button type="button" data-legal="confidentialite">Données personnelles (CDP)</button>
        <button type="button" data-legal="cgu">Conditions d’utilisation</button>
      </div>
    </div>`;

  const TEXTES_LEGAUX = {
    mentions: [
      'Mentions légales',
      `<p><strong>Éditeur :</strong> AgriConnect Sénégal (projet entrepreneurial &amp; prototype de démonstration).</p>
       <p><strong>Zone d’activité :</strong> Axe Niayes (Mboro, Notto Gouye Diama, Thiès) → Dakar (Pikine, Thiaroye, Dakar Plateau, Parcelles Assainies).</p>
       <p><strong>Contact :</strong> contact@agriconnect.sn — +221 33 000 00 00.</p>
       <p><strong>Hébergement :</strong> Application web statique (Vercel) et base de données sécurisée (Supabase PostgreSQL avec Row Level Security).</p>
       <p class="petit texte-doux">Dans cette version prototype, les paiements Wave et Orange Money sont simulés : aucun prélèvement réel n’est effectué.</p>`
    ],
    confidentialite: [
      'Protection des données personnelles (CDP)',
      `<p>Conformément à la <strong>loi sénégalaise n° 2008-12</strong> portant sur la protection des données à caractère personnel, AgriConnect collecte uniquement les données nécessaires à l’exécution des commandes (identité, téléphone, village/commune, adresse de livraison).</p>
       <p><strong>Confidentialité stricte :</strong> le numéro de téléphone des producteurs n’est jamais exposé au public ; les codes de retrait sont réservés au client ; vos données ne sont jamais revendues.</p>
       <p><strong>Vos droits :</strong> vous pouvez modifier vos coordonnées ou demander la fermeture et l’anonymisation de votre compte à tout moment depuis la page <em>Mon profil</em>.</p>`
    ],
    cgu: [
      'Conditions générales d’utilisation',
      `<p>Chaque utilisateur (acheteur, producteur, point relais, livreur) accepte un contrat dédié lors de son inscription (version 2026-12-v2, cadre COCC / OHADA).</p>
       <p><strong>Règles clés :</strong> tout lot publié est physiquement vérifié (pesée, critères, photo) ; le client paie avant l’achat au producteur ; la livraison est confirmée par photo et code secret à 6 chiffres ; tout litige est traité par AgriConnect avec remboursement si sa responsabilité ou celle d’un partenaire est engagée.</p>`
    ]
  };
  pied.querySelectorAll('[data-legal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [titre, corps] = TEXTES_LEGAUX[btn.dataset.legal] || [];
      if (!titre) return;
      ouvrirFenetre(`<h2>${esc(titre)}</h2><div class="petit">${corps}</div>
        <div class="actions"><button class="btn btn--bloc" type="button" data-fermer>Fermer</button></div>`);
    });
  });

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

  initialiserPWA();
  activerBoutonsMdp();
  activerLightbox();
  activerBoutonRetourHaut();
  if (profil) initialiserClocheNotifications(profil);
  else activerScrollSpyAccueil(ici);
}

let nettoyerScrollSpy = null;
function activerScrollSpyAccueil(ici) {
  nettoyerScrollSpy?.();
  nettoyerScrollSpy = null;
  if (ici !== '/') return;

  const liens = [...document.querySelectorAll('.nav-inline a, #navigation .nav-liens a')];
  if (!liens.length) return;

  const cleLien = (a) => {
    const h = a.getAttribute('href') || '';
    if (h.includes('#comment-ca-marche')) return 'comment';
    if (h.includes('#contact')) return 'contact';
    if (normaliser(h) === '/') return 'accueil';
    return '';
  };

  let actifActuel = '';
  const appliquer = (cle) => {
    if (cle === actifActuel) return;
    actifActuel = cle;
    liens.forEach((a) => {
      if (cleLien(a) === cle) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  };

  let raf = 0;
  const calculer = () => {
    raf = 0;
    const secEtapes = document.getElementById('comment-ca-marche');
    const secContact = document.getElementById('contact') || document.getElementById('pied');
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    const bas = (y + window.innerHeight) >= (document.documentElement.scrollHeight - 80);
    const topContact = secContact ? secContact.getBoundingClientRect().top : Infinity;
    const topEtapes = secEtapes ? secEtapes.getBoundingClientRect().top : Infinity;

    if (bas || topContact <= window.innerHeight * 0.55) appliquer('contact');
    else if (topEtapes <= 180) appliquer('comment');
    else appliquer('accueil');
  };

  const surScroll = () => {
    if (!raf) raf = requestAnimationFrame(calculer);
  };

  // Clic sur « Accueil » alors qu'on est déjà sur l'accueil : remonte en douceur
  liens.forEach((a) => {
    if (cleLien(a) === 'accueil') {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduit ? 'auto' : 'smooth' });
        if (location.hash) history.replaceState(null, '', location.pathname);
      });
    }
  });

  window.addEventListener('scroll', surScroll, { passive: true });
  window.addEventListener('resize', surScroll, { passive: true });
  window.addEventListener('hashchange', surScroll);
  calculer();

  nettoyerScrollSpy = () => {
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener('scroll', surScroll);
    window.removeEventListener('resize', surScroll);
    window.removeEventListener('hashchange', surScroll);
  };
}

function activerBoutonRetourHaut() {
  if (document.getElementById('btn-retour-haut')) return;
  const btn = document.createElement('button');
  btn.id = 'btn-retour-haut';
  btn.type = 'button';
  btn.className = 'btn-haut';
  btn.setAttribute('aria-label', 'Remonter en haut de la page');
  btn.title = 'Retour en haut';
  btn.innerHTML = icone('haut');
  document.body.appendChild(btn);

  const maj = () => {
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    btn.classList.toggle('visible', y > 120);
  };
  window.addEventListener('scroll', maj, { passive: true });
  maj();

  btn.addEventListener('click', () => {
    const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduit ? 'auto' : 'smooth' });
  });
}

let pwaInit = false;
let inviteInstall = null;

if (typeof window !== 'undefined' && location.protocol !== 'file:') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    inviteInstall = e;
  });
  window.addEventListener('appinstalled', () => {
    inviteInstall = null;
    try { localStorage.setItem('agri_pwa_installee', '1'); } catch {}
    document.getElementById('alerte-install-pwa')?.remove();
  });
}

function initialiserPWA() {
  if (pwaInit || location.protocol === 'file:') return;
  pwaInit = true;
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${RACINE}sw.js`).catch(() => {});
    }, { once: true });
  }
}

function estAppInstallee() {
  let deja = false;
  try { deja = localStorage.getItem('agri_pwa_installee') === '1'; } catch {}
  return window.matchMedia?.('(display-mode: standalone)').matches
    || window.navigator.standalone === true
    || deja;
}

// Alerte d'installation affichée uniquement sur l'accueil dès le premier scroll
export function activerAlerteInstallAccueil() {
  if (location.protocol === 'file:' || estAppInstallee()) return;
  try {
    if (sessionStorage.getItem('agri_install_ferme') === '1') return;
  } catch {}

  let affichee = false;
  const afficher = () => {
    if (affichee || estAppInstallee() || document.getElementById('alerte-install-pwa')) return;
    affichee = true;
    window.removeEventListener('scroll', surScroll);

    const alerte = document.createElement('aside');
    alerte.id = 'alerte-install-pwa';
    alerte.className = 'alerte-install';
    alerte.setAttribute('role', 'region');
    alerte.setAttribute('aria-label', 'Installer l’application AgriConnect');
    alerte.innerHTML = `
      <div class="alerte-install__icone">
        <img src="${RACINE}img/logo-picto.svg" alt="" width="34" height="34">
      </div>
      <div class="alerte-install__texte">
        <strong>Installer l’application AgriConnect</strong>
        <span>Accès rapide depuis votre écran d’accueil, même sur mobile.</span>
      </div>
      <div class="alerte-install__actions">
        <button class="btn btn--accent btn--petit" type="button" id="btn-install-alerte">Installer</button>
        <button class="alerte-install__fermer" type="button" id="btn-fermer-install" aria-label="Fermer l’alerte">${icone('croix')}</button>
      </div>`;

    const fermer = (memoriser = true) => {
      alerte.remove();
      if (memoriser) {
        try { sessionStorage.setItem('agri_install_ferme', '1'); } catch {}
      }
    };

    alerte.querySelector('#btn-fermer-install').addEventListener('click', () => fermer(true));
    alerte.querySelector('#btn-install-alerte').addEventListener('click', async () => {
      if (inviteInstall) {
        inviteInstall.prompt();
        const choix = await inviteInstall.userChoice.catch(() => null);
        inviteInstall = null;
        if (choix?.outcome === 'accepted') {
          try { localStorage.setItem('agri_pwa_installee', '1'); } catch {}
          fermer(false);
        } else {
          fermer(true);
        }
        return;
      }
      const estIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      ouvrirFenetre(`
        <h2>Installer AgriConnect</h2>
        <p>${estIOS
          ? 'Sur iPhone / iPad (Safari), appuyez sur le bouton <strong>Partager</strong> en bas de l’écran puis choisissez <strong>« Sur l’écran d’accueil »</strong>.'
          : 'Dans votre navigateur (Chrome ou Edge), cliquez sur l’icône <strong>Installer</strong> dans la barre d’adresse ou ouvrez le menu <strong>⋮</strong> puis choisissez <strong>« Installer l’application »</strong>.'}</p>
        <div class="actions"><button class="btn btn--bloc" type="button" data-fermer>Compris</button></div>`);
      fermer(true);
    });

    document.body.appendChild(alerte);
  };

  const surScroll = () => {
    if (window.scrollY > 80) afficher();
  };

  if (window.scrollY > 80) afficher();
  else window.addEventListener('scroll', surScroll, { passive: true });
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
