// =====================================================================
// AgriConnect — accueil.js                                      (Lot 4)
// Page d'accueil : comment ça marche, produits du moment.
// =====================================================================

import { supabase } from '../commun/config.js';
import { getProfil, accueilDuRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { formatNombre } from '../commun/format.js';
import { icone } from '../commun/icones.js';

const profil = await getProfil();
afficherLayout(profil);

// Comment ça marche, en 4 étapes
const ETAPES = [
  ['verifie', 'Le point relais vérifie', 'Le producteur appelle son point relais, qui photographie, pèse et contrôle le lot.'],
  ['portefeuille', 'Vous commandez et payez', 'Devis clair (produit + transport), paiement Wave ou Orange Money avant tout achat.'],
  ['feuille', 'Nous achetons au producteur', 'AgriConnect achète sous contrat, seulement après votre paiement.'],
  ['camion', 'Un livreur partenaire livre', 'Suivi jusqu’au point de retrait ; la livraison se confirme avec votre code.']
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

// Un partenaire connecté retrouve son espace en un clic
if (profil && profil.role !== 'client') {
  document.getElementById('actions-hero').insertAdjacentHTML('afterbegin',
    `<a class="btn" href="${accueilDuRole(profil.role)}">Mon espace</a>`);
}

// Compteurs réels en direct sur la page d'accueil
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
  [icone('verifie'), formatNombre(nbLots), 'Lots vérifiés disponibles'],
  [icone('feuille'), formatNombre(nbProd), 'Producteurs qualifiés'],
  [icone('magasin'), formatNombre(nbRelais), 'Points relais actifs'],
  [icone('camion'), formatNombre(nbLivrees), 'Commandes livrées']
];
document.getElementById('chiffres-accueil').innerHTML = cartesChiffres.map(([ic, val, lib]) => `
  <div class="chiffre-cle">
    <span class="chiffre-cle__icone" aria-hidden="true">${ic}</span>
    <div><strong>${val}</strong><span>${lib}</span></div>
  </div>`).join('');
