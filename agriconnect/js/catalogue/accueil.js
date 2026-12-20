// =====================================================================
// AgriConnect — accueil.js                                      (Lot 4)
// Page d'accueil : hero visuel, compteurs animés en direct, étapes,
// FAQ accordéon.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { getProfil, accueilDuRole } from '../commun/auth.js';
import { afficherLayout, activerAlerteInstallAccueil } from '../commun/layout.js';
import { esc, formatNombre } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { t } from '../commun/langue.js';

const profil = await getProfil();
afficherLayout(profil);
activerAlerteInstallAccueil();

// Un partenaire connecté retrouve son espace en un clic
if (profil && profil.role !== 'client') {
  document.getElementById('actions-hero').insertAdjacentHTML('afterbegin',
    `<a class="btn" id="btn-mon-espace" href="${accueilDuRole(profil.role)}">Mon espace</a>`);
}

function rendreTextesAccueil() {
  const heroH1 = document.querySelector('.hero h1');
  if (heroH1) heroH1.innerHTML = t('hero_h1', 'Du champ à votre table, <em>en toute confiance</em>');
  const heroSub = document.getElementById('hero-sous-titre');
  if (heroSub) heroSub.textContent = t('hero_sous_titre', 'Produits frais et récoltes locales vérifiés par nos points relais, livrés partout au Sénégal.');
  const actionsHero = document.getElementById('actions-hero');
  if (actionsHero) {
    const btnEspace = document.getElementById('btn-mon-espace');
    if (btnEspace) btnEspace.textContent = t('hero_mon_espace', 'Mon espace');
    const lienCat = actionsHero.querySelector('a[href="catalogue.html"]');
    if (lienCat) lienCat.textContent = t('hero_voir_catalogue', 'Voir le catalogue');
    const lienPart = actionsHero.querySelector('a[href="inscription.html"]');
    if (lienPart) lienPart.textContent = t('hero_partenaire', 'Devenir partenaire');
  }
  const titreEtapes = document.getElementById('titre-etapes');
  if (titreEtapes) titreEtapes.textContent = t('titre_etapes', 'Comment ça marche');
  const titreMoment = document.getElementById('titre-moment');
  if (titreMoment) titreMoment.textContent = t('titre_produits', 'Nos produits agricoles vérifiés');
  const titreFaq = document.getElementById('titre-faq');
  if (titreFaq) titreFaq.textContent = t('titre_faq', 'Questions fréquentes');

  const etapes = [
    ['img/etapes/etape-1.jpg', t('etape1_t', 'Choisissez un lot vérifié'), t('etape1_p', 'Chaque produit du catalogue est déjà pesé, contrôlé et photographié par un point relais, avec un prix clair.')],
    ['img/etapes/etape-2.jpg', t('etape2_t', 'Commandez et recevez votre devis'), t('etape2_p', 'Choisissez la quantité et la réception (point de retrait ou domicile GPS) : vous recevez un prix livré tout compris, sans surprise.')],
    ['img/etapes/etape-3.jpg', t('etape3_t', 'Payez en toute sécurité'), t('etape3_p', 'Réglez par Wave ou Orange Money après validation du devis : vous recevez aussitôt votre reçu et un code secret à 6 chiffres.')],
    ['img/etapes/etape-4.jpg', t('etape4_t', 'Suivez et réceptionnez'), t('etape4_p', 'Suivez votre commande étape par étape. Vous ne remettez votre code qu’à la réception conforme, avec remboursement en cas de litige.')]
  ];
  document.getElementById('etapes').innerHTML = etapes.map(([img, titre, texte], i) => `
    <li>
      <span class="etapes__num" aria-hidden="true">${i + 1}</span>
      <div class="etapes__texte">
        <h3>${esc(titre)}</h3>
        <p>${esc(texte)}</p>
      </div>
      <div class="etapes__visuel">
        <img src="${RACINE}${img}" alt="${esc(titre)}" loading="lazy" width="360" height="360" data-lightbox>
      </div>
    </li>`).join('');

  document.getElementById('titre-producteurs').innerHTML = `${icone('feuille')}${esc(t('producteurs', 'Producteurs'))}`;
  document.getElementById('titre-acheteurs').innerHTML = `${icone('partenaires')}${esc(t('acheteurs', 'Acheteurs'))}`;
  document.getElementById('btn-voir-catalogue').innerHTML = `${icone('panier')}${esc(t('btn_catalogue', 'Accéder au catalogue'))}${icone('droite')}`;

  const btnProd = document.querySelector('a[href="inscription.html?role=producteur"]');
  if (btnProd) btnProd.textContent = t('btn_devenir_prod', 'Devenir producteur partenaire');
  const btnClient = document.querySelector('a[href="inscription.html?role=client"]');
  if (btnClient) btnClient.textContent = t('btn_creer_acheteur', 'Créer un compte acheteur');
  const ctaBas = document.querySelector('main > .bande-cta');
  if (ctaBas) {
    const h2 = ctaBas.querySelector('h2');
    const p = ctaBas.querySelector('p');
    const a = ctaBas.querySelector('a');
    if (h2) h2.textContent = t('cta_rejoindre', 'Rejoignez AgriConnect dès maintenant !');
    if (p) p.textContent = t('cta_slogan', 'Ensemble, cultivons un Sénégal plus prospère.');
    if (a) a.textContent = t('creer_compte', 'Créer un compte');
  }

  const atouts = [
    ['lien', t('atout1_t', 'Mise en relation directe'), t('atout1_d', 'producteurs et acheteurs')],
    ['cadenas', t('atout2_t', 'Paiement sécurisé'), t('atout2_d', 'Wave, Orange Money')],
    ['camion', t('atout3_t', 'Livraison ou retrait'), t('atout3_d', 'au point de retrait')],
    ['etoile', t('atout4_t', 'Avis et notation'), t('atout4_d', 'des partenaires')]
  ];
  document.getElementById('atouts').innerHTML = atouts.map(([ic, titre, detail]) =>
    `<div class="atout">${icone(ic)}<span>${esc(titre)}</span><small>${esc(detail)}</small></div>`).join('');
}

