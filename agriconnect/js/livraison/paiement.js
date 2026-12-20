// =====================================================================
// AgriConnect — paiement.js                                     (Lot 5)
// Page de paiement élégante et écran opérateur dédié (Wave bleu cyan /
// Orange Money noir & orange) : QR + cases PIN Wave, notification SMS
// #144# + cases OTP Orange Money, progression 3 étapes, simulation de
// refus, reçu en modale, code de retrait et envoi direct au livreur.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatPoids, formatTelephone, formatDateHeure } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, pendant } from '../commun/ui.js';
import { MOYENS_PAIEMENT, nomProduit, imageProduit } from '../commun/statuts.js';
import { urlPhoto } from '../relais/photos.js';
import { demarrerCompteARebours, arreterTousLesComptes } from './compte-a-rebours.js';
import { ouvrirRecuModal } from './recu.js';

const profil = await exigerRole(['client']);
afficherLayout(profil);
document.getElementById('retour').innerHTML = `${icone('gauche')}Mes commandes`;

const zone = document.getElementById('zone-paiement');
const id = new URLSearchParams(location.search).get('commande');
const { data: c } = id ? await supabase.from('v_commandes_client').select('*').eq('id', id).maybeSingle() : { data: null };

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const logoOperateur = (moyen) => `${RACINE}img/paiement/${moyen === 'wave' ? 'wave' : 'orange-money'}.svg`;

// QR code décoratif déterministe pour Wave (sans dépendance externe)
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
    carres.push(`<rect x="${x}" y="${y}" width="7" height="7" rx="1.2" fill="#0f172a"/>`);
    carres.push(`<rect x="${x + 1}" y="${y + 1}" width="5" height="5" rx="0.8" fill="#fff"/>`);
    carres.push(`<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.5" fill="#1DC8FF"/>`);
  };
  dessinerFinder(0, 0);
  dessinerFinder(n - 7, 0);
  dessinerFinder(0, n - 7);
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (estFinder(r, col)) continue;
      if (r >= 8 && r <= 12 && col >= 8 && col <= 12) continue; // espace central pour le logo
      graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0;
      if (graine % 2 === 0) carres.push(`<rect x="${col}" y="${r}" width="1" height="1" rx="0.2" fill="#0f172a"/>`);
    }
  }
  return `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code Wave">${carres.join('')}</svg>`;
}

function barreEtapesCheckout(etapeActive) {
  const etapes = ['Opérateur', 'Validation', 'Confirmation'];
  return `<ol class="checkout-steps" aria-label="Étapes du paiement">${etapes.map((nom, i) => {
    const n = i + 1;
    const cls = n < etapeActive ? 'faite' : n === etapeActive ? 'active' : '';
    return `<li class="${cls}"><span>${n < etapeActive ? icone('coche') : n}</span>${esc(nom)}</li>`;
  }).join('')}</ol>`;
}

