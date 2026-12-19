// =====================================================================
// AgriConnect — recu.js
// Reçu de paiement client affiché en modale (après paiement et dans
// « Mes commandes »), avec copie du code et impression / export PDF.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { esc, formatFCFA, formatQuantite, formatPoids, formatTelephone } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { ouvrirFenetre, afficherMessage } from '../commun/ui.js';
import { MOYENS_PAIEMENT } from '../commun/statuts.js';

function logoOperateur(moyen) {
  return `${RACINE}img/paiement/${moyen === 'wave' ? 'wave' : 'orange-money'}.svg`;
}

export function imprimerRecu(d) {
  const nomOp = MOYENS_PAIEMENT[d.moyen] || d.moyen || 'Mobile Money';
  const telFmt = d.tel ? formatTelephone(d.tel) : '';
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${esc(d.reference)} — AgriConnect</title>
    <style>
      body { font-family: Arial, sans-serif; color: #1b241d; max-width: 480px; margin: 24px auto; font-size: 13px; }
      header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1B5E20; padding-bottom: 10px; margin-bottom: 12px; }
      h1 { color: #1B5E20; margin: 0 0 4px; font-size: 20px; }
      .badge { display: inline-block; padding: 3px 8px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: 11px; font-weight: 700; }
      .tampon { display: inline-block; padding: 3px 10px; border-radius: 99px; background: #e6f4ea; color: #1B5E20; font-size: 11px; font-weight: 700; }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; }
      td { padding: 6px 0; border-bottom: 1px dashed #d7ded8; }
      td:last-child { text-align: right; font-weight: 600; }
      .total td { border-top: 2px solid #1b241d; border-bottom: 0; font-size: 16px; font-weight: 700; padding-top: 10px; }
      .code { text-align: center; padding: 12px; border: 2px solid #1B5E20; border-radius: 8px; margin-top: 16px; }
      .code strong { display: block; font-size: 28px; letter-spacing: 8px; color: #1B5E20; margin-top: 4px; }
      footer { margin-top: 18px; font-size: 11px; color: #555; text-align: center; }
    </style></head><body>
    <header>
      <div><h1>AgriConnect Sénégal</h1><div class="badge">PAIEMENT SIMULÉ (DÉMONSTRATION)</div></div>
      <div class="tampon">PAYÉ</div>
    </header>
    <table>
      <tr><td>Commande</td><td>${esc(d.reference)}</td></tr>
      <tr><td>N° transaction</td><td>${esc(d.refTxn)}</td></tr>
      <tr><td>Date de paiement</td><td>${esc(d.dateStr)}</td></tr>
      ${d.acheteur ? `<tr><td>Acheteur</td><td>${esc(d.acheteur)}</td></tr>` : ''}
      <tr><td>Opérateur</td><td>${esc(nomOp)} (simulé)</td></tr>
      ${telFmt && telFmt !== '—' ? `<tr><td>Compte débité</td><td>${esc(telFmt)}</td></tr>` : ''}
      <tr><td>Produit</td><td>${esc(d.produit)} · ${esc(formatQuantite(d.quantite, d.unite))}${d.poidsKg ? ` (${esc(formatPoids(d.poidsKg))})` : ''}</td></tr>
      <tr><td>Marchandise</td><td>${esc(formatFCFA(d.prixProduits))}</td></tr>
      <tr><td>Transport</td><td>${esc(formatFCFA(d.prixTransport))}</td></tr>
      <tr class="total"><td>Total payé</td><td>${esc(formatFCFA(d.total))}</td></tr>
    </table>
    <p><strong>Réception :</strong> ${esc(d.lieu)}<br><strong>Créneau :</strong> ${esc(d.creneau)}</p>
    ${d.code ? `<div class="code">Code secret de retrait (à remettre à la livraison)<strong>${esc(d.code)}</strong></div>` : ''}
    <footer>Reçu généré par AgriConnect Sénégal · Prototype de démonstration sans débit réel.</footer>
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

export function ouvrirRecuModal(d) {
  const nomOp = MOYENS_PAIEMENT[d.moyen] || d.moyen || 'Mobile Money';
  const estWave = d.moyen === 'wave';
  const telFmt = d.tel ? formatTelephone(d.tel) : '';

  const { element } = ouvrirFenetre(`
    <div class="recu-modale">
      <div class="recu-modale__entete">
        <div class="recu-modale__marque">
          <img src="${RACINE}img/logo-carre-blanc.svg" alt="" width="34" height="34">
          <div>
            <h2>Reçu de paiement</h2>
            <p>${esc(d.reference)}</p>
          </div>
        </div>
        <span class="recu-modale__tampon">${icone('coche')}Payé</span>
      </div>

      <div class="recu-modale__montant">
        <span class="recu-modale__montant-label">Montant réglé</span>
        <strong>${formatFCFA(d.total)}</strong>
        <div class="recu-modale__operateur ${estWave ? 'recu-modale__operateur--wave' : 'recu-modale__operateur--om'}">
          ${d.moyen ? `<img class="icone-operateur icone-operateur--petit" src="${logoOperateur(d.moyen)}" alt="${esc(nomOp)}">` : ''}
          <span>${esc(nomOp)} · simulé</span>
        </div>
      </div>

      <div class="recu-modale__separateur" aria-hidden="true"></div>

      <dl class="details recu-modale__details">
        <dt>N° transaction</dt><dd><code>${esc(d.refTxn)}</code></dd>
        <dt>Date</dt><dd>${esc(d.dateStr)}</dd>
        ${d.acheteur ? `<dt>Acheteur</dt><dd>${esc(d.acheteur)}</dd>` : ''}
        ${telFmt && telFmt !== '—' ? `<dt>Compte débité</dt><dd>${esc(telFmt)}</dd>` : ''}
        ${d.statutLibelle ? `<dt>Statut</dt><dd>${esc(d.statutLibelle)}</dd>` : ''}
        <dt>Réception</dt><dd>${esc(d.lieu)}</dd>
        <dt>Créneau</dt><dd>${esc(d.creneau)}</dd>
      </dl>

      <div class="recu-modale__resume">
        <ul class="recap">
          <li><span>${esc(d.produit)} (${formatQuantite(d.quantite, d.unite)}${d.poidsKg ? ` · ${formatPoids(d.poidsKg)}` : ''})</span><strong>${formatFCFA(d.prixProduits)}</strong></li>
          <li><span>Transport partenaire</span><strong>${formatFCFA(d.prixTransport)}</strong></li>
          <li class="total"><span>Total payé</span><span>${formatFCFA(d.total)}</span></li>
        </ul>
      </div>

      ${d.code ? `
        <div class="recu-modale__code">
          <div class="recu-modale__code-haut">
            <span>Code secret de retrait</span>
            <button class="btn btn--texte btn--petit" type="button" id="recu-copier-code" style="min-height:32px;padding:0 8px">Copier</button>
          </div>
          <div class="code-retrait" style="margin:6px 0 4px">${[...d.code].map((ch) => `<span>${esc(ch)}</span>`).join('')}</div>
          <p class="petit texte-doux centre" style="margin:0">À communiquer uniquement à la réception de la marchandise.</p>
        </div>` : ''}

      <p class="petit texte-doux centre" style="margin:12px 0 0">Document justificatif (prototype de démonstration — paiement simulé sans débit réel).</p>

      <div class="actions actions--colonne" style="margin-top:16px">
        <button class="btn btn--accent btn--bloc" type="button" id="recu-imprimer">${icone('commandes')}Imprimer / Télécharger PDF</button>
        <button class="btn btn--texte btn--bloc" type="button" data-fermer>Fermer</button>
      </div>
    </div>`);

  element.querySelector('#recu-imprimer').addEventListener('click', () => imprimerRecu(d));
  element.querySelector('#recu-copier-code')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(d.code);
      afficherMessage(`Code ${d.code} copié.`, 'succes');
    } catch {
      afficherMessage(`Code de retrait : ${d.code}`, 'info');
    }
  });
}
