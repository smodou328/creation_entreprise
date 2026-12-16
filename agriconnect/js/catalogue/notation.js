// =====================================================================
// AgriConnect — notation.js                                     (Lot 4)
// Après la livraison, le client note le livreur, le producteur et le
// point relais de 1 à 5 étoiles. Les moyennes sont recalculées par la
// base (fonction noter_commande), qui clôture ensuite la commande.
// Utilisé par la page « Mes commandes » (lot 5).
// =====================================================================

import { supabase } from '../commun/config.js';
import { icone } from '../commun/icones.js';
import { ouvrirFenetre, afficherErreur, afficherMessage } from '../commun/ui.js';

const CIBLES = [
  ['livreur', 'Le livreur', 'ponctualité, soin de la marchandise'],
  ['producteur', 'Le producteur', 'qualité du produit'],
  ['point_relais', 'Le point relais', 'exactitude de la vérification']
];

export function ouvrirNotation(commande, apresNotation) {
  const notes = { livreur: 5, producteur: 5, point_relais: 5 };
  const { element, fermer } = ouvrirFenetre(`
    <h2>Noter le service</h2>
    <p class="texte-doux petit">Commande ${commande.reference}. Vos notes aident AgriConnect à garder des partenaires fiables.</p>
    <form class="formulaire" id="form-notes">
      ${CIBLES.map(([cle, titre, detail]) => `
        <fieldset class="champ">
          <legend>${titre} <span class="petit texte-doux">— ${detail}</span></legend>
          <div class="notation" data-cible="${cle}">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-note="${n}" aria-label="${n} étoile${n > 1 ? 's' : ''}" class="actif">${icone('etoile', 'plein')}</button>`).join('')}
          </div>
        </fieldset>`).join('')}
      <div class="champ"><label for="commentaire">Commentaire (facultatif)</label><textarea id="commentaire" maxlength="500"></textarea></div>
      <div class="actions actions--colonne">
        <button class="btn" type="submit">Envoyer mes notes</button>
        <button class="btn btn--texte" type="button" data-fermer>Plus tard</button>
      </div>
    </form>`);

  element.querySelectorAll('.notation').forEach((groupe) => {
    groupe.addEventListener('click', (e) => {
      const b = e.target.closest('[data-note]');
      if (!b) return;
      const n = Number(b.dataset.note);
      notes[groupe.dataset.cible] = n;
      groupe.querySelectorAll('button').forEach((x) => x.classList.toggle('actif', Number(x.dataset.note) <= n));
    });
  });

  element.querySelector('#form-notes').addEventListener('submit', async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    const { error } = await supabase.rpc('noter_commande', {
      p_commande_id: commande.id,
      p_note_livreur: notes.livreur,
      p_note_producteur: notes.producteur,
      p_note_point_relais: notes.point_relais,
      p_commentaire: element.querySelector('#commentaire').value.trim()
    });
    if (error) {
      e.submitter.disabled = false;
      return afficherErreur(error);
    }
    fermer();
    afficherMessage('Merci pour vos notes ! La commande est clôturée.', 'succes');
    apresNotation?.();
  });
}
