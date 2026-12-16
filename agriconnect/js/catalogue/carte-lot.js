// =====================================================================
// AgriConnect — carte-lot.js                                    (Lot 4)
// Carte d'un lot vérifié, partagée par l'accueil et le catalogue.
// Données : une ligne de la vue v_catalogue.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { esc, formatFCFA, formatQuantite, formatDate, tempsRestant } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { nomProduit, imageProduit } from '../commun/statuts.js';
import { urlPhoto } from '../relais/photos.js';

export function renderCarteLot(lot, nbLots = 1) {
  const nom = nomProduit(lot.produit);
  const unite = lot.unite === 'kg' ? 'kg' : 'sac';
  const brute = lot.photos?.[0];
  const src = (!brute || brute.startsWith('/img/produits/')) ? imageProduit(lot.produit) : urlPhoto(brute);
  const secours = imageProduit(lot.produit);
  return `
  <article class="carte-lot">
    <a href="${RACINE}lot.html?id=${encodeURIComponent(lot.id)}">
      <div class="carte-lot__image">
        <img src="${esc(src)}" onerror="this.onerror=null;this.src='${esc(secours)}'" alt="Photo de vérification : ${esc(nom)}, lot de ${esc(lot.point_relais_commune)}" loading="lazy" width="400" height="300">
        <span class="badge badge--succes">${icone('verifie')}Lot vérifié</span>
      </div>
      <div class="carte-lot__corps">
        <h3>${esc(nom)}</h3>
        <p class="carte-lot__prix">${formatFCFA(lot.prix_vente_unitaire)} <span>/ ${unite}</span></p>
        <p class="ligne-icone">${icone('paquet')}${formatQuantite(lot.quantite_disponible, lot.unite)} disponible${lot.quantite_disponible > 1 ? 's' : ''}${lot.unite === 'sac' ? ` · ${esc(lot.poids_unitaire_kg)} kg/sac` : ''}${nbLots > 1 ? ` · ${nbLots} lots` : ''}</p>
        <p class="ligne-icone">${icone('lieu')}${esc(lot.point_relais_commune)}, ${esc(lot.region)}</p>
        <p class="ligne-icone">${icone('horloge')}Valable ${esc(tempsRestant(lot.valide_jusqu_au))} (jusqu’au ${formatDate(lot.valide_jusqu_au)})</p>
      </div>
    </a>
  </article>`;
}
