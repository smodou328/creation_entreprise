// =====================================================================
// AgriConnect — temps-reel.js
// Abonnement Supabase Realtime avec anti-rebond + repli doux toutes les
// 15 s (uniquement si l'onglet est visible, sans modale ni champ actif).
// Permet à deux téléphones de se mettre à jour automatiquement en démo.
// =====================================================================

import { supabase } from './config.js';

function saisieEnCours() {
  if (document.querySelector('.modale-fond, .ecran-attente')) return true;
  const actif = document.activeElement;
  return Boolean(actif && actif.closest('main') && ['INPUT', 'TEXTAREA', 'SELECT'].includes(actif.tagName));
}

export function ecouterTempsReel(nomCanal, tables, onChangement, { delai = 500, secoursMs = 15000, peutActualiser = () => true } = {}) {
  let minuteur = null;
  let enAttente = false;
  let enCours = false;

  async function declencher() {
    if (document.visibilityState !== 'visible') return;
    if (enCours || !peutActualiser() || saisieEnCours()) {
      enAttente = true;
      return;
    }
    enAttente = false;
    enCours = true;
    try {
      await onChangement();
    } finally {
      enCours = false;
    }
  }

  function planifier() {
    clearTimeout(minuteur);
    minuteur = setTimeout(declencher, delai);
  }

  const canal = supabase.channel(`${nomCanal}-${Date.now()}`);
  for (const table of tables) {
    canal.on('postgres_changes', { event: '*', schema: 'public', table }, planifier);
  }
  canal.subscribe();

  const intervalle = setInterval(() => {
    if (document.visibilityState === 'visible' && peutActualiser() && !saisieEnCours()) {
      declencher();
    }
  }, secoursMs);

  const surVisibilite = () => {
    if (document.visibilityState === 'visible' && (enAttente || peutActualiser())) planifier();
  };
  document.addEventListener('visibilitychange', surVisibilite);

  const nettoyer = () => {
    clearTimeout(minuteur);
    clearInterval(intervalle);
    document.removeEventListener('visibilitychange', surVisibilite);
    supabase.removeChannel(canal);
  };
  window.addEventListener('pagehide', nettoyer, { once: true });
  return nettoyer;
}
