// =====================================================================
// AgriConnect — carte-lot.js                                    (Lot 4)
// Carte d'un lot vérifié, partagée par le catalogue et la fiche lot.
// Données : une ligne de la vue v_catalogue.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { esc, formatFCFA, formatQuantite, formatDate, tempsRestant } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etoiles } from '../commun/ui.js';
import { nomProduit, imageProduit } from '../commun/statuts.js';
import { urlPhoto } from '../relais/photos.js';
import { t } from '../commun/langue.js';
import { estFavori } from './favoris.js';

export function renderCarteLot(lot, nbLots = 1) {
  const nom = nomProduit(lot.produit);
  const unite = lot.unite === 'kg' ? 'kg' : 'sac';
  const brute = lot.photos?.[0];
  const src = (!brute || brute.startsWith('/img/produits/')) ? imageProduit(lot.produit) : urlPhoto(brute);
  const secours = imageProduit(lot.produit);
  const stockBas = lot.quantite_disponible <= (lot.unite === 'kg' ? 30 : 5);
  const fav = estFavori(lot.id);

  return `
  <article class="carte-lot">
    <a href="${RACINE}lot.html?id=${encodeURIComponent(lot.id)}">
      <div class="carte-lot__image">
        <img src="${esc(src)}" onerror="this.onerror=null;this.src='${esc(secours)}'" alt="Photo de vérification : ${esc(nom)}, lot de ${esc(lot.point_relais_commune)}" loading="lazy" width="400" height="300">
        <span class="badge badge--succes">${icone('verifie')}${esc(t('cat_verifie', 'Lot vérifié'))}</span>
        ${stockBas ? `<span class="badge badge--alerte carte-lot__stock-bas">${esc(t('cat_stock_bas', 'Stock limité'))}</span>` : ''}
        <button class="btn-favori ${fav ? 'actif' : ''}" type="button" data-favori="${esc(lot.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}" title="${fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${icone('coeur', fav ? 'plein' : '')}</button>
      </div>
      <div class="carte-lot__corps">
        <h3>${esc(nom)}</h3>
        <p class="carte-lot__prix">${formatFCFA(lot.prix_vente_unitaire)} <span>/ ${unite}</span></p>
        <p class="ligne-icone">${icone('paquet')}${formatQuantite(lot.quantite_disponible, lot.unite)} disponible${lot.quantite_disponible > 1 ? 's' : ''}${lot.unite === 'sac' ? ` · ${esc(lot.poids_unitaire_kg)} kg/sac` : ''}${nbLots > 1 ? ` · ${nbLots} lots` : ''}</p>
        <p class="ligne-icone">${icone('lieu')}${esc(lot.point_relais_commune)}, ${esc(lot.region)}</p>
        <p class="ligne-icone">${icone('horloge')}Valable ${esc(tempsRestant(lot.valide_jusqu_au))} (jusqu’au ${formatDate(lot.valide_jusqu_au)})</p>
        ${lot.producteur_nb_notes > 0 ? `<div class="carte-lot__note">${etoiles(lot.producteur_note, lot.producteur_nb_notes)}</div>` : ''}
        <span class="carte-lot__action">${esc(t('cat_voir_offre', 'Voir l’offre'))} ${icone('droite')}</span>
      </div>
    </a>
  </article>`;
}
