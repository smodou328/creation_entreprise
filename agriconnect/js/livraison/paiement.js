// =====================================================================
// AgriConnect — paiement.js                                     (Lot 5)
// Devis et simulation interactive de paiement (Wave / Orange Money) :
// écran opérateur sandbox (QR/PIN Wave ou USSD/OTP Orange Money),
// progression en 3 étapes, possibilité de simuler un refus, reçu
// imprimable et code de retrait à 6 chiffres.
// Aucun argent réel n'est débité et aucune API externe n'est appelée.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatTelephone, formatDateHeure } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, ouvrirFenetre } from '../commun/ui.js';
import { MOYENS_PAIEMENT, nomProduit } from '../commun/statuts.js';
import { demarrerCompteARebours } from './compte-a-rebours.js';

const profil = await exigerRole(['client']);
afficherLayout(profil);
document.getElementById('retour').innerHTML = `${icone('gauche')}Mes commandes`;

const zone = document.getElementById('zone-paiement');
const id = new URLSearchParams(location.search).get('commande');
const { data: c } = id ? await supabase.from('v_commandes_client').select('*').eq('id', id).maybeSingle() : { data: null };

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const logoOperateur = (moyen) => `${RACINE}img/paiement/${moyen === 'wave' ? 'wave' : 'orange-money'}.svg`;

// QR code décoratif déterministe pour la simulation Wave (aucune dépendance externe)
function qrSimuleSVG(texte) {
  let graine = 2166136261;
  for (let i = 0; i < texte.length; i++) {
    graine ^= texte.charCodeAt(i);
    graine = Math.imul(graine, 16777619);
  }
  const n = 21;
  const estFinder = (r, col) =>
    (r < 7 && col < 7) || (r < 7 && col >= n - 7) || (r >= n - 7 && col < 7);
  const carres = [];
  const dessinerFinder = (x, y) => {
    carres.push(`<rect x="${x}" y="${y}" width="7" height="7" fill="#0f172a"/>`);
    carres.push(`<rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/>`);
    carres.push(`<rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="#0284c7"/>`);
  };
  dessinerFinder(0, 0);
  dessinerFinder(n - 7, 0);
  dessinerFinder(0, n - 7);
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (estFinder(r, col)) continue;
      graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0;
      if (graine % 2 === 0) carres.push(`<rect x="${col}" y="${r}" width="1" height="1" fill="#0f172a"/>`);
    }
  }
  return `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code Wave simulé">${carres.join('')}</svg>`;
}

