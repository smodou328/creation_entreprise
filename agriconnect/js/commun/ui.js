// =====================================================================
// AgriConnect — ui.js                                           (Lot 2)
// Messages, chargement, état vide, fenêtres de confirmation.
// Pas de alert() ni de confirm() du navigateur (CDC §11).
// =====================================================================

import { esc } from './format.js';
import { icone } from './icones.js';

function zoneMessages() {
  let zone = document.getElementById('messages');
  if (!zone) {
    zone = document.createElement('div');
    zone.id = 'messages';
    zone.className = 'messages';
    zone.setAttribute('role', 'status');
    zone.setAttribute('aria-live', 'polite');
    document.body.appendChild(zone);
  }
  return zone;
}

// type : 'succes' | 'erreur' | 'info'
export function afficherMessage(texte, type = 'info', duree = 5000) {
  const zone = zoneMessages();
  const el = document.createElement('div');
  el.className = `message message--${type}`;
  el.innerHTML = `${icone(type === 'erreur' ? 'alerte' : type === 'succes' ? 'coche' : 'info')}<span>${esc(texte)}</span>`;
  zone.appendChild(el);
  setTimeout(() => el.remove(), duree);
}

// Message d'erreur lisible à partir d'une erreur Supabase
export function messageErreur(erreur) {
  if (!erreur) return 'Une erreur est survenue.';
  const texte = erreur.message || String(erreur);
  if (/Failed to fetch|NetworkError|Load failed/i.test(texte)) {
    return 'Connexion impossible : vérifiez votre accès à internet.';
  }
  if (/JWT|token/i.test(texte)) return 'Votre session a expiré : reconnectez-vous.';
  if (/permission denied|row-level security/i.test(texte)) return 'Action non autorisée pour votre compte.';
  if (/Invalid login credentials/i.test(texte)) return 'E-mail ou mot de passe incorrect.';
  if (/User already registered/i.test(texte)) return 'Un compte existe déjà avec cet e-mail.';
  if (/Password should be at least/i.test(texte)) return 'Le mot de passe doit contenir au moins 6 caractères.';
  return texte;
}

export function afficherErreur(erreur) {
  console.error(erreur);
  afficherMessage(messageErreur(erreur), 'erreur', 7000);
}

export function afficherChargement(conteneur, texte = 'Chargement…') {
  conteneur.innerHTML = `<div class="chargement" role="status">${esc(texte)}</div>`;
}

export function etatVide(conteneur, texte, actionHtml = '', nomIcone = 'paquet') {
  conteneur.innerHTML = `<div class="vide">${icone(nomIcone)}<p>${esc(texte)}</p>${actionHtml}</div>`;
}

function ouvrirModale(html) {
  const fond = document.createElement('div');
  fond.className = 'modale-fond';
  fond.innerHTML = `<div class="modale" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(fond);
  const precedent = document.activeElement;
  const fermer = () => { fond.remove(); precedent?.focus?.(); };
  return { fond, fermer };
}

// Demande une confirmation : renvoie une promesse true / false
export function confirmer(question, { titre = 'Confirmer', oui = 'Confirmer', non = 'Annuler', danger = false } = {}) {
  return new Promise((resolve) => {
    const { fond, fermer } = ouvrirModale(`
      <h2>${esc(titre)}</h2>
      <p>${esc(question)}</p>
      <div class="actions actions--colonne">
        <button type="button" class="btn ${danger ? 'btn--danger' : ''}" data-r="oui">${esc(oui)}</button>
        <button type="button" class="btn btn--texte" data-r="non">${esc(non)}</button>
      </div>`);
    fond.querySelector('[data-r="oui"]').focus();
    fond.addEventListener('click', (e) => {
      const r = e.target.closest('[data-r]')?.dataset.r;
      if (r || e.target === fond) { fermer(); resolve(r === 'oui'); }
    });
    fond.addEventListener('keydown', (e) => { if (e.key === 'Escape') { fermer(); resolve(false); } });
  });
}

// Demande un texte (motif d'un refus, décision...) : renvoie le texte ou null
export function demanderTexte(question, { titre = 'Précisez', oui = 'Valider', placeholder = '', obligatoire = true } = {}) {
  return new Promise((resolve) => {
    const { fond, fermer } = ouvrirModale(`
      <h2>${esc(titre)}</h2>
      <form class="formulaire">
        <div class="champ">
          <label for="modale-texte">${esc(question)}</label>
          <textarea id="modale-texte" placeholder="${esc(placeholder)}" ${obligatoire ? 'required' : ''}></textarea>
        </div>
        <div class="actions actions--colonne">
          <button type="submit" class="btn">${esc(oui)}</button>
          <button type="button" class="btn btn--texte" data-r="non">Annuler</button>
        </div>
      </form>`);
    const zone = fond.querySelector('textarea');
    zone.focus();
    fond.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const valeur = zone.value.trim();
      if (obligatoire && !valeur) { zone.setAttribute('aria-invalid', 'true'); return; }
      fermer();
      resolve(valeur);
    });
    fond.addEventListener('click', (e) => {
      if (e.target.closest('[data-r="non"]') || e.target === fond) { fermer(); resolve(null); }
    });
    fond.addEventListener('keydown', (e) => { if (e.key === 'Escape') { fermer(); resolve(null); } });
  });
}

// Ouvre une fenêtre avec un contenu libre ; renvoie { element, fermer }
export function ouvrirFenetre(html) {
  const { fond, fermer } = ouvrirModale(html);
  fond.addEventListener('click', (e) => { if (e.target === fond || e.target.closest('[data-fermer]')) fermer(); });
  fond.addEventListener('keydown', (e) => { if (e.key === 'Escape') fermer(); });
  return { element: fond.querySelector('.modale'), fermer };
}

// Désactive un bouton pendant une action asynchrone
export async function pendant(bouton, action, texteAttente = 'Patientez…') {
  const texte = bouton.innerHTML;
  bouton.disabled = true;
  bouton.innerHTML = esc(texteAttente);
  try {
    return await action();
  } finally {
    bouton.disabled = false;
    bouton.innerHTML = texte;
  }
}

// Onglets accessibles : <div class="onglets" role="tablist"><button data-onglet="x">
export function activerOnglets(conteneur, auChangement) {
  const boutons = [...conteneur.querySelectorAll('[data-onglet]')];
  boutons.forEach((b) => {
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => {
      boutons.forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      auChangement(b.dataset.onglet);
    });
  });
}

// Étoiles d'une note moyenne
export function etoiles(note, nb) {
  if (!nb) return '<span class="petit texte-doux">Pas encore noté</span>';
  const pleines = Math.round(Number(note));
  let html = '<span class="etoiles" aria-label="Note ' + Number(note).toFixed(1).replace('.', ',') + ' sur 5">';
  for (let i = 1; i <= 5; i++) html += icone('etoile', i <= pleines ? 'plein' : '');
  return html + `<span>${Number(note).toFixed(1).replace('.', ',')} (${nb})</span></span>`;
}
