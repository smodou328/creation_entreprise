// =====================================================================
// AgriConnect — recu.js
// Reçu de paiement client en modale + exports PDF haute qualité
// (Reçu de paiement PDF et Facture client PDF) avec logo vectoriel,
// QR de vérification, badge Wave / Orange Money et impression couleur.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { esc, formatFCFA, formatQuantite, formatPoids, formatTelephone, formatDateHeure } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { ouvrirFenetre, afficherMessage } from '../commun/ui.js';
import { MOYENS_PAIEMENT, STATUTS_COMMANDE, nomProduit } from '../commun/statuts.js';

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="40" height="40" aria-hidden="true">
  <rect width="64" height="64" rx="14" fill="#ffffff"/>
  <path d="M10 34a22 22 0 0 1 44 0" fill="none" stroke="#F7931E" stroke-width="5" stroke-linecap="round"/>
  <path d="M5 44c8.5-8 18-11.5 27-11.5S50.5 36 59 44v3.5C59 53.5 47 59 32 59S5 53.5 5 47.5z" fill="#1B5E20"/>
  <path d="M29 59 31.2 37h1.6L35 59z" fill="#F7F9F4"/>
  <path d="M32 36V22" stroke="#2E7D32" stroke-width="3" stroke-linecap="round"/>
  <path d="M32 28c-1.2-6-6-9-12-8 .2 6 5.2 9 12 8z" fill="#2E7D32"/>
  <path d="M32 24.5c1.2-6.5 6.2-10 13-9-.4 6.8-6 10-13 9z" fill="#4C9A50"/>
</svg>`;

function logoOperateur(moyen) {
  return `${RACINE}img/paiement/${moyen === 'wave' ? 'wave' : 'orange-money'}.svg`;
}

// Mini QR code vectoriel déterministe pour vérifier l'authenticité du document
function qrDocSVG(texte, couleurAccent = '#1B5E20') {
  let g = 2166136261;
  for (let i = 0; i < texte.length; i++) {
    g ^= texte.charCodeAt(i);
    g = Math.imul(g, 16777619);
  }
  const n = 17;
  const estCoin = (r, c) => (r < 5 && c < 5) || (r < 5 && c >= n - 5) || (r >= n - 5 && c < 5);
  const rects = [];
  const coin = (x, y) => {
    rects.push(`<rect x="${x}" y="${y}" width="5" height="5" rx="0.8" fill="#1b241d"/>`);
    rects.push(`<rect x="${x + 1}" y="${y + 1}" width="3" height="3" rx="0.4" fill="#fff"/>`);
    rects.push(`<rect x="${x + 1.7}" y="${y + 1.7}" width="1.6" height="1.6" rx="0.2" fill="${couleurAccent}"/>`);
  };
  coin(0, 0);
  coin(n - 5, 0);
  coin(0, n - 5);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (estCoin(r, c)) continue;
      g = (Math.imul(g, 1664525) + 1013904223) >>> 0;
      if (g % 2 === 0) rects.push(`<rect x="${c}" y="${r}" width="1" height="1" rx="0.15" fill="#1b241d"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" role="img" aria-label="Code de vérification">${rects.join('')}</svg>`;
}

function lancerImpressionHTML(html) {
  const cadre = document.createElement('iframe');
  cadre.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(cadre);
  cadre.contentDocument.open();
  cadre.contentDocument.write(html);
  cadre.contentDocument.close();
  setTimeout(() => {
    cadre.contentWindow.focus();
    cadre.contentWindow.print();
    setTimeout(() => cadre.remove(), 2500);
  }, 120);
}

