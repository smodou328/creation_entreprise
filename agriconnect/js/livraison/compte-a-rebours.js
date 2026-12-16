// =====================================================================
// AgriConnect — compte-a-rebours.js                             (Lot 5)
// Compte à rebours du devis (durée limitée, règle 4).
//   const arreter = demarrerCompteARebours(element, dateFin, { aLaFin });
// =====================================================================

import { icone } from '../commun/icones.js';

const actifs = new Set();

function texte(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min ${String(sec).padStart(2, '0')} s`
    : `${m} min ${String(sec).padStart(2, '0')} s`;
}

export function demarrerCompteARebours(element, dateFin, { prefixe = 'Devis valable encore', aLaFin } = {}) {
  const fin = new Date(dateFin).getTime();
  element.classList.add('rebours');
  let termine = false;
  function tic() {
    const reste = fin - Date.now();
    if (reste <= 0) {
      element.classList.add('rebours--expire');
      element.innerHTML = `${icone('horloge')}<span>Devis expiré</span>`;
      if (!termine) { termine = true; aLaFin?.(); }
      return;
    }
    element.innerHTML = `${icone('horloge')}<span>${prefixe} ${texte(reste)}</span>`;
  }
  tic();
  const minuterie = setInterval(() => {
    if (!element.isConnected) return arreter();
    tic();
  }, 1000);
  function arreter() {
    clearInterval(minuterie);
    actifs.delete(arreter);
  }
  actifs.add(arreter);
  return arreter;
}

export function arreterTousLesComptes() {
  [...actifs].forEach((a) => a());
}
