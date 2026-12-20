// =====================================================================
// AgriConnect — accueil.js                                      (Lot 4)
// Page d'accueil : hero visuel, compteurs animés en direct, étapes,
// FAQ accordéon.
// =====================================================================

import { supabase } from '../commun/config.js';
import { getProfil, accueilDuRole } from '../commun/auth.js';
import { afficherLayout, activerAlerteInstallAccueil } from '../commun/layout.js';
import { esc, formatNombre } from '../commun/format.js';
import { icone } from '../commun/icones.js';

const profil = await getProfil();
afficherLayout(profil);
activerAlerteInstallAccueil();

// Comment ça marche (côté client), en 4 étapes
const ETAPES = [
  ['verifie', 'Choisissez un lot vérifié', 'Chaque produit du catalogue est déjà pesé, contrôlé et photographié par un point relais, avec un prix clair.'],
  ['panier', 'Commandez et recevez votre devis', 'Choisissez la quantité et la réception (point de retrait ou domicile GPS) : vous recevez un prix livré tout compris, sans surprise.'],
  ['portefeuille', 'Payez en toute sécurité', 'Réglez par Wave ou Orange Money après validation du devis : vous recevez aussitôt votre reçu et un code secret à 6 chiffres.'],
  ['camion', 'Suivez et réceptionnez', 'Suivez votre commande étape par étape. Vous ne remettez votre code qu’à la réception conforme, avec remboursement en cas de litige.']
];
document.getElementById('etapes').innerHTML = ETAPES.map(([ic, titre, texte]) => `
  <li><span class="etapes__icone">${icone(ic)}</span><div><h3>${titre}</h3><p>${texte}</p></div></li>`).join('');

document.getElementById('titre-producteurs').innerHTML = `${icone('feuille')}Producteurs`;
document.getElementById('titre-acheteurs').innerHTML = `${icone('partenaires')}Acheteurs`;
document.getElementById('btn-voir-catalogue').innerHTML = `${icone('panier')}Accéder au catalogue${icone('droite')}`;

const ATOUTS = [
  ['lien', 'Mise en relation directe', 'producteurs et acheteurs'],
  ['cadenas', 'Paiement sécurisé', 'Wave, Orange Money'],
  ['camion', 'Livraison ou retrait', 'au point de retrait'],
  ['etoile', 'Avis et notation', 'des partenaires']
];
document.getElementById('atouts').innerHTML = ATOUTS.map(([ic, titre, detail]) =>
  `<div class="atout">${icone(ic)}<span>${titre}</span><small>${detail}</small></div>`).join('');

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

// Un partenaire connecté retrouve son espace en un clic
if (profil && profil.role !== 'client') {
  document.getElementById('actions-hero').insertAdjacentHTML('afterbegin',
    `<a class="btn" href="${accueilDuRole(profil.role)}">Mon espace</a>`);
}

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

const cartesChiffres = [
  [icone('verifie'), nbLots, 'Lots vérifiés disponibles'],
  [icone('feuille'), nbProd, 'Producteurs qualifiés'],
  [icone('magasin'), nbRelais, 'Points relais actifs'],
  [icone('camion'), nbLivrees, 'Commandes livrées']
];
const zoneChiffres = document.getElementById('chiffres-accueil');
zoneChiffres.innerHTML = cartesChiffres.map(([ic, val, lib]) => `
  <div class="chiffre-cle">
    <span class="chiffre-cle__icone" aria-hidden="true">${ic}</span>
    <div><strong data-cible="${val}">0</strong><span>${lib}</span></div>
  </div>`).join('');
zoneChiffres.querySelectorAll('[data-cible]').forEach((el) => animerCompteur(el, el.dataset.cible));
