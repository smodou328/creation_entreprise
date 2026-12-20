// =====================================================================
// AgriConnect — demande-produit.js
// Modale partagée permettant à un client de demander un produit absent
// du catalogue (transmis en direct à l'ensemble des points relais).
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { esc } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { ouvrirFenetre, afficherMessage, afficherErreur, pendant } from '../commun/ui.js';

export function ouvrirModaleDemandeProduit(profil, { produitInitial = '', apresEnvoi = null } = {}) {
  if (!profil) {
    location.href = `${RACINE}connexion.html?retour=${encodeURIComponent(location.pathname + location.search)}`;
    return;
  }
  if (profil.role !== 'client') {
    afficherMessage('Seuls les comptes acheteurs peuvent envoyer une demande de produit.', 'info');
    return;
  }

  const { element, fermer } = ouvrirFenetre(`
    <h2>Demander un produit hors catalogue</h2>
    <p class="petit texte-doux">Nos points relais recherchent ce produit auprès de l’ensemble de nos producteurs partenaires et vous préviennent dès qu’un lot vérifié est disponible.</p>
    <form class="formulaire" id="form-demande-produit" novalidate>
      <div class="champ">
        <label for="dem-produit">Nom du produit recherché</label>
        <input id="dem-produit" type="text" maxlength="60" required value="${esc(produitInitial)}" placeholder="Ex. Mangue, Patate douce, Gombo, Manioc, Bissap…">
      </div>
      <div class="ligne-champs">
        <div class="champ">
          <label for="dem-quantite">Quantité souhaitée</label>
          <input id="dem-quantite" type="number" min="1" step="1" inputmode="numeric" value="10" required>
        </div>
        <div class="champ">
          <label for="dem-unite">Unité</label>
          <select id="dem-unite">
            <option value="kg" selected>Kilo (kg)</option>
            <option value="sac">Sac</option>
          </select>
        </div>
      </div>
      <div class="ligne-champs">
        <div class="champ">
          <label for="dem-prix">Budget max / unité (FCFA, facultatif)</label>
          <input id="dem-prix" type="number" min="1" step="50" inputmode="numeric" placeholder="Ex. 600">
        </div>
        <div class="champ">
          <label for="dem-zone">Votre ville / zone</label>
          <input id="dem-zone" type="text" maxlength="120" placeholder="Ex. Dakar Plateau, Pikine, Thiaroye…">
        </div>
      </div>
      <div class="champ">
        <label for="dem-comm">Précisions (variété, qualité, délai souhaité…)</label>
        <textarea id="dem-comm" maxlength="500" placeholder="Ex. Mangues mûres pour vendredi, calibre moyen…"></textarea>
      </div>
      <div class="actions actions--colonne">
        <button class="btn btn--accent" type="submit">${icone('recherche')}Envoyer ma demande aux points relais</button>
        <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
      </div>
    </form>`);

  const form = element.querySelector('#form-demande-produit');
  const champProd = element.querySelector('#dem-produit');
  champProd.focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const produit = champProd.value.replace(/\s+/g, ' ').trim();
    const quantite = Number(element.querySelector('#dem-quantite').value);
    const unite = element.querySelector('#dem-unite').value;
    const prixRaw = element.querySelector('#dem-prix').value.trim();
    const prixMax = prixRaw ? Number(prixRaw) : null;
    const zone = element.querySelector('#dem-zone').value.trim();
    const commentaire = element.querySelector('#dem-comm').value.trim();

    if (produit.length < 2) {
      champProd.setAttribute('aria-invalid', 'true');
      return afficherMessage('Précisez le nom du produit recherché (au moins 2 caractères).', 'erreur');
    }
    if (!Number.isInteger(quantite) || quantite < 1) {
      return afficherMessage('Indiquez une quantité supérieure à 0.', 'erreur');
    }
    if (prixMax !== null && (!Number.isFinite(prixMax) || prixMax <= 0)) {
      return afficherMessage('Le budget maximum doit être supérieur à 0.', 'erreur');
    }

    await pendant(e.submitter, async () => {
      const { error } = await supabase.rpc('demander_produit', {
        p_produit: produit,
        p_quantite: quantite,
        p_unite: unite,
        p_prix_max: prixMax ? Math.round(prixMax) : null,
        p_zone: zone,
        p_commentaire: commentaire
      });
      if (error) {
        if (error.code === 'PGRST202' || error.code === '42883') {
          return afficherMessage('Exécutez le script SQL 15_demandes_produits.sql dans Supabase pour activer les demandes de produits.', 'erreur', 7000);
        }
        return afficherErreur(error);
      }
      fermer();
      afficherMessage(`Demande envoyée pour « ${produit} » ! Nos points relais consultent nos producteurs.`, 'succes', 7000);
      apresEnvoi?.();
    }, 'Envoi…');
  });
}
