// =====================================================================
// AgriConnect — format.js                                       (Lot 2)
// Formats d'affichage (CDC §9) : 12 500 FCFA, 07/12/2026, 2 sacs, 50 kg.
// esc() protège tout texte venant de la base avant de l'insérer en HTML.
// =====================================================================

const ESPACE = ' '; // espace insécable : « 12 500 FCFA » ne se coupe pas

export function esc(valeur) {
  return String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNombre(n) {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '—';
  const nombre = Number(n);
  const [entier, decimales] = Math.abs(nombre).toFixed(Number.isInteger(nombre) ? 0 : 1).split('.');
  const groupe = entier.replace(/\B(?=(\d{3})+(?!\d))/g, ESPACE);
  return (nombre < 0 ? '−' : '') + groupe + (decimales && decimales !== '0' ? ',' + decimales : '');
}

// formatFCFA(12500) → « 12 500 FCFA »
export function formatFCFA(montant) {
  if (montant === null || montant === undefined) return '—';
  return formatNombre(Math.round(Number(montant))) + ESPACE + 'FCFA';
}

// formatDate('2026-12-07T10:00:00Z') → « 07/12/2026 »
export function formatDate(date) {
  if (!date) return '—';
  const d = new Date(date);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function formatHeure(date) {
  const d = new Date(date);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDateHeure(date) {
  if (!date) return '—';
  return `${formatDate(date)} à ${formatHeure(date)}`;
}

// formatQuantite(2, 'sac') → « 2 sacs » ; formatQuantite(50, 'kg') → « 50 kg »
export function formatQuantite(quantite, unite) {
  if (unite === 'kg') return `${formatNombre(quantite)}${ESPACE}kg`;
  const n = Number(quantite);
  return `${formatNombre(n)}${ESPACE}${n > 1 ? 'sacs' : 'sac'}`;
}

export function formatPoids(kg) {
  return `${formatNombre(kg)}${ESPACE}kg`;
}

// Prix par unité : « 22 000 FCFA / sac »
export function formatPrixUnitaire(prix, unite) {
  return `${formatFCFA(prix)} / ${unite === 'kg' ? 'kg' : 'sac'}`;
}

// Temps restant avant une date : « 5 jours », « 3 h », « 12 min »
export function tempsRestant(date) {
  const ms = new Date(date) - Date.now();
  if (ms <= 0) return 'expiré';
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const heures = Math.floor(minutes / 60);
  if (heures < 48) return `${heures} h`;
  return `${Math.floor(heures / 24)} jours`;
}

// « 221771234567 » → « 77 123 45 67 »
export function formatTelephone(tel) {
  if (!tel) return '—';
  const n = String(tel).replace(/\D/g, '').replace(/^221/, '');
  return n.replace(/^(\d{2})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
}

// Nom affiché d'une personne : « Fatou S. »
export function nomCourt(prenom, nom) {
  const p = (prenom || '').trim();
  const n = (nom || '').trim();
  if (!p) return n || '—';
  return n ? `${p} ${n.charAt(0)}.` : p;
}