function imprimerRecu({ reference, refTxn, dateStr, moyen, tel, produit, quantite, unite, prixProduits, prixTransport, total, code, lieu, creneau }) {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${esc(reference)} — AgriConnect</title>
    <style>
      body { font-family: Arial, sans-serif; color: #1b241d; max-width: 480px; margin: 24px auto; font-size: 13px; }
      h1 { color: #1B5E20; margin: 0 0 4px; font-size: 20px; }
      .badge { display: inline-block; padding: 3px 8px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: 11px; font-weight: 700; margin-bottom: 12px; }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; }
      td { padding: 6px 0; border-bottom: 1px dashed #d7ded8; }
      td:last-child { text-align: right; font-weight: 600; }
      .total td { border-top: 2px solid #1b241d; border-bottom: 0; font-size: 16px; font-weight: 700; padding-top: 10px; }
      .code { text-align: center; padding: 12px; border: 2px solid #1B5E20; border-radius: 8px; margin-top: 16px; }
      .code strong { display: block; font-size: 28px; letter-spacing: 8px; color: #1B5E20; margin-top: 4px; }
    </style></head><body>
    <h1>AgriConnect — Reçu de paiement</h1>
    <span class="badge">PAIEMENT SIMULÉ (DÉMONSTRATION)</span>
    <table>
      <tr><td>Commande</td><td>${esc(reference)}</td></tr>
      <tr><td>Transaction</td><td>${esc(refTxn)}</td></tr>
      <tr><td>Date</td><td>${esc(dateStr)}</td></tr>
      <tr><td>Opérateur</td><td>${esc(MOYENS_PAIEMENT[moyen] || moyen)} (simulé)</td></tr>
      <tr><td>Numéro débité</td><td>${esc(formatTelephone(`221${tel}`))}</td></tr>
      <tr><td>Produit</td><td>${esc(produit)} · ${esc(formatQuantite(quantite, unite))}</td></tr>
      <tr><td>Marchandise</td><td>${esc(formatFCFA(prixProduits))}</td></tr>
      <tr><td>Transport</td><td>${esc(formatFCFA(prixTransport))}</td></tr>
      <tr class="total"><td>Total payé</td><td>${esc(formatFCFA(total))}</td></tr>
    </table>
    <p><strong>Réception :</strong> ${lieu}<br><strong>Créneau :</strong> ${esc(creneau)}</p>
    <div class="code">Code secret de retrait (à remettre au livreur)<strong>${esc(code)}</strong></div>
  </body></html>`;
  const cadre = document.createElement('iframe');
  cadre.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(cadre);
  cadre.contentDocument.open();
  cadre.contentDocument.write(html);
  cadre.contentDocument.close();
  cadre.contentWindow.focus();
  cadre.contentWindow.print();
  setTimeout(() => cadre.remove(), 2000);
}

if (!c) {
  etatVide(zone, 'Commande introuvable.', `<a class="btn" href="${RACINE}commandes.html">Mes commandes</a>`);
} else if (c.statut !== 'devis_envoye') {
  etatVide(zone, c.statut === 'annulee'
    ? 'Cette commande est annulée (devis expiré ou annulation) : elle ne peut plus être payée.'
    : 'Cette commande n’attend pas de paiement.',
  `<a class="btn" href="${RACINE}commandes.html?commande=${encodeURIComponent(c.id)}">Voir la commande</a>`, 'info');
} else {
  const lieu = c.mode_reception === 'domicile' ? `${esc(c.zone)} — ${esc(c.adresse)}` : `${esc(c.retrait_nom)}, ${esc(c.retrait_commune)}`;
  const produitNom = nomProduit(c.produit);

  function afficherFormulaire(erreurSimulation = '') {
    zone.innerHTML = `
      <h1>Paiement</h1>
      <p class="mention-simulation">${icone('info')}<span>Paiement simulé — démonstration. Aucun argent n’est débité et aucun service de paiement réel n’est appelé.</span></p>
      ${erreurSimulation ? `<div class="encadre encadre--erreur section" style="margin-top:12px" role="alert"><strong>Paiement refusé (simulation)</strong><br>${esc(erreurSimulation)} Votre devis reste actif : vous pouvez réessayer.</div>` : ''}
      <div class="grille-2" style="margin-top:16px">
        <div class="devis">
          <h3>Commande ${esc(c.reference)} <span id="rebours"></span></h3>
          <ul class="recap">
            <li><span>${esc(produitNom)} · ${formatQuantite(c.quantite, c.unite)}</span><strong>${formatFCFA(c.prix_produits)}</strong></li>
            <li><span>Transport</span><strong>${formatFCFA(c.prix_transport)}</strong></li>
            <li class="total"><span>Prix livré</span><span>${formatFCFA(c.total_livre)}</span></li>
          </ul>
          <p class="petit" style="margin:8px 0 0">Réception : ${lieu}<br>Créneau : ${esc(c.creneau)}</p>
        </div>
        <form id="form-paiement" class="carte formulaire" novalidate>
          <fieldset class="champ">
            <legend>Choisissez votre opérateur mobile money</legend>
            <div class="tuiles">
              <label class="tuile tuile--wave">
                <input type="radio" name="moyen" value="wave" checked>
                <img class="icone-operateur" src="${logoOperateur('wave')}" alt="Wave" width="52" height="52">
                <span class="tuile__nom">Wave</span>
                <small>QR / PIN · simulé</small>
              </label>
              <label class="tuile tuile--om">
                <input type="radio" name="moyen" value="orange_money">
                <img class="icone-operateur" src="${logoOperateur('orange_money')}" alt="Orange Money" width="52" height="52">
                <span class="tuile__nom">Orange Money</span>
                <small>Code OTP #144# · simulé</small>
              </label>
            </div>
          </fieldset>
          <div class="champ">
            <label for="telephone">Numéro du compte de paiement</label>
            <input id="telephone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="77 123 45 67" value="${esc(formatTelephone(profil.telephone).replace('—', ''))}">
            <p class="aide" id="aide-operateur">Compte Wave Sénégal : 9 chiffres commençant par 7.</p>
          </div>
          <button class="btn btn--accent btn--bloc" type="submit">Continuer vers le paiement (${formatFCFA(c.total_livre)})</button>
          <p class="petit texte-doux centre" style="margin-bottom:0">AgriConnect n’achète au producteur qu’après votre paiement. Votre code de retrait s’affiche juste après.</p>
        </form>
      </div>`;

    demarrerCompteARebours(document.getElementById('rebours'), c.devis_expire_le);

    const form = document.getElementById('form-paiement');
    const aide = document.getElementById('aide-operateur');
    form.addEventListener('change', (e) => {
      if (e.target.name === 'moyen') {
        aide.textContent = e.target.value === 'wave'
          ? 'Compte Wave Sénégal : 9 chiffres commençant par 7.'
          : 'Compte Orange Money Sénégal : un code OTP simulé (#144#) sera généré à l’étape suivante.';
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const moyen = form.querySelector('input[name="moyen"]:checked').value;
      const tel = document.getElementById('telephone').value.replace(/\D/g, '').replace(/^221/, '');
      if (!/^7\d{8}$/.test(tel)) {
        document.getElementById('telephone').setAttribute('aria-invalid', 'true');
        return afficherMessage('Numéro invalide : 9 chiffres commençant par 7.', 'erreur');
      }
      ouvrirSandboxOperateur(moyen, tel);
    });
  }

  function ouvrirSandboxOperateur(moyen, tel) {
    const estWave = moyen === 'wave';
    const otpDemo = String(Math.floor(100000 + Math.random() * 900000));
    const telFormate = formatTelephone(`221${tel}`);
    const { element, fermer } = ouvrirFenetre(`
      <div class="sandbox-entete ${estWave ? 'sandbox-entete--wave' : 'sandbox-entete--om'}">
        <img class="icone-operateur" src="${logoOperateur(moyen)}" alt="${esc(MOYENS_PAIEMENT[moyen])}" width="52" height="52">
        <div>
          <h2>${esc(MOYENS_PAIEMENT[moyen])} — Paiement sécurisé</h2>
          <p>Environnement sandbox (simulation de démonstration)</p>
        </div>
      </div>
      <div class="sandbox-resume">
        <dl class="details">
          <dt>Marchand</dt><dd>AgriConnect Sénégal</dd>
          <dt>Commande</dt><dd>${esc(c.reference)}</dd>
          <dt>Compte débité</dt><dd>${esc(telFormate)}</dd>
          <dt>Montant à payer</dt><dd><strong class="prix">${formatFCFA(c.total_livre)}</strong></dd>
        </dl>
      </div>
      ${estWave ? `
        <div class="sandbox-qr">
          ${qrSimuleSVG(`${c.reference}-${tel}-${c.total_livre}`)}
          <span class="petit texte-doux">QR Wave simulé · ou confirmez avec votre code secret à 4 chiffres</span>
        </div>
        <form class="formulaire" id="form-sandbox" novalidate>
          <div class="champ">
            <label for="secret-sandbox">Code secret Wave (4 chiffres — démo : ex. 1234)</label>
            <input id="secret-sandbox" class="saisie-pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••" required>
            <p class="aide"><button class="btn btn--texte btn--petit" type="button" id="remplir-demo" style="padding:0;min-height:auto">Remplir le PIN de démo (1234)</button></p>
          </div>
          <div class="actions actions--colonne">
            <button class="btn btn--accent" type="submit">Confirmer ${formatFCFA(c.total_livre)}</button>
            <button class="btn btn--secondaire btn--petit" type="button" id="simuler-echec">Simuler un refus (solde insuffisant)</button>
            <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
          </div>
        </form>` : `
        <div class="sandbox-sms">
          <div><div class="petit texte-doux">SMS Orange Money (#144#391# · simulé)</div>
            Code temporaire : <strong>${otpDemo}</strong></div>
          <button class="btn btn--secondaire btn--petit" type="button" id="remplir-demo">Recopier</button>
        </div>
        <form class="formulaire" id="form-sandbox" novalidate>
          <div class="champ">
            <label for="secret-sandbox">Code OTP Orange Money (6 chiffres)</label>
            <input id="secret-sandbox" class="saisie-code" type="text" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="${otpDemo}" required>
          </div>
          <div class="actions actions--colonne">
            <button class="btn btn--accent" type="submit">Valider et payer ${formatFCFA(c.total_livre)}</button>
            <button class="btn btn--secondaire btn--petit" type="button" id="simuler-echec">Simuler un refus (solde insuffisant)</button>
            <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
          </div>
        </form>`}`);

    const champ = element.querySelector('#secret-sandbox');
    element.querySelector('#remplir-demo').addEventListener('click', () => {
      champ.value = estWave ? '1234' : otpDemo;
      champ.focus();
    });

    element.querySelector('#simuler-echec').addEventListener('click', async () => {
      fermer();
      await executerPaiement(moyen, tel, true);
    });

    element.querySelector('#form-sandbox').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const val = champ.value.trim();
      if (estWave && !/^\d{4}$/.test(val)) {
        return afficherMessage('Saisissez un code PIN simulé de 4 chiffres (ex. 1234).', 'erreur');
      }
      if (!estWave && val !== otpDemo) {
        return afficherMessage(`Code OTP incorrect. Saisissez le code affiché : ${otpDemo}.`, 'erreur');
      }
      fermer();
      await executerPaiement(moyen, tel, false);
    });
  }

  async function executerPaiement(moyen, tel, simulerRefus) {
    const nomOp = MOYENS_PAIEMENT[moyen];
    const attente = document.createElement('div');
    attente.className = 'ecran-attente';
    attente.setAttribute('role', 'status');
    attente.innerHTML = `<img class="icone-operateur" src="${logoOperateur(moyen)}" alt="${esc(nomOp)}" width="52" height="52">
      <div class="chargement"></div>
      <h2>Traitement ${esc(nomOp)} en cours…</h2>
      <p class="texte-doux">${formatFCFA(c.total_livre)} · ${esc(formatTelephone(`221${tel}`))} (simulation)</p>
      <ol class="etapes-paiement">
        <li id="ep-1" class="active">1. Connexion à ${esc(nomOp)} (sandbox)…</li>
        <li id="ep-2">2. Vérification du solde et autorisation…</li>
        <li id="ep-3">3. Validation AgriConnect et génération du code de retrait…</li>
      </ol>`;
    document.body.appendChild(attente);

    await pause(650);
    attente.querySelector('#ep-1').className = 'faite';
    attente.querySelector('#ep-2').className = 'active';
    await pause(700);

    if (simulerRefus) {
      attente.remove();
      afficherMessage(`Paiement ${nomOp} refusé : solde insuffisant (simulation).`, 'erreur', 6000);
      return afficherFormulaire(`Solde insuffisant sur le compte ${nomOp} ${formatTelephone(`221${tel}`)}.`);
    }

    attente.querySelector('#ep-2').className = 'faite';
    attente.querySelector('#ep-3').className = 'active';
    const [{ data: r, error }] = await Promise.all([
      supabase.rpc('payer_commande', { p_commande_id: c.id, p_moyen: moyen, p_telephone: tel }),
      pause(750)
    ]);
    attente.remove();
    if (error) return afficherErreur(error);

    if (!r.ok) {
      zone.innerHTML = `<div class="encadre encadre--erreur succes-paiement">
          <h1>Paiement refusé</h1><p>${esc(r.message)}</p>
          <a class="btn" href="${RACINE}catalogue.html">Retour au catalogue</a></div>`;
      return;
    }

    // Récupère la référence du mouvement enregistré en base (si disponible)
    const { data: mvt } = await supabase.from('mouvements')
      .select('reference, created_at')
      .eq('commande_id', c.id)
      .eq('type', 'paiement_client')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const refTxn = mvt?.reference || `${moyen === 'wave' ? 'WAV' : 'OM'}-${Date.now().toString().slice(-8)}`;
    const dateStr = formatDateHeure(mvt?.created_at || new Date().toISOString());

    zone.innerHTML = `
      <div class="succes-paiement carte">
        <div class="succes-paiement__icone">${icone('coche')}</div>
        <h1>Paiement confirmé</h1>
        <p>Commande <strong>${esc(r.reference)}</strong> payée par <strong>${esc(nomOp)}</strong> (simulé).<br>Le bon d’achat vient d’être envoyé au producteur.</p>
        <div class="recu-boite">
          <dl class="details">
            <dt>Opérateur</dt><dd><span class="ligne-operateur"><img class="icone-operateur icone-operateur--petit" src="${logoOperateur(moyen)}" alt="">${esc(nomOp)}</span></dd>
            <dt>N° transaction</dt><dd><code>${esc(refTxn)}</code></dd>
            <dt>Date</dt><dd>${esc(dateStr)}</dd>
            <dt>Compte débité</dt><dd>${esc(formatTelephone(`221${tel}`))}</dd>
            <dt>Total payé</dt><dd><strong class="prix">${formatFCFA(c.total_livre)}</strong></dd>
          </dl>
        </div>
        <h2>Votre code de retrait</h2>
        <div class="code-retrait">${[...r.code].map((d) => `<span>${d}</span>`).join('')}</div>
        <button class="btn btn--texte btn--petit" type="button" id="copier-code">Copier le code</button>
        <p class="petit texte-doux">Conservez ce code : vous le remettrez au livreur à la réception. Il reste visible dans « Mes commandes ».</p>
        <div class="actions actions--colonne" style="width:100%">
          <a class="btn btn--bloc" href="${RACINE}commandes.html?commande=${encodeURIComponent(c.id)}">Suivre ma commande</a>
          <button class="btn btn--secondaire btn--bloc" type="button" id="imprimer-recu">Imprimer / Télécharger le reçu</button>
        </div>
      </div>`;

    document.getElementById('copier-code').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(r.code);
        afficherMessage(`Code ${r.code} copié.`, 'succes');
      } catch {
        afficherMessage(`Votre code de retrait : ${r.code}`, 'info');
      }
    });

    document.getElementById('imprimer-recu').addEventListener('click', () => {
      imprimerRecu({
        reference: r.reference, refTxn, dateStr, moyen, tel,
        produit: produitNom, quantite: c.quantite, unite: c.unite,
        prixProduits: c.prix_produits, prixTransport: c.prix_transport,
        total: c.total_livre, code: r.code, lieu, creneau: c.creneau
      });
    });
  }

  afficherFormulaire();
}
