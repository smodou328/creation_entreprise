// =====================================================================
// AgriConnect — paiement.js                                     (Lot 5)
// Devis et paiement SIMULÉ (Wave ou Orange Money) : aucune API de
// paiement réelle, aucun argent débité. La base refuse un devis expiré,
// enregistre le paiement, génère le code de retrait et le bon d'achat.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatTelephone } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage } from '../commun/ui.js';
import { MOYENS_PAIEMENT, nomProduit } from '../commun/statuts.js';
import { demarrerCompteARebours } from './compte-a-rebours.js';

const profil = await exigerRole(['client']);
afficherLayout(profil);
document.getElementById('retour').innerHTML = `${icone('gauche')}Mes commandes`;

const zone = document.getElementById('zone-paiement');
const id = new URLSearchParams(location.search).get('commande');
const { data: c } = id ? await supabase.from('v_commandes_client').select('*').eq('id', id).maybeSingle() : { data: null };

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

if (!c) {
  etatVide(zone, 'Commande introuvable.', '<a class="btn" href="${RACINE}commandes.html">Mes commandes</a>');
} else if (c.statut !== 'devis_envoye') {
  etatVide(zone, c.statut === 'annulee'
    ? 'Cette commande est annulée (devis expiré ou annulation) : elle ne peut plus être payée.'
    : 'Cette commande n’attend pas de paiement.',
  `<a class="btn" href="${RACINE}commandes.html?commande=${encodeURIComponent(c.id)}">Voir la commande</a>`, 'info');
} else {
  const lieu = c.mode_reception === 'domicile' ? `${esc(c.zone)} — ${esc(c.adresse)}` : `${esc(c.retrait_nom)}, ${esc(c.retrait_commune)}`;
  zone.innerHTML = `
    <h1>Paiement</h1>
    <p class="mention-simulation">${icone('info')}<span>Paiement simulé — démonstration. Aucun argent n’est débité et aucun service de paiement réel n’est appelé.</span></p>
    <div class="devis section" style="margin-top:16px">
      <h3>Commande ${esc(c.reference)} <span id="rebours"></span></h3>
      <ul class="recap">
        <li><span>${esc(nomProduit(c.produit))} · ${formatQuantite(c.quantite, c.unite)}</span><strong>${formatFCFA(c.prix_produits)}</strong></li>
        <li><span>Transport</span><strong>${formatFCFA(c.prix_transport)}</strong></li>
        <li class="total"><span>Prix livré</span><span>${formatFCFA(c.total_livre)}</span></li>
      </ul>
      <p class="petit" style="margin:8px 0 0">Réception : ${lieu}<br>Créneau : ${esc(c.creneau)}</p>
    </div>
    <form id="form-paiement" class="formulaire" novalidate>
      <fieldset class="champ">
        <legend>Payer avec</legend>
        <div class="tuiles">
          ${Object.entries(MOYENS_PAIEMENT).map(([code, nom], i) => `
            <label class="tuile"><input type="radio" name="moyen" value="${code}" ${i === 0 ? 'checked' : ''}>${icone('portefeuille')}<span class="tuile__nom">${nom}</span><small>simulé</small></label>`).join('')}
        </div>
      </fieldset>
      <div class="champ">
        <label for="telephone">Numéro du compte de paiement</label>
        <input id="telephone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="77 123 45 67" value="${esc(formatTelephone(profil.telephone).replace('—', ''))}">
      </div>
      <button class="btn btn--accent btn--bloc" type="submit">Payer ${formatFCFA(c.total_livre)}</button>
      <p class="petit texte-doux centre">AgriConnect n’achète au producteur qu’après votre paiement. Votre code de retrait s’affiche juste après.</p>
    </form>`;

  demarrerCompteARebours(document.getElementById('rebours'), c.devis_expire_le);

  document.getElementById('form-paiement').addEventListener('submit', async (e) => {
    e.preventDefault();
    const moyen = e.target.querySelector('input[name="moyen"]:checked').value;
    const tel = document.getElementById('telephone').value.replace(/\D/g, '').replace(/^221/, '');
    if (!/^7\d{8}$/.test(tel)) {
      document.getElementById('telephone').setAttribute('aria-invalid', 'true');
      return afficherMessage('Numéro invalide : 9 chiffres commençant par 7.', 'erreur');
    }

    // Écran « paiement en cours » pendant 2 secondes (CDC §10, lot 5)
    const attente = document.createElement('div');
    attente.className = 'ecran-attente';
    attente.setAttribute('role', 'status');
    attente.innerHTML = `<div class="chargement"></div><h2>Paiement en cours…</h2>
      <p class="texte-doux">${esc(MOYENS_PAIEMENT[moyen])} — ${formatFCFA(c.total_livre)}<br>Simulation : aucune validation n’est demandée sur votre téléphone.</p>`;
    document.body.appendChild(attente);
    await pause(2000);

    const { data: r, error } = await supabase.rpc('payer_commande', { p_commande_id: c.id, p_moyen: moyen, p_telephone: tel });
    attente.remove();
    if (error) return afficherErreur(error);

    if (!r.ok) {
      zone.innerHTML = `<div class="encadre encadre--erreur succes-paiement">
          <h1>Paiement refusé</h1><p>${esc(r.message)}</p>
          <a class="btn" href="${RACINE}catalogue.html">Retour au catalogue</a></div>`;
      return;
    }
    zone.innerHTML = `
      <div class="succes-paiement carte">
        <div class="succes-paiement__icone">${icone('coche')}</div>
        <h1>Paiement reçu</h1>
        <p>Commande <strong>${esc(r.reference)}</strong> payée par ${esc(MOYENS_PAIEMENT[moyen])} (simulé).<br>Le bon d’achat est envoyé au producteur.</p>
        <h2>Votre code de retrait</h2>
        <div class="code-retrait">${[...r.code].map((d) => `<span>${d}</span>`).join('')}</div>
        <p class="petit texte-doux">Notez-le : vous le donnerez au livreur à la réception. Il reste visible dans « Mes commandes ».</p>
        <a class="btn btn--bloc" href="${RACINE}commandes.html?commande=${encodeURIComponent(c.id)}">Suivre ma commande</a>
      </div>`;
  });
}
