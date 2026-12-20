// =====================================================================
// AgriConnect — favoris.js
// Gestion locale des lots favoris du visiteur / client (localStorage).
// =====================================================================

const CLE = 'agri_favoris';

export function getFavoris() {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) || '[]');
    return Array.isArray(brut) ? brut.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function estFavori(lotId) {
  return getFavoris().includes(lotId);
}

export function basculerFavori(lotId) {
  const liste = getFavoris();
  const idx = liste.indexOf(lotId);
  let actif;
  if (idx >= 0) {
    liste.splice(idx, 1);
    actif = false;
  } else {
    liste.unshift(lotId);
    actif = true;
  }
  try { localStorage.setItem(CLE, JSON.stringify(liste.slice(0, 100))); } catch {}
  window.dispatchEvent(new CustomEvent('agri:favoris', { detail: { lotId, actif, count: liste.length } }));
  return actif;
}
