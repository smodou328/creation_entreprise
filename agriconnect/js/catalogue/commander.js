// =====================================================================
// AgriConnect — commander.js                                    (Lot 4)
// Commande : quantité limitée au disponible, point de retrait ou adresse
// (zone couverte, validée avant le paiement), créneau.
// La base réserve la quantité (fonction creer_commande).
// =====================================================================

import { lien, RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatPoids } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage } from '../commun/ui.js';
import { nomProduit, creneauxProposes } from '../commun/statuts.js';
import { urlPhoto } from '../relais/photos.js';

const profil = await exigerRole(['client']);
afficherLayout(profil);

const zone = document.getElementById('zone-commande');
const idLot = new URLSearchParams(location.search).get('lot');
document.getElementById('retour').innerHTML = `${icone('gauche')}Retour au lot`;
document.getElementById('retour').href = idLot ? `${RACINE}lot.html?id=${encodeURIComponent(idLot)}` : lien('/catalogue.html');

const { data: lot } = idLot ? await supabase.from('v_catalogue').select('*').eq('id', idLot).maybeSingle() : { data: null };
if (!lot) {
  etatVide(zone, 'Ce lot n’est plus disponible.', `<a class="btn" href="${RACINE}catalogue.html">Voir le catalogue</a>`);
} else {
  const [{ data: retraits }, { data: tarifsDomicile }] = await Promise.all([
    supabase.from('points').select('id, nom, commune, horaires').eq('type', 'retrait').eq('route_id', lot.route_id).order('nom'),
    supabase.from('tarifs').select('zone').eq('route_id', lot.route_id).eq('destination', 'domicile')
  ]);
  const zones = [...new Set((tarifsDomicile || []).map((t) => t.zone))].sort();
  const nom = nomProduit(lot.produit);
  const unite = lot.unite === 'kg' ? 'kg' : 'sac';

  zone.innerHTML = `
    <h1>Commander</h1>
    <form id="form-commande" class="formulaire" novalidate>
      <div class="grille-2 grille-2--large">
        <div class="carte formulaire">
          <div class="champ">
            <label for="quantite">Quantité (${unite === 'kg' ? 'en kg' : 'en sacs'})</label>
            <div class="quantite">
              <button type="button" data-pas="-1" aria-label="Moins">−</button>
              <input id="quantite" type="number" inputmode="numeric" min="1" max="${lot.quantite_disponible}" value="${Math.min(unite === 'kg' ? 50 : 1, lot.quantite_disponible)}">
              <button type="button" data-pas="1" aria-label="Plus">+</button>
            </div>
            <p class="aide" id="aide-quantite"></p>
          </div>

          <fieldset class="champ">
            <legend>Réception</legend>
            <div class="tuiles">
              <label class="tuile"><input type="radio" name="mode" value="point_retrait" checked>${icone('magasin')}<span>Point de retrait</span><small>par défaut</small></label>
              <label class="tuile" ${zones.length ? '' : 'aria-disabled="true"'}><input type="radio" name="mode" value="domicile" ${zones.length ? '' : 'disabled'}>${icone('accueil')}<span>À mon adresse</span><small>${zones.length ? 'zones couvertes' : 'pas encore disponible'}</small></label>
            </div>
          </fieldset>

          <div id="bloc-retrait" class="champ">
            <label for="point_retrait">Point de retrait</label>
            <select id="point_retrait">${(retraits || []).map((p) => `<option value="${p.id}">${esc(p.nom)} — ${esc(p.commune)}${p.horaires ? ` (${esc(p.horaires)})` : ''}</option>`).join('')}</select>
          </div>

          <div id="bloc-domicile" class="cache formulaire">
            <div class="champ"><label for="zone">Zone couverte</label>
              <select id="zone">${zones.map((z) => `<option value="${esc(z)}">${esc(z)}</option>`).join('')}</select></div>
            <div class="champ"><label for="adresse">Adresse de livraison</label>
              <textarea id="adresse" placeholder="Quartier, rue, repère (ex. en face de la pharmacie)"></textarea></div>
            <label class="case"><input type="checkbox" id="adresse-ok"><span>Je confirme que cette adresse est exacte et accessible</span></label>
          </div>

          <div class="champ"><label for="creneau">Créneau de réception</label>
            <select id="creneau">${creneauxProposes().map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
        </div>

        <div class="formulaire">
          <div class="carte resume-lot">
            <img src="${esc(urlPhoto(lot.photos?.[0]))}" alt="">
            <div><h2>${esc(nom)}</h2><p class="prix">${formatFCFA(lot.prix_vente_unitaire)} <span class="petit texte-doux">/ ${unite}</span></p>
              <p class="petit texte-doux">${formatQuantite(lot.quantite_disponible, lot.unite)} disponible(s) · ${esc(lot.point_relais_commune)}</p></div>
          </div>

          <div class="carte">
            <h2>Estimation</h2>
            <ul class="recap" id="recap"></ul>
            <p class="petit texte-doux" style="margin-top:8px">Le prix du transport est confirmé dans le devis, après l’acceptation d’un livreur. Vous payez ensuite par Wave ou Orange Money, avant tout achat au producteur.</p>
          </div>

          <button class="btn btn--accent btn--bloc" type="submit">Commander</button>
        </div>
      </div>
    </form>`;

  const form = document.getElementById('form-commande');
  const champQ = document.getElementById('quantite');
  const recap = document.getElementById('recap');

  const mode = () => form.querySelector('input[name="mode"]:checked').value;
  const quantite = () => Math.max(1, Math.min(lot.quantite_disponible, Math.floor(Number(champQ.value) || 1)));

  let minuterie;
  async function majEstimation() {
    const q = quantite();
    const poids = q * lot.poids_unitaire_kg;
    document.getElementById('aide-quantite').textContent = `${formatPoids(poids)} au total · ${lot.quantite_disponible} au maximum`;
    const produits = q * lot.prix_vente_unitaire;
    recap.innerHTML = `<li><span>Produits (${formatQuantite(q, lot.unite)})</span><strong>${formatFCFA(produits)}</strong></li>
      <li><span>Transport estimé</span><strong id="transport">…</strong></li>
      <li class="total"><span>Total livré estimé</span><span id="total">…</span></li>`;
    clearTimeout(minuterie);
    minuterie = setTimeout(async () => {
      const { data: prix } = await supabase.rpc('estimer_transport', {
        p_lot_id: lot.id, p_quantite: q,
        p_point_retrait_id: mode() === 'point_retrait' ? document.getElementById('point_retrait').value || null : null,
        p_zone: mode() === 'domicile' ? document.getElementById('zone').value : null
      });
      document.getElementById('transport').textContent = prix ? formatFCFA(prix) : 'aucun tarif pour ce poids';
      document.getElementById('total').textContent = prix ? formatFCFA(produits + prix) : formatFCFA(produits) + ' + transport';
    }, 200);
  }

  form.querySelector('.quantite').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pas]');
    if (!b) return;
    const pas = unite === 'kg' ? 10 : 1;
    champQ.value = Math.max(1, Math.min(lot.quantite_disponible, quantite() + Number(b.dataset.pas) * pas));
    majEstimation();
  });
  form.addEventListener('input', majEstimation);
  form.addEventListener('change', () => {
    document.getElementById('bloc-retrait').classList.toggle('cache', mode() !== 'point_retrait');
    document.getElementById('bloc-domicile').classList.toggle('cache', mode() !== 'domicile');
    majEstimation();
  });
  majEstimation();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = Number(champQ.value);
    if (!Number.isInteger(q) || q < 1) return afficherMessage('La quantité doit être un nombre entier supérieur à 0.', 'erreur');
    if (q > lot.quantite_disponible) return afficherMessage(`Quantité trop élevée : ${lot.quantite_disponible} au maximum.`, 'erreur');
    const m = mode();
    if (m === 'domicile') {
      if (!document.getElementById('adresse').value.trim()) return afficherMessage('Indiquez l’adresse de livraison.', 'erreur');
      if (!document.getElementById('adresse-ok').checked) return afficherMessage('Confirmez que l’adresse est exacte.', 'erreur');
    }
    const bouton = e.submitter;
    bouton.disabled = true;
    bouton.textContent = 'Réservation…';
    const { data: idCommande, error } = await supabase.rpc('creer_commande', {
      p_lot_id: lot.id,
      p_quantite: q,
      p_mode_reception: m,
      p_point_retrait_id: m === 'point_retrait' ? document.getElementById('point_retrait').value : null,
      p_zone: m === 'domicile' ? document.getElementById('zone').value : null,
      p_adresse: m === 'domicile' ? document.getElementById('adresse').value.trim() : null,
      p_creneau: document.getElementById('creneau').value
    });
    if (error) {
      bouton.disabled = false;
      bouton.textContent = 'Commander';
      return afficherErreur(error);
    }
    location.href = `${RACINE}commandes.html?commande=${encodeURIComponent(idCommande)}&nouvelle=1`;
  });
}
