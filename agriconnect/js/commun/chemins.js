// =====================================================================
// AgriConnect — chemins.js                                      (Lot 2)
// Racine du site, pour que les liens marchent partout : « / » sur Vercel,
// « /agriconnect/ » si Live Server sert le site depuis un sous-dossier.
//   lien('/catalogue.html') → « /catalogue.html » ou « /agriconnect/catalogue.html »
// =====================================================================

export const RACINE = new URL('../../', import.meta.url).pathname;

export function lien(chemin) {
  return RACINE + String(chemin).replace(/^\//, '');
}