rendreTextesAccueil();

// FAQ interactive accordéon
const FAQ = [
  ['Comment AgriConnect garantit-il la qualité et le poids des produits ?',
    'Avant toute mise en ligne au catalogue, un point relais partenaire contrôle physiquement le lot : pesée réelle, vérification des critères qualité (fraîcheur, calibre, absence de pourriture) et photos prises sur place. Un second contrôle est effectué à l’enlèvement avant le départ du livreur.'],
  ['Pourquoi le client paie-t-il avant l’achat au producteur ?',
    'Ce modèle évite tout impayé et sécurise la chaîne : dès votre paiement Wave ou Orange Money, AgriConnect émet le bon d’achat au producteur sous contrat et conserve les fonds jusqu’au contrôle conforme à l’enlèvement et à la confirmation de livraison.'],
  ['Un producteur sans smartphone peut-il vendre sur AgriConnect ?',
    'Oui. Le producteur appelle simplement son point relais de village, qui enregistre ses informations avec son consentement et déclare ses lots pour lui. Son numéro de téléphone reste strictement confidentiel.'],
  ['Que se passe-t-il si un producteur est indisponible ou si le client est absent ?',
    'Si un producteur ne peut plus fournir, AgriConnect le remplace par un lot de réserve au même prix pour le client (ou rembourse intégralement). Si un client est absent lors de la livraison, la marchandise est déposée au point de retrait de la route où il peut la récupérer avec son code secret.'],
  ['Les paiements Wave et Orange Money sont-ils réels dans cette version ?',
    'Non : cette version de démonstration simule fidèlement les parcours Wave (QR / PIN) et Orange Money (#144# / OTP) sans débiter d’argent réel. Le passage en paiement réel interviendra lors du lancement commercial après agrément marchand.']
];
document.getElementById('faq-accueil').innerHTML = FAQ.map(([q, r], i) => `
  <details class="faq-item" ${i === 0 ? 'open' : ''}>
    <summary><span>${esc(q)}</span></summary>
    <p>${esc(r)}</p>
  </details>`).join('');

// Animation fluide des compteurs (0 → valeur réelle)
function animerCompteur(el, cible) {
  const n = Number(cible) || 0;
  if (n <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = formatNombre(n);
    return;
  }
  const debut = performance.now();
  const duree = 750;
  function etape(maintenant) {
    const p = Math.min(1, (maintenant - debut) / duree);
    const courbe = 1 - Math.pow(1 - p, 3);
    el.textContent = formatNombre(Math.round(n * courbe));
    if (p < 1) requestAnimationFrame(etape);
  }
  requestAnimationFrame(etape);
}

// Chargement en parallèle : compteurs en direct
const [{ data: stats }, { count: nbLotsFallback }, { count: nbRelaisFallback }] = await Promise.all([
  supabase.rpc('stats_accueil'),
  supabase.from('v_catalogue').select('id', { count: 'exact', head: true }),
  supabase.from('points').select('id', { count: 'exact', head: true }).eq('type', 'relais')
]);

const nbLots = stats?.lots_disponibles ?? (nbLotsFallback || 0);
const nbProd = stats?.producteurs_qualifies ?? 0;
const nbRelais = stats?.points_relais ?? (nbRelaisFallback || 0);
const nbLivrees = stats?.livraisons_reussies ?? 0;

if (nbLots > 0) {
  document.getElementById('resume-catalogue').textContent =
    `${formatNombre(nbLots)} lots agricoles vérifiés actuellement disponibles (légumes frais, céréales et légumineuses).`;
}

function rendreChiffres(animer = true) {
  const cartesChiffres = [
    [icone('verifie'), nbLots, t('kpi_lots', 'Lots vérifiés disponibles')],
    [icone('feuille'), nbProd, t('kpi_prod', 'Producteurs qualifiés')],
    [icone('magasin'), nbRelais, t('kpi_relais', 'Points relais actifs')],
    [icone('camion'), nbLivrees, t('kpi_livrees', 'Commandes livrées')]
  ];
  const zoneChiffres = document.getElementById('chiffres-accueil');
  zoneChiffres.innerHTML = cartesChiffres.map(([ic, val, lib]) => `
    <div class="chiffre-cle">
      <span class="chiffre-cle__icone" aria-hidden="true">${ic}</span>
      <div><strong data-cible="${val}">${animer ? '0' : formatNombre(val)}</strong><span>${esc(lib)}</span></div>
    </div>`).join('');
  if (animer) zoneChiffres.querySelectorAll('[data-cible]').forEach((el) => animerCompteur(el, el.dataset.cible));
}

rendreChiffres(true);
window.addEventListener('agri:langue', () => {
  rendreTextesAccueil();
  rendreChiffres(false);
});
