// =====================================================================
// AgriConnect — verifier.js                                     (Lot 3)
// Fiche de vérification (étape 2) : 6 champs au maximum (produit,
// quantité, poids pesé, prix producteur, critères cochés, photo), durée
// de validité remplie par défaut. Objectif : moins de 3 minutes.
// Le prix de vente est calculé par la base, jamais saisi.
// =====================================================================

import { lien, RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatPoids, formatDate } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, demanderTexte, pendant } from '../commun/ui.js';
import { PRODUITS, CRITERES_PAR_DEFAUT, STATUTS_LOT, badge, nomProduit } from '../commun/statuts.js';
import { champPhotos, envoyerPhotos, urlPhoto } from './photos.js';

const profil = await exigerRole(['point_relais']);
afficherLayout(profil);
document.getElementById('retour').innerHTML = `${icone('gauche')}Tableau du point relais`;

const zone = document.getElementById('zone-verification');
const id = new URLSearchParams(location.search).get('id');
const debut = Date.now();

const { data: lot } = id ? await supabase.from('lots').select('*').eq('id', id).maybeSingle() : { data: null };
if (!lot) {
  etatVide(zone, 'Lot introuvable pour votre point relais.', `<a class="btn" href="${RACINE}relais.html">Retour au tableau</a>`);
} else if (lot.statut !== 'declare') {
  etatVide(zone, `Ce lot a déjà été traité : ${STATUTS_LOT[lot.statut]?.libelle || lot.statut}.`,
    `<a class="btn" href="${RACINE}relais.html">Retour au tableau</a>${lot.statut === 'disponible' ? ` <a class="btn btn--secondaire" href="${RACINE}lot.html?id=${encodeURIComponent(lot.id)}">Voir au catalogue</a>` : ''}`, 'coche');
} else {
  const [{ data: producteur }, { data: params }] = await Promise.all([
    supabase.from('producteurs').select('nom, prenom, village, telephone').eq('id', lot.producteur_id).maybeSingle(),
    supabase.from('parametres').select('cle, valeur').in('cle', ['taux_marge', 'validite_lot_jours'])
  ]);
  const p = Object.fromEntries((params || []).map((x) => [x.cle, Number(x.valeur)]));
  const marge = p.taux_marge ?? 0.1;
  const jours = p.validite_lot_jours ?? 7;
  const finValidite = new Date(Date.now() + jours * 86400000);
  const produit = PRODUITS[lot.produit];
  const unite = lot.unite === 'kg' ? 'kg' : 'sac';
  const poidsAttendu = lot.quantite_declaree * lot.poids_unitaire_kg;

  zone.innerHTML = `
    <div class="titre-page"><div><h1>Vérifier le lot</h1>
      <p>${esc(`${producteur?.prenom || ''} ${producteur?.nom || ''}`.trim())} · ${esc(producteur?.village || '')}</p></div>
      <span class="chrono" id="chrono">${icone('horloge')}0 min 00 s</span></div>
    <form id="form-verif" class="formulaire" novalidate>
      <div class="grille-2">
        <div class="carte formulaire">
          <div class="champ"><span class="libelle"><span class="numero-champ">1</span>Produit</span>
            <p style="margin:0"><strong>${esc(nomProduit(lot.produit))}</strong> · ${lot.unite === 'sac' ? `sacs de ${formatPoids(lot.poids_unitaire_kg)}` : 'vendu au kilo'} ${badge(STATUTS_LOT, lot.statut)}</p></div>

          <div class="champ"><label for="quantite"><span class="numero-champ">2</span>Quantité (${unite === 'kg' ? 'kg' : 'sacs'})</label>
            <input id="quantite" type="number" min="1" step="1" inputmode="numeric" value="${lot.quantite_declaree}" required>
            <p class="aide">Déclarée par le producteur : ${formatQuantite(lot.quantite_declaree, lot.unite)}</p></div>

          <div class="champ"><label for="poids"><span class="numero-champ">3</span>Poids pesé (kg)</label>
            <input id="poids" type="number" min="0.1" step="0.1" inputmode="decimal" required>
            <p class="attendu" id="attendu">Attendu : environ ${formatPoids(poidsAttendu)}</p></div>

          <div class="champ"><label for="prix"><span class="numero-champ">4</span>Prix producteur (FCFA par ${unite})</label>
            <input id="prix" type="number" min="1" step="50" inputmode="numeric" required>
            <div class="prix-calcule"><span>Prix de vente calculé (marge ${Math.round(marge * 100)} %)</span><strong id="prix-vente">—</strong></div></div>
        </div>

        <div class="formulaire">
          <fieldset class="carte champ">
            <legend><span class="numero-champ">5</span>Critères vérifiés</legend>
            <div class="liste-cases">${(produit?.criteres || CRITERES_PAR_DEFAUT).map((c, i) => `
              <label class="case"><input type="checkbox" name="critere" value="${esc(c)}" ${i < 3 ? '' : ''}><span>${esc(c)}</span></label>`).join('')}</div>
          </fieldset>

          <div class="carte champ"><span class="libelle"><span class="numero-champ">6</span>Photo du lot</span>
            ${lot.photos?.length ? `<p class="aide" style="margin-bottom:6px">Photo(s) envoyée(s) à la déclaration (vous pouvez les conserver ou ajouter une photo de vérification) :</p>
              <div class="photos-apercu" style="margin-bottom:8px">${lot.photos.map((p, i) => `<figure><img src="${esc(urlPhoto(p))}" alt="Photo déclarée ${i + 1}"></figure>`).join('')}</div>` : ''}
            <div id="photos"></div></div>

          <p class="encadre petit" style="margin:0">${icone('horloge', 'sr-only')}Validité : <strong>${jours} jours</strong>, jusqu’au ${formatDate(finValidite)}. Prix et critères sont fixes pendant cette durée.</p>

          <button class="btn btn--bloc" type="submit">${icone('verifie')}Valider le lot</button>
          <button class="btn btn--danger btn--bloc" type="button" id="refuser">Refuser le lot</button>
        </div>
      </div>
    </form>`;

  const chrono = document.getElementById('chrono');
  setInterval(() => {
    const s = Math.floor((Date.now() - debut) / 1000);
    chrono.innerHTML = `${icone('horloge')}${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  }, 1000);

  const form = document.getElementById('form-verif');
  const photosExistantes = lot.photos || [];
  const photos = champPhotos(document.getElementById('photos'), {
    libelle: photosExistantes.length ? 'Ajouter une photo de vérification (optionnel)' : 'Importer ou prendre une photo du lot',
    max: Math.max(1, 3 - photosExistantes.length),
    id: 'photos-lot'
  });
  form.addEventListener('erreur-photo', (e) => afficherMessage(e.detail, 'erreur'));

  const majCalculs = () => {
    const prix = Number(form.prix.value);
    document.getElementById('prix-vente').textContent = prix > 0 ? `${formatFCFA(Math.round(prix * (1 + marge)))} / ${unite}` : '—';
    const q = Number(form.quantite.value) || 0;
    document.getElementById('attendu').textContent = `Attendu : environ ${formatPoids(q * lot.poids_unitaire_kg)}`;
  };
  form.addEventListener('input', majCalculs);

  function invalide(champ, message) {
    champ?.setAttribute('aria-invalid', 'true');
    champ?.focus();
    afficherMessage(message, 'erreur');
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    form.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    const quantite = Number(form.quantite.value);
    const poids = Number(form.poids.value);
    const prix = Number(form.prix.value);
    const criteres = [...form.querySelectorAll('input[name="critere"]:checked')].map((c) => c.value);
    if (!Number.isInteger(quantite) || quantite < 1) return invalide(form.quantite, 'La quantité doit être supérieure à 0.');
    if (!(poids > 0)) return invalide(form.poids, 'Indiquez le poids pesé.');
    if (!(prix > 0)) return invalide(form.prix, 'Indiquez le prix producteur.');
    if (!criteres.length) return afficherMessage('Cochez les critères vérifiés.', 'erreur');
    if (!photos.fichiers().length && !photosExistantes.length) return afficherMessage('Ajoutez au moins une photo du lot.', 'erreur');

    await pendant(e.submitter, async () => {
      try {
        const nouveaux = photos.fichiers().length ? await envoyerPhotos(photos.fichiers(), 'verifications', lot.id) : [];
        const chemins = [...nouveaux, ...photosExistantes].slice(0, 3);
        const { error } = await supabase.rpc('verifier_lot', {
          p_lot_id: lot.id, p_valider: true, p_quantite: quantite, p_poids_pese_kg: poids,
          p_prix_achat_unitaire: Math.round(prix), p_criteres: criteres, p_photos: chemins, p_motif_refus: null
        });
        if (error) throw error;
        const { data: verifie } = await supabase.from('lots').select('prix_vente_unitaire, valide_jusqu_au').eq('id', lot.id).single();
        const duree = Math.round((Date.now() - debut) / 1000);
        zone.innerHTML = `<div class="carte succes-verif centre">
          <h1>${icone('verifie', 'sr-only')}Lot vérifié</h1>
          <p><strong>${esc(nomProduit(lot.produit))}</strong> · ${formatQuantite(quantite, lot.unite)} — vendu <strong>${formatFCFA(verifie.prix_vente_unitaire)} / ${unite}</strong>, jusqu’au ${formatDate(verifie.valide_jusqu_au)}.</p>
          <p class="texte-doux">Saisi en ${Math.floor(duree / 60)} min ${String(duree % 60).padStart(2, '0')} s. Votre rémunération est enregistrée (simulée).</p>
          <div class="actions actions--colonne"><a class="btn" href="${RACINE}lot.html?id=${encodeURIComponent(lot.id)}">Voir au catalogue</a>
            <a class="btn btn--secondaire" href="${RACINE}relais.html">Retour au tableau</a></div></div>`;
      } catch (err) { afficherErreur(err); }
    }, 'Envoi des photos…');
  });

  document.getElementById('refuser').addEventListener('click', async () => {
    const motif = await demanderTexte('Motif du refus (communiqué au producteur)', { titre: 'Refuser le lot', oui: 'Refuser le lot', placeholder: 'Qualité insuffisante, poids différent…' });
    if (motif === null) return;
    const { error } = await supabase.rpc('verifier_lot', { p_lot_id: lot.id, p_valider: false, p_motif_refus: motif });
    if (error) return afficherErreur(error);
    afficherMessage('Lot refusé.', 'succes');
    setTimeout(() => { location.href = lien('/relais.html'); }, 800);
  });
}
