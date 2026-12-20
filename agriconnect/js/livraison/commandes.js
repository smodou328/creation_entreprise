// =====================================================================
// AgriConnect — commandes.js                                    (Lot 5)
// « Mes commandes » du client : devis avec compte à rebours, paiement,
// suivi étape par étape, code de retrait, contestation, notes.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout, majCompteur } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatDate, formatDateHeure, formatPoids } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, ouvrirFenetre, activerOnglets, barreProgression, pendant } from '../commun/ui.js';
import { STATUTS_COMMANDE, MOYENS_PAIEMENT, TYPES_INCIDENT, badge, nomProduit, imageProduit } from '../commun/statuts.js';
import { ecouterTempsReel } from '../commun/temps-reel.js';
import { urlPhoto, urlsPhotosPrivees, champPhotos, envoyerPhotos } from '../relais/photos.js';
import { ouvrirNotation } from '../catalogue/notation.js';
import { demarrerCompteARebours, arreterTousLesComptes } from './compte-a-rebours.js';
import { ouvrirRecuModal } from './recu.js';

const profil = await exigerRole(['client']);
afficherLayout(profil);

const params = new URLSearchParams(location.search);
const idOuvert = params.get('commande');
if (params.get('nouvelle')) {
  afficherMessage('Commande passée : la quantité est réservée. Nous cherchons un livreur au tarif de la grille.', 'succes', 8000);
}

const liste = document.getElementById('liste-commandes');
const EN_COURS = ['en_attente_livreur', 'devis_envoye', 'payee', 'en_transport', 'livree', 'deposee_point_retrait'];
let onglet = 'en_cours';
let commandes = [];
let premierChargement = true;
const ouverts = new Set(idOuvert ? [idOuvert] : []);

