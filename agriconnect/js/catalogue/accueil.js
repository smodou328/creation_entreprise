// =====================================================================
// AgriConnect — accueil.js                                      (Lot 4)
// Page d'accueil : comment ça marche, produits du moment.
// =====================================================================

import { supabase } from '../commun/config.js';
import { getProfil, accueilDuRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { icone } from '../commun/icones.js';
import { etatVide } from '../commun/ui.js';
import { renderCarteLot } from './carte-lot.js';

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

// Produits du moment : 1 lot représentatif par produit (sans duplication)
const zone = document.getElementById('produits-moment');
const { data, error } = await supabase.from('v_catalogue').select('*').order('verifie_le', { ascending: false }).limit(60);
const vus = new Set();
const uniques = (data || []).filter((lot) => {
  if (vus.has(lot.produit)) return false;
  vus.add(lot.produit);
  return true;
}).slice(0, 6);
if (error || !uniques.length) {
  etatVide(zone, error ? 'Le catalogue est momentanément indisponible.' : 'Aucun lot vérifié pour le moment.');
} else {
  zone.innerHTML = uniques.map((lot) => renderCarteLot(lot)).join('');
}