if (!c) {
  etatVide(zone, 'Commande introuvable.', `<a class="btn" href="${RACINE}commandes.html">Mes commandes</a>`);
} else if (c.statut !== 'devis_envoye') {
  etatVide(zone, c.statut === 'annulee'
    ? 'Cette commande est annulée (devis expiré ou annulation) : elle ne peut plus être payée.'
    : 'Cette commande n’attend pas de paiement.',
  `<a class="btn" href="${RACINE}commandes.html?commande=${encodeURIComponent(c.id)}">Voir la commande</a>`, 'info');
} else {
  const lieuTexte = c.mode_reception === 'domicile' ? `À domicile — ${c.zone} : ${c.adresse}` : `${c.retrait_nom}, ${c.retrait_commune}`;
  const lieu = esc(lieuTexte);
  const produitNom = nomProduit(c.produit);
  const photoSrc = (!c.photo || c.photo.startsWith('/img/produits/')) ? imageProduit(c.produit) : urlPhoto(c.photo);
  const photoSecours = imageProduit(c.produit);
  let moyenChoisi = 'wave';
  let telChoisi = formatTelephone(profil.telephone).replace('—', '');

  function afficherFormulaire(erreurSimulation = '') {
    arreterTousLesComptes();
    const estWave = moyenChoisi === 'wave';

    zone.innerHTML = `
      <div class="paiement-hero">
        <div class="paiement-hero__gauche">
          <span class="paiement-hero__badge">${icone('cadenas')}Paiement sécurisé AgriConnect</span>
          <h1>Régler votre commande</h1>
          <p>Commande <strong>${esc(c.reference)}</strong> · ${esc(produitNom)} (${formatQuantite(c.quantite, c.unite)})</p>
        </div>
        <div class="paiement-hero__droite">
          <span class="paiement-hero__montant-label">Total livré à payer</span>
          <strong class="paiement-hero__montant">${formatFCFA(c.total_livre)}</strong>
          <div id="rebours" class="paiement-hero__rebours"></div>
        </div>
      </div>

      ${barreEtapesCheckout(1)}

      ${erreurSimulation ? `<div class="encadre encadre--erreur section" style="margin-bottom:16px" role="alert"><strong>Paiement refusé</strong><br>${esc(erreurSimulation)} Votre devis reste actif : vous pouvez réessayer ou changer d’opérateur.</div>` : ''}

      <div class="grille-2 grille-2--large">
        <form id="form-paiement" class="carte carte-paiement formulaire" novalidate>
          <div class="carte-paiement__entete">
            <h2>1. Choisissez votre opérateur</h2>
            <span class="badge badge--info">Mode démonstration</span>
          </div>

          <div class="tuiles-paiement">
            <label class="tuile-op tuile-op--wave">
              <input type="radio" name="moyen" value="wave" ${estWave ? 'checked' : ''}>
              <span class="tuile-op__check" aria-hidden="true">${icone('coche')}</span>
              <img class="icone-operateur" src="${logoOperateur('wave')}" alt="Wave" width="56" height="56">
              <strong>Wave</strong>
              <small>QR Code ou PIN · Instantané</small>
            </label>
            <label class="tuile-op tuile-op--om">
              <input type="radio" name="moyen" value="orange_money" ${!estWave ? 'checked' : ''}>
              <span class="tuile-op__check" aria-hidden="true">${icone('coche')}</span>
              <img class="icone-operateur" src="${logoOperateur('orange_money')}" alt="Orange Money" width="56" height="56">
              <strong>Orange Money</strong>
              <small>Code OTP #144# · Instantané</small>
            </label>
          </div>

          <div class="champ">
            <label for="telephone">Numéro du compte mobile money</label>
            <div class="champ-tel-sn">
              <span class="champ-tel-sn__prefixe">🇸🇳 +221</span>
              <input id="telephone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="77 123 45 67" value="${esc(telChoisi)}">
            </div>
            <p class="aide" id="aide-operateur">${estWave
              ? 'Compte Wave Sénégal : 9 chiffres commençant par 7.'
              : 'Compte Orange Money Sénégal : un code temporaire #144# s’affichera à l’étape suivante.'}</p>
          </div>

          <button class="btn btn--bloc btn-payer-op ${estWave ? 'btn-payer-op--wave' : 'btn-payer-op--om'}" id="btn-continuer-paiement" type="submit">
            <img class="icone-operateur icone-operateur--petit" id="icone-btn-op" src="${logoOperateur(moyenChoisi)}" alt="">
            <span id="texte-btn-op">Payer ${formatFCFA(c.total_livre)} avec ${esc(MOYENS_PAIEMENT[moyenChoisi])}</span>
          </button>

          <ul class="garanties-paiement">
            <li>${icone('verifie')}<span>Achat au producteur déclenché après paiement</span></li>
            <li>${icone('cadenas')}<span>Code secret à 6 chiffres à la réception</span></li>
            <li>${icone('info')}<span>Mode démonstration : aucun débit réel</span></li>
          </ul>
        </form>

        <aside class="carte recap-paiement">
          <div class="recap-paiement__produit">
            <img src="${esc(photoSrc)}" onerror="this.onerror=null;this.src='${esc(photoSecours)}'" alt="${esc(produitNom)}">
            <div>
              <span class="badge badge--succes">${icone('verifie')}Lot vérifié</span>
              <h3>${esc(produitNom)}</h3>
              <p class="petit texte-doux" style="margin:0">${formatQuantite(c.quantite, c.unite)} · ${formatPoids(c.poids_kg)}</p>
            </div>
          </div>

          <ul class="recap">
            <li><span>Marchandise</span><strong>${formatFCFA(c.prix_produits)}</strong></li>
            <li><span>Transport partenaire (${esc(c.livreur_prenom || 'grille')})</span><strong>${formatFCFA(c.prix_transport)}</strong></li>
            <li><span>Frais de paiement</span><strong class="texte-vert">0 FCFA</strong></li>
            <li class="total"><span>Total livré</span><span>${formatFCFA(c.total_livre)}</span></li>
          </ul>

          <dl class="details recap-paiement__infos">
            <dt>Départ</dt><dd>${esc(c.enlevement_commune)}</dd>
            <dt>Réception</dt><dd>${lieu}</dd>
            <dt>Créneau</dt><dd>${esc(c.creneau)}</dd>
          </dl>
        </aside>
      </div>`;

    demarrerCompteARebours(document.getElementById('rebours'), c.devis_expire_le, { prefixe: 'Devis valable' });

    const form = document.getElementById('form-paiement');
    const aide = document.getElementById('aide-operateur');
    const btnPayer = document.getElementById('btn-continuer-paiement');
    const iconeBtn = document.getElementById('icone-btn-op');
    const texteBtn = document.getElementById('texte-btn-op');

    form.addEventListener('change', (e) => {
      if (e.target.name === 'moyen') {
        moyenChoisi = e.target.value;
        const w = moyenChoisi === 'wave';
        aide.textContent = w
          ? 'Compte Wave Sénégal : 9 chiffres commençant par 7.'
          : 'Compte Orange Money Sénégal : un code temporaire #144# s’affichera à l’étape suivante.';
        btnPayer.classList.toggle('btn-payer-op--wave', w);
        btnPayer.classList.toggle('btn-payer-op--om', !w);
        iconeBtn.src = logoOperateur(moyenChoisi);
        texteBtn.textContent = `Payer ${formatFCFA(c.total_livre)} avec ${MOYENS_PAIEMENT[moyenChoisi]}`;
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      moyenChoisi = form.querySelector('input[name="moyen"]:checked').value;
      telChoisi = document.getElementById('telephone').value.trim();
      const tel = telChoisi.replace(/\D/g, '').replace(/^221/, '');
      if (!/^7\d{8}$/.test(tel)) {
        document.getElementById('telephone').setAttribute('aria-invalid', 'true');
        return afficherMessage('Numéro invalide : 9 chiffres commençant par 7.', 'erreur');
      }
      afficherPageOperateur(moyenChoisi, tel);
    });
  }

  // Page dédiée Wave (bleu cyan) ou Orange Money (noir & orange) au clic sur Payer
  function afficherPageOperateur(moyen, tel) {
    arreterTousLesComptes();
    const estWave = moyen === 'wave';
    const nomOp = MOYENS_PAIEMENT[moyen];
    const otpDemo = String(Math.floor(100000 + Math.random() * 900000));
    const telFormate = formatTelephone(`221${tel}`);
    const nbChiffres = estWave ? 4 : 6;

    window.scrollTo({ top: 0, behavior: 'smooth' });

    zone.innerHTML = `
      ${barreEtapesCheckout(2)}
      <section class="portail-op ${estWave ? 'portail-op--wave' : 'portail-op--om'}" aria-label="Portail de paiement ${esc(nomOp)}">
        <div class="portail-op__entete">
          <button class="portail-op__retour" type="button" id="retour-choix">${icone('gauche')}<span>Changer</span></button>
          <div class="portail-op__identite">
            <img class="icone-operateur" src="${logoOperateur(moyen)}" alt="${esc(nomOp)}" width="58" height="58">
            <div>
              <span class="portail-op__securite">${icone('cadenas')}Paiement sécurisé</span>
              <h1>${esc(nomOp)} Sénégal</h1>
            </div>
          </div>
          <div class="portail-op__montant">
            <span>Montant à débiter</span>
            <strong>${formatFCFA(c.total_livre)}</strong>
            <small>Marchand : AgriConnect Sénégal · Compte ${esc(telFormate)}</small>
          </div>
        </div>

        <div class="portail-op__corps">
          ${estWave ? `
            <div class="portail-op__col-visuel">
              <div class="wave-carte-qr">
                <div class="wave-qr-boite">
                  ${qrSimuleSVG(`${c.reference}-${tel}-${c.total_livre}`)}
                  <img class="wave-qr-centre" src="${logoOperateur('wave')}" alt="">
                </div>
                <strong>Scannez avec l’application Wave</strong>
                <p class="petit texte-doux" style="margin:0">Ou confirmez directement ci-contre avec votre code secret Wave à 4 chiffres.</p>
              </div>
              <dl class="details portail-op__details">
                <dt>Commande</dt><dd>${esc(c.reference)}</dd>
                <dt>Produit</dt><dd>${esc(produitNom)} (${formatQuantite(c.quantite, c.unite)})</dd>
                <dt>Frais Wave</dt><dd><strong class="texte-vert">0 FCFA</strong></dd>
              </dl>
            </div>
            <form class="formulaire portail-op__form" id="form-sandbox" novalidate>
              <h2>Confirmer avec votre code PIN Wave</h2>
              <p class="petit texte-doux" style="margin:-8px 0 0">Entrez votre code secret à 4 chiffres pour autoriser le paiement de <strong>${formatFCFA(c.total_livre)}</strong>.</p>
              <div class="champ">
                <label for="secret-sandbox">Code secret Wave (4 chiffres)</label>
                <div class="cases-secret" id="cases-secret" aria-hidden="true">
                  ${Array.from({ length: 4 }, () => '<span></span>').join('')}
                </div>
                <input id="secret-sandbox" class="saisie-pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••" required>
                <div class="portail-op__aide">
                  <span class="petit texte-doux">Code démo : <strong>1234</strong></span>
                  <button class="btn btn--texte btn--petit" type="button" id="remplir-demo" style="min-height:32px;padding:0 8px">Remplir 1234</button>
                </div>
              </div>
              <div class="actions actions--colonne">
                <button class="btn btn-payer-op btn-payer-op--wave" type="submit">${icone('cadenas')}Confirmer ${formatFCFA(c.total_livre)}</button>
                <button class="btn btn--secondaire btn--petit" type="button" id="simuler-echec">Simuler un refus (solde insuffisant)</button>
                <button class="btn btn--texte btn--petit" type="button" id="annuler-op">Annuler</button>
              </div>
            </form>` : `
            <div class="portail-op__col-visuel">
              <div class="om-carte-ussd">
                <div class="om-ussd__haut">
                  <span class="om-ussd__puce">SMS · Orange Money</span>
                  <small>À l’instant</small>
                </div>
                <p>Pour autoriser votre paiement de <strong>${formatFCFA(c.total_livre)}</strong> chez <strong>AgriConnect</strong>, composez <code>#144#391#</code> ou saisissez ce code temporaire :</p>
                <div class="om-ussd__code">
                  <strong>${otpDemo}</strong>
                  <button class="btn btn--secondaire btn--petit" type="button" id="remplir-demo" style="min-height:36px">Recopier le code</button>
                </div>
              </div>
              <dl class="details portail-op__details">
                <dt>Commande</dt><dd>${esc(c.reference)}</dd>
                <dt>Produit</dt><dd>${esc(produitNom)} (${formatQuantite(c.quantite, c.unite)})</dd>
                <dt>Compte Orange Money</dt><dd>${esc(telFormate)}</dd>
                <dt>Frais</dt><dd><strong class="texte-vert">0 FCFA</strong></dd>
              </dl>
            </div>
            <form class="formulaire portail-op__form" id="form-sandbox" novalidate>
              <h2>Valider avec votre code OTP</h2>
              <p class="petit texte-doux" style="margin:-8px 0 0">Saisissez les 6 chiffres du code temporaire Orange Money pour valider le paiement.</p>
              <div class="champ">
                <label for="secret-sandbox">Code OTP Orange Money (6 chiffres)</label>
                <div class="cases-secret cases-secret--6" id="cases-secret" aria-hidden="true">
                  ${Array.from({ length: 6 }, () => '<span></span>').join('')}
                </div>
                <input id="secret-sandbox" class="saisie-code" type="text" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="${otpDemo}" required>
              </div>
              <div class="actions actions--colonne">
                <button class="btn btn-payer-op btn-payer-op--om" type="submit">${icone('cadenas')}Valider et payer ${formatFCFA(c.total_livre)}</button>
                <button class="btn btn--secondaire btn--petit" type="button" id="simuler-echec">Simuler un refus (solde insuffisant)</button>
                <button class="btn btn--texte btn--petit" type="button" id="annuler-op">Annuler</button>
              </div>
            </form>`}
        </div>
      </section>`;

    const champ = document.getElementById('secret-sandbox');
    const cases = [...document.querySelectorAll('#cases-secret span')];
    const majCases = () => {
      const v = champ.value.replace(/\D/g, '').slice(0, nbChiffres);
      if (champ.value !== v) champ.value = v;
      cases.forEach((sp, i) => {
        const rempli = i < v.length;
        sp.classList.toggle('remplie', rempli);
        sp.classList.toggle('courante', i === v.length);
        sp.textContent = rempli ? (estWave ? '●' : v[i]) : '';
      });
    };
    champ.addEventListener('input', majCases);
    document.getElementById('cases-secret').addEventListener('click', () => champ.focus());
    majCases();
    champ.focus();

    document.getElementById('remplir-demo').addEventListener('click', () => {
      champ.value = estWave ? '1234' : otpDemo;
      majCases();
      champ.focus();
    });

    document.getElementById('retour-choix').addEventListener('click', () => afficherFormulaire());
    document.getElementById('annuler-op').addEventListener('click', () => afficherFormulaire());

    document.getElementById('simuler-echec').addEventListener('click', async () => {
      await executerPaiement(moyen, tel, true);
    });

    document.getElementById('form-sandbox').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const val = champ.value.trim();
      if (estWave && !/^\d{4}$/.test(val)) {
        return afficherMessage('Saisissez un code PIN Wave de 4 chiffres (ex. 1234).', 'erreur');
      }
      if (!estWave && val !== otpDemo) {
        return afficherMessage(`Code OTP incorrect. Saisissez le code affiché : ${otpDemo}.`, 'erreur');
      }
      await executerPaiement(moyen, tel, false);
    });
  }

  async function executerPaiement(moyen, tel, simulerRefus) {
    const estWave = moyen === 'wave';
    const nomOp = MOYENS_PAIEMENT[moyen];
    const attente = document.createElement('div');
    attente.className = `ecran-attente ${estWave ? 'ecran-attente--wave' : 'ecran-attente--om'}`;
    attente.setAttribute('role', 'status');
    attente.innerHTML = `
      <div class="ecran-attente__carte">
        <img class="icone-operateur" src="${logoOperateur(moyen)}" alt="${esc(nomOp)}" width="64" height="64">
        <div class="chargement"></div>
        <h2>Traitement ${esc(nomOp)} en cours…</h2>
        <p class="texte-doux">${formatFCFA(c.total_livre)} · ${esc(formatTelephone(`221${tel}`))}</p>
        <ol class="etapes-paiement">
          <li id="ep-1" class="active">1. Connexion sécurisée à ${esc(nomOp)}…</li>
          <li id="ep-2">2. Vérification du solde et autorisation…</li>
          <li id="ep-3">3. Validation AgriConnect et génération du code de retrait…</li>
        </ol>
      </div>`;
    document.body.appendChild(attente);

    await pause(650);
    attente.querySelector('#ep-1').className = 'faite';
    attente.querySelector('#ep-2').className = 'active';
    await pause(700);

    if (simulerRefus) {
      attente.remove();
      afficherMessage(`Paiement ${nomOp} refusé : solde insuffisant.`, 'erreur', 6000);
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

    const { data: mvt } = await supabase.from('mouvements')
      .select('reference, created_at')
      .eq('commande_id', c.id)
      .eq('type', 'paiement_client')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const refTxn = mvt?.reference || `${estWave ? 'WAV' : 'OM'}-${Date.now().toString().slice(-8)}`;
    const dateStr = formatDateHeure(mvt?.created_at || new Date().toISOString());

    window.scrollTo({ top: 0, behavior: 'smooth' });

    zone.innerHTML = `
      ${barreEtapesCheckout(3)}
      <div class="succes-paiement carte">
        <div class="succes-paiement__icone">${icone('coche')}</div>
        <h1>Paiement confirmé !</h1>
        <p>Commande <strong>${esc(r.reference)}</strong> payée par <strong>${esc(nomOp)}</strong>.<br>Le bon d’achat vient d’être envoyé au producteur.</p>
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
        <div class="actions" style="justify-content:center;margin-top:4px">
          <button class="btn btn--secondaire btn--petit" type="button" id="copier-code">Copier le code</button>
          <button class="btn btn--petit" type="button" id="envoyer-code-livreur">${icone('camion')}Envoyer le code au livreur</button>
        </div>
        <p class="petit texte-doux">Conservez ce code ou envoyez-le au livreur quand vous êtes prêt à réceptionner. Il reste visible dans « Mes commandes ».</p>
        <div class="actions actions--colonne" style="width:100%">
          <button class="btn btn--accent btn--bloc" type="button" id="voir-recu">${icone('commandes')}Voir le reçu de paiement</button>
          <a class="btn btn--bloc" href="${RACINE}commandes.html?commande=${encodeURIComponent(c.id)}">Suivre ma commande</a>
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

    const btnEnvoyer = document.getElementById('envoyer-code-livreur');
    btnEnvoyer.addEventListener('click', async () => {
      if (!await confirmer('Votre code à 6 chiffres sera visible par votre livreur dans sa mission pour qu’il puisse le copier et valider la livraison.',
        { titre: 'Envoyer le code au livreur ?', oui: 'Envoyer le code', non: 'Plus tard' })) return;
      await pendant(btnEnvoyer, async () => {
        const { error: errEnvoi } = await supabase.rpc('envoyer_code_livreur', { p_commande_id: c.id });
        if (errEnvoi) {
          if (errEnvoi.code === 'PGRST202' || errEnvoi.code === '42883') {
            return afficherMessage('Exécutez le script SQL 13_envoi_code_livreur.sql dans Supabase pour activer l’envoi direct au livreur.', 'erreur', 7000);
          }
          return afficherErreur(errEnvoi);
        }
        btnEnvoyer.outerHTML = `<span class="badge badge--succes">${icone('coche')}Code envoyé au livreur</span>`;
        afficherMessage('Code transmis au livreur : il peut maintenant le copier et le saisir à la livraison.', 'succes', 6000);
      }, 'Envoi…');
    });

    document.getElementById('voir-recu').addEventListener('click', () => {
      ouvrirRecuModal({
        reference: r.reference,
        refTxn,
        dateStr,
        moyen,
        tel: `221${tel}`,
        acheteur: `${profil.prenom || ''} ${profil.nom || ''}`.trim(),
        produit: produitNom,
        quantite: c.quantite,
        unite: c.unite,
        poidsKg: c.poids_kg,
        prixProduits: c.prix_produits,
        prixTransport: c.prix_transport,
        total: c.total_livre,
        code: r.code,
        lieu: lieuTexte,
        creneau: c.creneau,
        statutLibelle: 'Payée'
      });
    });
  }

  afficherFormulaire();
}