function imprimerFacture(c) {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(c.reference)} — AgriConnect</title>
    <style>
      body { font-family: Arial, sans-serif; color: #1b241d; max-width: 640px; margin: 28px auto; font-size: 13px; }
      header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1B5E20; padding-bottom: 12px; margin-bottom: 16px; }
      h1 { color: #1B5E20; margin: 0 0 4px; font-size: 22px; }
      .badge { display: inline-block; padding: 3px 8px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: 11px; font-weight: 700; }
      .infos { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; }
      .boite { border: 1px solid #d7ded8; border-radius: 6px; padding: 10px 12px; }
      .boite h2 { margin: 0 0 6px; font-size: 12px; text-transform: uppercase; color: #1B5E20; }
      .boite p { margin: 2px 0; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; }
      th, td { border-bottom: 1px solid #d7ded8; padding: 8px 6px; text-align: left; }
      th { background: #eef5ef; font-weight: 700; }
      .nombre { text-align: right; white-space: nowrap; }
      .total td { border-top: 2px solid #1b241d; border-bottom: 0; font-size: 15px; font-weight: 700; padding-top: 10px; }
      footer { margin-top: 24px; font-size: 11px; color: #555; border-top: 1px dashed #d7ded8; padding-top: 10px; }
    </style></head><body>
    <header>
      <div><h1>AgriConnect Sénégal</h1><p style="margin:0;color:#555">Du champ à votre table, en toute confiance</p></div>
      <div style="text-align:right"><strong>FACTURE CLIENT</strong><br>${esc(c.reference)}</div>
    </header>
    <div class="infos">
      <div class="boite">
        <h2>Acheteur</h2>
        <p><strong>${esc(`${profil.prenom} ${profil.nom}`.trim())}</strong></p>
        <p>${esc(profil.email || '')}</p>
        <p>Réception : ${lieu(c)}</p>
        <p>Créneau : ${esc(c.creneau)}</p>
      </div>
      <div class="boite">
        <h2>Détails de paiement</h2>
        <p>Commande du : ${esc(formatDateHeure(c.created_at))}</p>
        <p>Payée le : ${esc(c.paye_le ? formatDateHeure(c.paye_le) : '—')}</p>
        <p>Opérateur : ${esc(MOYENS_PAIEMENT[c.moyen_paiement] || '—')}</p>
        <p>Statut : ${esc(STATUTS_COMMANDE[c.statut]?.libelle || c.statut)}</p>
      </div>
    </div>
    <table>
      <thead><tr><th>Désignation</th><th class="nombre">Quantité</th><th class="nombre">Prix unitaire</th><th class="nombre">Montant</th></tr></thead>
      <tbody>
        <tr><td>${esc(nomProduit(c.produit))} — lot vérifié (départ ${esc(c.enlevement_commune)})</td>
          <td class="nombre">${esc(formatQuantite(c.quantite, c.unite))} (${esc(formatPoids(c.poids_kg))})</td>
          <td class="nombre">${esc(formatFCFA(c.prix_vente_unitaire))}</td>
          <td class="nombre">${esc(formatFCFA(c.prix_produits))}</td></tr>
        <tr><td>Transport partenaire (${esc(c.livreur_prenom || 'grille officielle')})</td>
          <td class="nombre">1 trajet</td><td class="nombre">${esc(formatFCFA(c.prix_transport))}</td>
          <td class="nombre">${esc(formatFCFA(c.prix_transport))}</td></tr>
        <tr class="total"><td colspan="3">Total livré payé</td><td class="nombre">${esc(formatFCFA(c.total_livre))}</td></tr>
      </tbody>
    </table>
    <footer>Document généré le ${esc(formatDateHeure(new Date().toISOString()))} depuis AgriConnect Sénégal.</footer>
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

activerOnglets(document.getElementById('onglets'), (o) => { onglet = o; dessiner(); });

async function charger() {
  await supabase.rpc('liberer_expires'); // devis et réservations dépassés (CDC §7)
  const { data, error } = await supabase.from('v_commandes_client').select('*').order('created_at', { ascending: false });
  if (error) {
    afficherErreur(error);
    return etatVide(liste, 'Impossible de charger vos commandes.', '', 'alerte');
  }
  commandes = data;
  majCompteur('commandes', data.filter((c) => c.statut === 'devis_envoye' || (c.statut === 'livree' && !c.notee)).length);
  if (idOuvert) {
    const c = data.find((x) => x.id === idOuvert);
    if (c && !EN_COURS.includes(c.statut)) {
      onglet = 'terminees';
      document.querySelectorAll('#onglets [data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === 'terminees')));
    }
  }
  dessiner();
}

function enTete(c) {
  const src = (!c.photo || c.photo.startsWith('/img/produits/')) ? imageProduit(c.produit) : urlPhoto(c.photo);
  const secours = imageProduit(c.produit);
  return `<summary>
      <img src="${esc(src)}" onerror="this.onerror=null;this.src='${esc(secours)}'" alt="">
      <span class="commande__titre"><strong>${esc(nomProduit(c.produit))} · ${formatQuantite(c.quantite, c.unite)}</strong>
        <span>${esc(c.reference)} · ${formatDate(c.created_at)}${c.total_livre ? ` · ${formatFCFA(c.total_livre)}` : ''}</span></span>
      ${badge(STATUTS_COMMANDE, c.statut)}
    </summary>`;
}

function lieuTexte(c) {
  return c.mode_reception === 'domicile'
    ? `À domicile — ${c.zone} : ${c.adresse}`
    : `${c.retrait_nom || 'Point de retrait'}${c.retrait_commune ? `, ${c.retrait_commune}` : ''}`;
}

function lieu(c) {
  return esc(lieuTexte(c));
}

function blocDevis(c) {
  return `<div class="devis">
      <h3>Votre devis <span data-rebours="${esc(c.devis_expire_le)}"></span></h3>
      <ul class="recap">
        <li><span>Produits (${formatQuantite(c.quantite, c.unite)} × ${formatFCFA(c.prix_vente_unitaire)})</span><strong>${formatFCFA(c.prix_produits)}</strong></li>
        <li><span>Transport (grille, livreur ${esc(c.livreur_prenom || '')})</span><strong>${formatFCFA(c.prix_transport)}</strong></li>
        <li class="total"><span>Prix livré</span><span>${formatFCFA(c.total_livre)}</span></li>
      </ul>
      <p class="petit" style="margin-top:8px">${icone('lieu', 'sr-only')}Réception : ${lieu(c)} · ${esc(c.creneau)}</p>
      <div class="actions">
        <a class="btn btn--accent" href="${RACINE}paiement.html?commande=${encodeURIComponent(c.id)}">Payer ${formatFCFA(c.total_livre)}</a>
        <button class="btn btn--texte" type="button" data-action="annuler" data-id="${c.id}">Annuler</button>
      </div>
    </div>`;
}

function corps(c) {
  const morceaux = [];
  const prog = barreProgression(c.statut);
  if (prog) morceaux.push(prog);
  if (c.statut === 'en_attente_livreur') {
    morceaux.push(`<div class="encadre"><p>${icone('camion', 'sr-only')}<strong>Recherche d’un livreur partenaire</strong> sur la route, au tarif de la grille.</p>
      <p class="petit texte-doux">Quantité réservée jusqu’au ${formatDateHeure(c.reservation_expire_le)}. Vous recevrez le devis dès qu’un livreur accepte.</p>
      <button class="btn btn--texte btn--petit" type="button" data-action="annuler" data-id="${c.id}">Annuler la commande</button></div>`);
  }
  if (c.statut === 'devis_envoye') morceaux.push(blocDevis(c));

  if (c.attente_remplacement) {
    morceaux.push('<div class="encadre encadre--accent"><p><strong>Producteur initial indisponible :</strong> AgriConnect vous attribue un producteur de réserve. Le prix payé reste inchangé.</p></div>');
  } else if (c.producteur_remplace && ['payee', 'en_transport'].includes(c.statut)) {
    morceaux.push(`<div class="encadre"><p><strong>Producteur remplacé</strong> par un lot de réserve (départ : ${esc(c.enlevement_commune)}), au même prix pour vous.</p></div>`);
  }

  if (c.statut === 'deposee_point_retrait') {
    morceaux.push(`<div class="encadre encadre--accent">
        <p><strong>Client absent lors de la livraison :</strong> votre marchandise est déposée au point de retrait <strong>${esc(c.retrait_nom || 'Point de retrait')}</strong>${c.retrait_commune ? ` (${esc(c.retrait_commune)})` : ''}${c.retrait_horaires ? ` · ${esc(c.retrait_horaires)}` : ''}.</p>
        <p class="petit">Présentez votre code de retrait ci-dessous pour la récupérer.</p>
        <div class="actions"><button class="btn" type="button" data-action="confirmer-retrait" data-id="${c.id}">J’ai récupéré ma commande</button></div>
      </div>`);
  }

  if (['payee', 'en_transport', 'livree', 'deposee_point_retrait'].includes(c.statut)) {
    const peutEnvoyer = ['payee', 'en_transport', 'deposee_point_retrait'].includes(c.statut) && (c.code_essais || 0) < 5;
    morceaux.push(`<div class="carte">
        <h3>Code de retrait</h3>
        <div class="code-retrait" data-code="${c.id}" aria-live="polite"><span>·</span><span>·</span><span>·</span><span>·</span><span>·</span><span>·</span></div>
        ${c.code_essais >= 5
          ? '<p class="petit encadre encadre--erreur centre">Code bloqué après 5 essais incorrects : contactez AgriConnect pour le débloquer.</p>'
          : `<div class="actions" style="justify-content:center;margin-top:8px">
              <button class="btn btn--secondaire btn--petit" type="button" data-action="copier-code" data-id="${c.id}">Copier le code</button>
              ${peutEnvoyer ? (c.code_envoye_le
                ? `<span class="badge badge--succes" style="min-height:38px;padding:0 12px">${icone('coche')}Envoyé au livreur (${formatDateHeure(c.code_envoye_le)})</span>`
                : `<button class="btn btn--petit" type="button" data-action="envoyer-code" data-id="${c.id}">${icone('camion')}Envoyer le code au livreur</button>`) : ''}
            </div>
            <p class="petit texte-doux centre" style="margin:8px 0 0">Ne transmettez ce code au livreur que lorsque vous êtes prêt à confirmer la réception.</p>`}
      </div>`);
  }

  morceaux.push(`<dl class="details">
      <dt>Réception</dt><dd>${lieu(c)}</dd>
      <dt>Créneau</dt><dd>${esc(c.creneau)}</dd>
      <dt>Poids</dt><dd>${formatPoids(c.poids_kg)}</dd>
      <dt>Départ</dt><dd>${esc(c.enlevement_commune)}</dd>
      ${c.total_livre ? `<dt>Prix livré</dt><dd>${formatFCFA(c.total_livre)}</dd>` : ''}
      ${c.paye_le ? `<dt>Payée le</dt><dd>${formatDateHeure(c.paye_le)} (${esc(MOYENS_PAIEMENT[c.moyen_paiement] || '')})</dd>` : ''}
    </dl>`);

  if (c.photos_livraison?.length) morceaux.push(`<div><h3>Photos de livraison</h3><div class="photos-apercu" data-photos="${c.id}"></div></div>`);

  morceaux.push(`<div><h3>Suivi</h3><ol class="suivi" data-suivi="${c.id}"><li><strong>Chargement…</strong></li></ol></div>`);

  const actions = [];
  if (c.statut === 'livree' && !c.notee) actions.push(`<button class="btn" type="button" data-action="noter" data-id="${c.id}">${icone('etoile')}Noter le service</button>`);
  if (c.statut === 'payee') {
    actions.push(`<button class="btn btn--danger" type="button" data-action="annuler-payee" data-id="${c.id}">Annuler et me faire rembourser</button>`);
  }
  if (['payee', 'en_transport', 'livree', 'deposee_point_retrait'].includes(c.statut)) {
    actions.push(c.contestation_ouverte
      ? '<span class="badge badge--alerte">Contestation en cours de traitement</span>'
      : `<button class="btn btn--secondaire" type="button" data-action="contester" data-id="${c.id}">Contester avec photos</button>`);
  }
  if (c.paye_le) {
    actions.push(`<button class="btn btn--secondaire" type="button" data-action="recu" data-id="${c.id}">${icone('commandes')}Voir le reçu</button>`);
    actions.push(`<button class="btn btn--texte" type="button" data-action="facture" data-id="${c.id}">Facture (PDF)</button>`);
  }
  if (actions.length) morceaux.push(`<div class="actions">${actions.join('')}</div>`);
  return morceaux.join('');
}

function dessiner() {
  arreterTousLesComptes();
  const visibles = commandes.filter((c) => (onglet === 'en_cours') === EN_COURS.includes(c.statut));
  if (!visibles.length) {
    return etatVide(liste, onglet === 'en_cours' ? 'Aucune commande en cours.' : 'Aucune commande terminée.',
      onglet === 'en_cours' ? `<a class="btn" href="${RACINE}catalogue.html">Voir le catalogue</a>` : '', 'commandes');
  }
  liste.innerHTML = visibles.map((c) => {
    const ouvert = ouverts.has(c.id) || (premierChargement && (c.statut === 'devis_envoye' || (c.statut === 'livree' && !c.notee)));
    return `<details class="commande" data-id="${c.id}" ${ouvert ? 'open' : ''}>${enTete(c)}<div class="commande__corps">${corps(c)}</div></details>`;
  }).join('');
  liste.querySelectorAll('details[open]').forEach(detailler);
  liste.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => {
    if (d.open) { ouverts.add(d.dataset.id); detailler(d); }
    else ouverts.delete(d.dataset.id);
  }));
  if (premierChargement && idOuvert) {
    liste.querySelector(`details[data-id="${CSS.escape(idOuvert)}"]`)?.scrollIntoView({ block: 'start' });
  }
  premierChargement = false;
}

// Charge le suivi, le code et les photos d'une commande ouverte
async function detailler(details) {
  if (details.dataset.charge) return;
  details.dataset.charge = '1';
  const c = commandes.find((x) => x.id === details.dataset.id);

  details.querySelectorAll('[data-rebours]').forEach((el) => demarrerCompteARebours(el, el.dataset.rebours, { aLaFin: () => setTimeout(charger, 1500) }));

  const zoneSuivi = details.querySelector('[data-suivi]');
  const { data: suivis } = await supabase.from('suivis').select('statut, commentaire, created_at').eq('commande_id', c.id).order('created_at');
  zoneSuivi.innerHTML = (suivis || []).map((s) =>
    `<li><strong>${esc(s.commentaire || STATUTS_COMMANDE[s.statut]?.libelle || s.statut)}</strong><time datetime="${esc(s.created_at)}">${formatDateHeure(s.created_at)}</time></li>`).join('')
    || '<li><strong>Aucune étape pour le moment</strong></li>';

  const zoneCode = details.querySelector('[data-code]');
  if (zoneCode) {
    const { data: code } = await supabase.from('codes_retrait').select('code').eq('commande_id', c.id).maybeSingle();
    if (code) {
      zoneCode.dataset.valeur = code.code;
      zoneCode.innerHTML = [...code.code].map((d) => `<span>${d}</span>`).join('');
    }
    zoneCode.setAttribute('aria-label', code ? `Code de retrait ${code.code.split('').join(' ')}` : 'Code indisponible');
  }

  const zonePhotos = details.querySelector('[data-photos]');
  if (zonePhotos) {
    const urls = await urlsPhotosPrivees(c.photos_livraison, 'livraisons');
    zonePhotos.innerHTML = urls.map((u, i) => `<figure><img src="${esc(u)}" alt="Photo de livraison ${i + 1}"></figure>`).join('');
  }
}

// --------------------------------------------------------------- Actions
liste.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const c = commandes.find((x) => x.id === b.dataset.id);
  if (!c) return;

  if (b.dataset.action === 'annuler') {
    if (!await confirmer('La quantité réservée sera rendue au lot.', { titre: 'Annuler la commande ?', oui: 'Annuler la commande', non: 'Garder', danger: true })) return;
    const { error } = await supabase.rpc('annuler_commande', { p_commande_id: c.id });
    if (error) return afficherErreur(error);
    afficherMessage('Commande annulée.', 'succes');
    charger();
  }

  if (b.dataset.action === 'annuler-payee') {
    if (!await confirmer('La marchandise n’a pas encore été enlevée : la commande sera annulée et le montant payé remboursé.',
      { titre: 'Annuler et rembourser ?', oui: 'Annuler et rembourser', non: 'Garder', danger: true })) return;
    const { error } = await supabase.rpc('annuler_commande', { p_commande_id: c.id });
    if (error) return afficherErreur(error);
    afficherMessage('Commande annulée : remboursement effectué.', 'succes');
    charger();
  }

  if (b.dataset.action === 'confirmer-retrait') {
    if (!await confirmer(`Confirmez-vous avoir bien récupéré votre commande au point de retrait ${c.retrait_nom || ''} ?`,
      { titre: 'Confirmer la récupération', oui: 'Oui, j’ai récupéré' })) return;
    const { error } = await supabase.rpc('confirmer_reception_retrait', { p_commande_id: c.id });
    if (error) return afficherErreur(error);
    afficherMessage('Réception confirmée : la commande est clôturée.', 'succes');
    charger();
  }

  if (b.dataset.action === 'noter') ouvrirNotation(c, charger);
  if (b.dataset.action === 'facture') imprimerFacture(c);
  if (b.dataset.action === 'copier-code') {
    const zoneCode = liste.querySelector(`[data-code="${CSS.escape(c.id)}"]`);
    let codeVal = zoneCode?.dataset.valeur;
    if (!codeVal) {
      const { data: codeLigne } = await supabase.from('codes_retrait').select('code').eq('commande_id', c.id).maybeSingle();
      codeVal = codeLigne?.code;
    }
    if (!codeVal) return afficherMessage('Code indisponible.', 'erreur');
    try {
      await navigator.clipboard.writeText(codeVal);
      afficherMessage(`Code ${codeVal} copié.`, 'succes');
    } catch {
      afficherMessage(`Code de retrait : ${codeVal}`, 'info');
    }
  }
  if (b.dataset.action === 'envoyer-code') {
    if (!await confirmer(`Envoyer votre code de retrait au livreur ${c.livreur_prenom || ''} ? Il pourra le copier et le saisir pour confirmer la livraison.`,
      { titre: 'Envoyer le code au livreur ?', oui: 'Envoyer le code', non: 'Annuler' })) return;
    await pendant(b, async () => {
      const { error } = await supabase.rpc('envoyer_code_livreur', { p_commande_id: c.id });
      if (error) {
        if (error.code === 'PGRST202' || error.code === '42883') {
          return afficherMessage('Exécutez le script SQL 13_envoi_code_livreur.sql dans Supabase pour activer l’envoi direct au livreur.', 'erreur', 7000);
        }
        return afficherErreur(error);
      }
      afficherMessage('Code envoyé au livreur : il le reçoit directement dans sa mission.', 'succes', 6000);
      charger();
    }, 'Envoi…');
  }
  if (b.dataset.action === 'recu') {
    const [{ data: mvt }, { data: codeLigne }] = await Promise.all([
      supabase.from('mouvements')
        .select('reference, created_at')
        .eq('commande_id', c.id)
        .eq('type', 'paiement_client')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      ['payee', 'en_transport', 'livree', 'deposee_point_retrait'].includes(c.statut)
        ? supabase.from('codes_retrait').select('code').eq('commande_id', c.id).maybeSingle()
        : Promise.resolve({ data: null })
    ]);
    const prefixe = c.moyen_paiement === 'wave' ? 'WAV' : c.moyen_paiement === 'orange_money' ? 'OM' : 'REC';
    ouvrirRecuModal({
      reference: c.reference,
      refTxn: mvt?.reference || `${prefixe}-${c.reference.replace(/[^A-Z0-9]/gi, '').slice(-8)}`,
      dateStr: formatDateHeure(mvt?.created_at || c.paye_le),
      moyen: c.moyen_paiement,
      tel: profil.telephone,
      acheteur: `${profil.prenom || ''} ${profil.nom || ''}`.trim(),
      produit: nomProduit(c.produit),
      quantite: c.quantite,
      unite: c.unite,
      poidsKg: c.poids_kg,
      prixProduits: c.prix_produits,
      prixTransport: c.prix_transport,
      total: c.total_livre,
      code: codeLigne?.code || '',
      lieu: lieuTexte(c),
      creneau: c.creneau,
      statutLibelle: STATUTS_COMMANDE[c.statut]?.libelle || c.statut
    });
  }

  if (b.dataset.action === 'contester') {
    const { element, fermer } = ouvrirFenetre(`
      <h2>Contester la commande</h2>
      <p class="petit texte-doux">${esc(c.reference)}. AgriConnect examine votre contestation ; si la faute vient de nous ou d’un partenaire, vous êtes remboursé.</p>
      <form class="formulaire" id="form-contestation">
        <div class="champ"><label for="type">Problème</label>
          <select id="type">${['non_conforme', 'retard', 'perte', 'autre'].map((t) => `<option value="${t}">${TYPES_INCIDENT[t]}</option>`).join('')}</select></div>
        <div class="champ"><label for="partenaire-cible">Partenaire concerné</label>
          <select id="partenaire-cible">
            <option value="producteur" selected>Producteur (qualité du produit)</option>
            <option value="point_relais">Point relais (vérification / emballage)</option>
            <option value="livreur">Livreur (transport / délai / perte)</option>
            <option value="">À déterminer par AgriConnect</option>
          </select></div>
        <div class="champ"><label for="description">Description</label><textarea id="description" required placeholder="Ex. 2 sacs humides, poids inférieur…"></textarea></div>
        <div class="champ"><span class="libelle">Photos</span><div id="photos-contestation"></div></div>
        <div class="actions actions--colonne">
          <button class="btn" type="submit">Envoyer la contestation</button>
          <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
        </div>
      </form>`);
    const selType = element.querySelector('#type');
    const selCible = element.querySelector('#partenaire-cible');
    selType.addEventListener('change', () => {
      selCible.value = selType.value === 'non_conforme' ? 'producteur'
        : ['retard', 'perte'].includes(selType.value) ? 'livreur' : '';
    });
    const photos = champPhotos(element.querySelector('#photos-contestation'), { libelle: 'Ajouter une photo', max: 3, id: 'photos-c' });
    element.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const description = element.querySelector('#description').value.trim();
      if (!description) return afficherMessage('Décrivez le problème.', 'erreur');
      ev.submitter.disabled = true;
      ev.submitter.textContent = 'Envoi…';
      try {
        const chemins = await envoyerPhotos(photos.fichiers(), 'incidents', c.id);
        const { error } = await supabase.rpc('contester_commande', {
          p_commande_id: c.id,
          p_type: selType.value,
          p_description: description,
          p_photos: chemins,
          p_partenaire_type: selCible.value || null
        });
        if (error) throw error;
        fermer();
        afficherMessage('Contestation envoyée : AgriConnect vous répond rapidement.', 'succes');
        charger();
      } catch (err) {
        ev.submitter.disabled = false;
        ev.submitter.textContent = 'Envoyer la contestation';
        afficherErreur(err);
      }
    });
  }
});

charger();
ecouterTempsReel('client-commandes', ['commandes', 'suivis', 'bons_achat'], charger);