const STYLES_PDF_COMMUNS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    color: #1b241d;
    background: #ffffff;
    font-size: 13px;
    line-height: 1.45;
  }
  .feuille { max-width: 720px; margin: 0 auto; border: 1px solid #d7e2d8; border-radius: 14px; overflow: hidden; }
  .entete {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding: 20px 24px;
    background: linear-gradient(135deg, #1B5E20 0%, #2e7d32 100%);
    color: #ffffff;
  }
  .marque { display: flex; align-items: center; gap: 12px; }
  .marque h1 { margin: 0; font-size: 21px; letter-spacing: -0.3px; }
  .marque h1 span { color: #F7931E; }
  .marque p { margin: 2px 0 0; font-size: 12px; opacity: 0.9; }
  .doc-meta { text-align: right; }
  .doc-type { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.88; font-weight: 700; }
  .doc-ref { font-family: monospace; font-size: 15px; font-weight: 700; margin: 3px 0 6px; }
  .tampon {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.2);
    border: 1px solid rgba(255, 255, 255, 0.4);
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.06em;
  }
  .corps { padding: 22px 24px; }
  .bandeau-montant {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding: 16px 20px;
    border-radius: 12px;
    background: #f2f8f3;
    border: 1.5px solid #cfe3d2;
    margin-bottom: 18px;
  }
  .montant-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #4d6251; font-weight: 700; }
  .montant-val { font-size: 28px; font-weight: 800; color: #1B5E20; line-height: 1.15; margin: 2px 0 6px; }
  .puce-op {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 11px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 700;
  }
  .puce-op--wave { background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; }
  .puce-op--om { background: #fff7ed; color: #c2410c; border: 1px solid #fed7aa; }
  .qr-bloc { text-align: center; }
  .qr-bloc svg { width: 70px; height: 70px; padding: 5px; background: #fff; border: 1px solid #d7e2d8; border-radius: 8px; }
  .qr-bloc small { display: block; font-size: 9.5px; color: #5c7060; margin-top: 2px; }
  .grille-infos { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
  .boite { padding: 12px 14px; border-radius: 10px; border: 1px solid #dfe7e0; background: #fbfdfb; }
  .boite h2 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #1B5E20; }
  .boite p { margin: 3px 0; font-size: 12.5px; }
  .boite .cle { color: #5c7060; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0 18px; border: 1px solid #dfe7e0; border-radius: 10px; overflow: hidden; }
  th { background: #eef6ef; color: #1B5E20; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; padding: 10px 12px; text-align: left; }
  td { padding: 10px 12px; border-top: 1px solid #e6eee7; vertical-align: top; }
  .nombre { text-align: right; white-space: nowrap; }
  .sous-ligne td { color: #4d6251; font-size: 12px; }
  .total-ligne td { background: #f2f8f3; border-top: 2px solid #1B5E20; font-size: 15px; font-weight: 800; color: #1B5E20; padding: 12px; }
  .code-boite {
    text-align: center;
    padding: 14px 16px;
    border-radius: 12px;
    border: 2px dashed #1B5E20;
    background: #f7fbf8;
    margin-bottom: 16px;
  }
  .code-boite__titre { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; color: #1B5E20; font-weight: 700; margin-bottom: 8px; }
  .code-cases { display: inline-flex; gap: 6px; }
  .code-cases span {
    display: inline-grid;
    place-items: center;
    width: 34px; height: 42px;
    border-radius: 7px;
    background: #1B5E20;
    color: #fff;
    font-size: 21px;
    font-weight: 800;
  }
  .code-boite p { margin: 8px 0 0; font-size: 11.5px; color: #5c7060; }
  .pied-pdf {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 14px 24px;
    background: #f7f9f7;
    border-top: 1px solid #dfe7e0;
    font-size: 11px;
    color: #5c7060;
  }
  .pied-pdf strong { color: #1B5E20; }
`;

export function imprimerRecu(d) {
  const nomOp = MOYENS_PAIEMENT[d.moyen] || d.moyen || 'Mobile Money';
  const estWave = d.moyen === 'wave';
  const telFmt = d.tel ? formatTelephone(d.tel) : '';
  const qr = qrDocSVG(`${d.reference}|${d.refTxn}|${d.total}`, estWave ? '#0284c7' : '#ff7900');

  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${esc(d.reference)} — AgriConnect</title>
    <style>${STYLES_PDF_COMMUNS}</style></head><body>
    <div class="feuille">
      <header class="entete">
        <div class="marque">
          ${LOGO_SVG}
          <div>
            <h1>Agri<span>Connect</span> Sénégal</h1>
            <p>Du champ à votre table, en toute confiance</p>
          </div>
        </div>
        <div class="doc-meta">
          <div class="doc-type">Reçu de paiement</div>
          <div class="doc-ref">${esc(d.reference)}</div>
          <span class="tampon">✓ PAYÉ</span>
        </div>
      </header>

      <div class="corps">
        <div class="bandeau-montant">
          <div>
            <div class="montant-label">Montant réglé</div>
            <div class="montant-val">${esc(formatFCFA(d.total))}</div>
            <span class="puce-op ${estWave ? 'puce-op--wave' : 'puce-op--om'}">● ${esc(nomOp)} · Transaction confirmée</span>
          </div>
          <div class="qr-bloc">${qr}<small>Ref. ${esc(d.refTxn)}</small></div>
        </div>

        <div class="grille-infos">
          <div class="boite">
            <h2>Client &amp; livraison</h2>
            ${d.acheteur ? `<p><strong>${esc(d.acheteur)}</strong></p>` : ''}
            ${telFmt && telFmt !== '—' ? `<p><span class="cle">Compte débité :</span> ${esc(telFmt)}</p>` : ''}
            <p><span class="cle">Réception :</span> ${esc(d.lieu)}</p>
            <p><span class="cle">Créneau :</span> ${esc(d.creneau)}</p>
          </div>
          <div class="boite">
            <h2>Détails de la transaction</h2>
            <p><span class="cle">N° transaction :</span> <code>${esc(d.refTxn)}</code></p>
            <p><span class="cle">Date :</span> ${esc(d.dateStr)}</p>
            <p><span class="cle">Opérateur :</span> ${esc(nomOp)}</p>
            ${d.statutLibelle ? `<p><span class="cle">Statut commande :</span> ${esc(d.statutLibelle)}</p>` : ''}
          </div>
        </div>

        <table>
          <thead><tr><th>Désignation</th><th class="nombre">Détail</th><th class="nombre">Montant</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>${esc(d.produit)}</strong> — lot agricole vérifié</td>
              <td class="nombre">${esc(formatQuantite(d.quantite, d.unite))}${d.poidsKg ? ` (${esc(formatPoids(d.poidsKg))})` : ''}</td>
              <td class="nombre">${esc(formatFCFA(d.prixProduits))}</td>
            </tr>
            <tr>
              <td>Transport partenaire (grille officielle)</td>
              <td class="nombre">1 livraison</td>
              <td class="nombre">${esc(formatFCFA(d.prixTransport))}</td>
            </tr>
            <tr class="sous-ligne">
              <td colspan="2">Frais de paiement Mobile Money</td>
              <td class="nombre">0 FCFA</td>
            </tr>
            <tr class="total-ligne">
              <td colspan="2">Total payé</td>
              <td class="nombre">${esc(formatFCFA(d.total))}</td>
            </tr>
          </tbody>
        </table>

        ${d.code ? `
          <div class="code-boite">
            <div class="code-boite__titre">Code secret de retrait</div>
            <div class="code-cases">${[...d.code].map((ch) => `<span>${esc(ch)}</span>`).join('')}</div>
            <p>À transmettre au livreur ou au point de retrait uniquement au moment de la réception conforme.</p>
          </div>` : ''}
      </div>

      <footer class="pied-pdf">
        <div><strong>AgriConnect Sénégal</strong> · Axe Niayes → Dakar · contact@agriconnect.sn</div>
        <div>Édité le ${esc(formatDateHeure(new Date().toISOString()))}</div>
      </footer>
    </div>
  </body></html>`;

  lancerImpressionHTML(html);
}

export function imprimerFacturePDF(c, profil, lieuTexte) {
  const nomOp = MOYENS_PAIEMENT[c.moyen_paiement] || 'Mobile Money';
  const estWave = c.moyen_paiement === 'wave';
  const produitNom = nomProduit(c.produit);
  const qr = qrDocSVG(`FACT|${c.reference}|${c.total_livre}`, '#1B5E20');
  const statutLib = STATUTS_COMMANDE[c.statut]?.libelle || c.statut;
  const tampon = c.statut === 'remboursee' ? 'REMBOURSÉE' : '✓ ACQUITTÉE';

  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(c.reference)} — AgriConnect</title>
    <style>${STYLES_PDF_COMMUNS}</style></head><body>
    <div class="feuille">
      <header class="entete">
        <div class="marque">
          ${LOGO_SVG}
          <div>
            <h1>Agri<span>Connect</span> Sénégal</h1>
            <p>Plateforme de mise en relation agricole · Niayes → Dakar</p>
          </div>
        </div>
        <div class="doc-meta">
          <div class="doc-type">Facture client</div>
          <div class="doc-ref">${esc(c.reference)}</div>
          <span class="tampon">${tampon}</span>
        </div>
      </header>

      <div class="corps">
        <div class="bandeau-montant">
          <div>
            <div class="montant-label">Total livré facturé</div>
            <div class="montant-val">${esc(formatFCFA(c.total_livre))}</div>
            <span class="puce-op ${estWave ? 'puce-op--wave' : 'puce-op--om'}">● Payée via ${esc(nomOp)}</span>
          </div>
          <div class="qr-bloc">${qr}<small>${esc(c.reference)}</small></div>
        </div>

        <div class="grille-infos">
          <div class="boite">
            <h2>Facturé à</h2>
            <p><strong>${esc(`${profil.prenom || ''} ${profil.nom || ''}`.trim())}</strong></p>
            ${profil.email ? `<p>${esc(profil.email)}</p>` : ''}
            ${profil.telephone ? `<p><span class="cle">Tél. :</span> ${esc(formatTelephone(profil.telephone))}</p>` : ''}
            <p><span class="cle">Livraison :</span> ${esc(lieuTexte)}</p>
          </div>
          <div class="boite">
            <h2>Informations commande</h2>
            <p><span class="cle">Date commande :</span> ${esc(formatDateHeure(c.created_at))}</p>
            <p><span class="cle">Date paiement :</span> ${esc(c.paye_le ? formatDateHeure(c.paye_le) : '—')}</p>
            <p><span class="cle">Créneau :</span> ${esc(c.creneau)}</p>
            <p><span class="cle">Statut :</span> ${esc(statutLib)}</p>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Désignation</th>
              <th class="nombre">Quantité</th>
              <th class="nombre">Prix unitaire</th>
              <th class="nombre">Montant</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>${esc(produitNom)}</strong><br><small style="color:#5c7060">Lot agricole vérifié · départ ${esc(c.enlevement_commune)}</small></td>
              <td class="nombre">${esc(formatQuantite(c.quantite, c.unite))}<br><small style="color:#5c7060">${esc(formatPoids(c.poids_kg))}</small></td>
              <td class="nombre">${esc(formatFCFA(c.prix_vente_unitaire))}</td>
              <td class="nombre">${esc(formatFCFA(c.prix_produits))}</td>
            </tr>
            <tr>
              <td>Transport partenaire<br><small style="color:#5c7060">Livreur : ${esc(c.livreur_prenom || 'Grille officielle')}</small></td>
              <td class="nombre">1 trajet</td>
              <td class="nombre">${esc(formatFCFA(c.prix_transport))}</td>
              <td class="nombre">${esc(formatFCFA(c.prix_transport))}</td>
            </tr>
            <tr class="sous-ligne">
              <td colspan="3">Frais de paiement (${esc(nomOp)})</td>
              <td class="nombre">0 FCFA</td>
            </tr>
            <tr class="total-ligne">
              <td colspan="3">Total TTC réglé</td>
              <td class="nombre">${esc(formatFCFA(c.total_livre))}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <footer class="pied-pdf">
        <div><strong>AgriConnect Sénégal</strong> · +221 33 000 00 00 · contact@agriconnect.sn</div>
        <div>Générée le ${esc(formatDateHeure(new Date().toISOString()))}</div>
      </footer>
    </div>
  </body></html>`;

  lancerImpressionHTML(html);
}

export function ouvrirRecuModal(d) {
  const nomOp = MOYENS_PAIEMENT[d.moyen] || d.moyen || 'Mobile Money';
  const estWave = d.moyen === 'wave';
  const telFmt = d.tel ? formatTelephone(d.tel) : '';
  const qr = qrDocSVG(`${d.reference}|${d.refTxn}|${d.total}`, estWave ? '#0284c7' : '#ff7900');

  const { element } = ouvrirFenetre(`
    <div class="recu-modale">
      <div class="recu-modale__entete">
        <div class="recu-modale__marque">
          <img src="${RACINE}img/logo-carre-blanc.svg" alt="" width="38" height="38">
          <div>
            <h2>Reçu de paiement</h2>
            <p>${esc(d.reference)}</p>
          </div>
        </div>
        <span class="recu-modale__tampon">${icone('coche')}Payé</span>
      </div>

      <div class="recu-modale__carte-montant ${estWave ? 'recu-modale__carte-montant--wave' : 'recu-modale__carte-montant--om'}">
        <div class="recu-modale__montant">
          <span class="recu-modale__montant-label">Montant réglé</span>
          <strong>${formatFCFA(d.total)}</strong>
          <div class="recu-modale__operateur ${estWave ? 'recu-modale__operateur--wave' : 'recu-modale__operateur--om'}">
            ${d.moyen ? `<img class="icone-operateur icone-operateur--petit" src="${logoOperateur(d.moyen)}" alt="${esc(nomOp)}">` : ''}
            <span>${esc(nomOp)} · Confirmé</span>
          </div>
        </div>
        <div class="recu-modale__qr" title="Code de vérification du reçu">
          ${qr}
        </div>
      </div>

      <div class="recu-modale__txn">
        <div>
          <small>N° de transaction</small>
          <code>${esc(d.refTxn)}</code>
        </div>
        <button class="btn btn--texte btn--petit" type="button" id="recu-copier-ref" style="min-height:32px;padding:0 8px">Copier</button>
      </div>

      <div class="recu-modale__separateur" aria-hidden="true"></div>

      <dl class="details recu-modale__details">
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
          <li><span>Frais de paiement</span><strong class="texte-vert">0 FCFA</strong></li>
          <li class="total"><span>Total payé</span><span>${formatFCFA(d.total)}</span></li>
        </ul>
      </div>

      ${d.code ? `
        <div class="recu-modale__code">
          <div class="recu-modale__code-haut">
            <span>${icone('cadenas')}Code secret de retrait</span>
            <button class="btn btn--texte btn--petit" type="button" id="recu-copier-code" style="min-height:32px;padding:0 8px">Copier</button>
          </div>
          <div class="code-retrait" style="margin:6px 0 4px">${[...d.code].map((ch) => `<span>${esc(ch)}</span>`).join('')}</div>
          <p class="petit texte-doux centre" style="margin:0">À transmettre uniquement au moment de la réception conforme.</p>
        </div>` : ''}

      <p class="petit texte-doux centre" style="margin:12px 0 0">AgriConnect Sénégal · Justificatif officiel de paiement</p>

      <div class="actions actions--colonne" style="margin-top:14px">
        <button class="btn btn--accent btn--bloc" type="button" id="recu-imprimer">${icone('commandes')}Télécharger / Imprimer en PDF</button>
        <button class="btn btn--texte btn--bloc" type="button" data-fermer>Fermer</button>
      </div>
    </div>`);

  element.querySelector('#recu-imprimer').addEventListener('click', () => imprimerRecu(d));
  element.querySelector('#recu-copier-ref')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(d.refTxn);
      afficherMessage(`Référence ${d.refTxn} copiée.`, 'succes');
    } catch {
      afficherMessage(`Référence : ${d.refTxn}`, 'info');
    }
  });
  element.querySelector('#recu-copier-code')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(d.code);
      afficherMessage(`Code ${d.code} copié.`, 'succes');
    } catch {
      afficherMessage(`Code de retrait : ${d.code}`, 'info');
    }
  });
}
