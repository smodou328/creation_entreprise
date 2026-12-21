// =====================================================================
// AgriConnect — photos.js                                       (Lot 3)
// Réduit chaque photo à 1 200 px de large, la compresse à moins de
// 300 Ko (canvas) et l'envoie dans Supabase Storage.
// Réutilisé par les lots 5 (livraison) et 6 (incidents).
// =====================================================================

import { lien } from '../commun/chemins.js';
import { supabase, SUPABASE_URL } from '../commun/config.js';
import { esc } from '../commun/format.js';
import { icone } from '../commun/icones.js';

export const LARGEUR_MAX = 1200;
export const POIDS_MAX = 300 * 1024;          // 300 Ko après compression
export const POIDS_MAX_AVANT = 5 * 1024 * 1024; // 5 Mo avant compression (CDC §9)

function chargerImage(fichier) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Ce fichier n’est pas une image lisible')); };
    img.src = url;
  });
}

function versBlob(canvas, qualite) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', qualite));
}

// Renvoie un Blob JPEG de 1 200 px de large au plus et de moins de 300 Ko
export async function compresserPhoto(fichier) {
  if (!fichier.type.startsWith('image/')) throw new Error('Choisissez une photo');
  if (fichier.size > POIDS_MAX_AVANT) throw new Error('Photo trop lourde : 5 Mo au maximum');

  const img = await chargerImage(fichier);
  let largeur = Math.min(LARGEUR_MAX, img.naturalWidth);
  let blob = null;

  for (let essai = 0; essai < 6; essai++) {
    const hauteur = Math.round(img.naturalHeight * (largeur / img.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = largeur;
    canvas.height = hauteur;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, largeur, hauteur);
    ctx.drawImage(img, 0, 0, largeur, hauteur);
    for (const qualite of [0.82, 0.7, 0.58, 0.46]) {
      blob = await versBlob(canvas, qualite);
      if (blob.size <= POIDS_MAX) return blob;
    }
    largeur = Math.round(largeur * 0.8); // encore trop lourde : on réduit la taille
  }
  return blob;
}

// Envoie une photo ; renvoie son chemin dans le bucket (ex. « <id>/1734...jpg »)
export async function envoyerPhoto(fichier, bucket, dossier) {
  const blob = await compresserPhoto(fichier);
  const chemin = `${dossier}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(bucket).upload(chemin, blob, {
    contentType: 'image/jpeg',
    upsert: false
  });
  if (error) throw error;
  return chemin;
}

export async function envoyerPhotos(fichiers, bucket, dossier) {
  const chemins = [];
  for (const f of fichiers) chemins.push(await envoyerPhoto(f, bucket, dossier));
  return chemins;
}

// Recadre au centre en carré 400×400 px (≤ 120 Ko) et envoie dans le bucket « avatars »
export async function compresserAvatar(fichier) {
  if (!fichier || !fichier.type.startsWith('image/')) throw new Error('Choisissez une image (JPG, PNG ou WebP).');
  if (fichier.size > POIDS_MAX_AVANT) throw new Error('Photo trop lourde : 5 Mo au maximum.');

  const img = await chargerImage(fichier);
  const cote = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = Math.floor((img.naturalWidth - cote) / 2);
  const sy = Math.floor((img.naturalHeight - cote) / 2);
  const taille = Math.min(400, cote);

  const canvas = document.createElement('canvas');
  canvas.width = taille;
  canvas.height = taille;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, taille, taille);
  ctx.drawImage(img, sx, sy, cote, cote, 0, 0, taille, taille);

  let blob = null;
  for (const qualite of [0.85, 0.72, 0.58, 0.45]) {
    blob = await versBlob(canvas, qualite);
    if (blob && blob.size <= 120 * 1024) return blob;
  }
  return blob;
}

export async function envoyerAvatar(fichier, userId) {
  const blob = await compresserAvatar(fichier);
  const chemin = `${userId}/avatar-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('avatars').upload(chemin, blob, {
    contentType: 'image/jpeg',
    cacheControl: '3600',
    upsert: false
  });
  if (error) throw error;
  return chemin;
}

const IMAGES_REELLES = /^\/img\/produits\/(oignon|pomme_de_terre|tomate|concombre|carotte|chou|poivron|salade|mil|mais|riz_local|niebe|arachide|livraison|controle)\.svg$/;

function normaliserCheminDemo(chemin) {
  return chemin.replace(IMAGES_REELLES, '/img/produits/$1.jpg');
}

// Adresse d'une photo publique (catalogue) ou d'une image de démonstration
export function urlPhoto(chemin, bucket = 'verifications') {
  if (!chemin) return lien('/img/produits/paquet.svg');
  if (chemin.startsWith('http')) return chemin;
  if (chemin.startsWith('/')) return lien(normaliserCheminDemo(chemin));
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${chemin}`;
}

// Adresses temporaires (1 h) des photos privées : enlèvement, livraison, incident
// Un chemin peut préciser son dossier : « livraisons:<id>/photo.jpg »
export async function urlsPhotosPrivees(chemins, bucketParDefaut) {
  const resultat = [];
  for (const brut of chemins || []) {
    if (brut.startsWith('/') || brut.startsWith('http')) {
      resultat.push(brut.startsWith('/') ? lien(normaliserCheminDemo(brut)) : brut);
      continue;
    }
    const m = brut.match(/^([a-z_]+):(.+)$/);
    const bucket = m ? m[1] : bucketParDefaut;
    const chemin = m ? m[2] : brut;
    if (bucket === 'verifications') {
      resultat.push(urlPhoto(chemin));
      continue;
    }
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(chemin, 3600);
    if (!error && data?.signedUrl) resultat.push(data.signedUrl);
  }
  return resultat;
}

// ---------------------------------------------------------------------
// Champ « photos » : bouton appareil photo + aperçu + suppression.
//   const champ = champPhotos(conteneur, { libelle: 'Photo du lot', max: 3 });
//   champ.fichiers()  → tableau des File choisis
// ---------------------------------------------------------------------
export function champPhotos(conteneur, { libelle = 'Importer ou prendre une photo', max = 3, id = 'photos' } = {}) {
  let fichiers = [];
  conteneur.innerHTML = `
    <div class="photos-apercu" aria-live="polite"></div>
    <label class="bouton-photo" for="${id}">
      ${icone('photo')}<span>${esc(libelle)}</span>
      <input id="${id}" type="file" accept="image/*" ${max > 1 ? 'multiple' : ''}>
    </label>
    <p class="aide petit texte-doux">Importez depuis votre galerie ou prenez une photo (réduite automatiquement à moins de 300 Ko).</p>`;
  const apercu = conteneur.querySelector('.photos-apercu');
  const entree = conteneur.querySelector('input');
  const bouton = conteneur.querySelector('.bouton-photo');

  function dessiner() {
    apercu.innerHTML = fichiers.map((f, i) => `
      <figure>
        <img src="${URL.createObjectURL(f)}" alt="Photo ${i + 1} choisie">
        <figcaption>${Math.round(f.size / 1024)} Ko</figcaption>
        <button type="button" data-i="${i}" aria-label="Retirer la photo ${i + 1}">×</button>
      </figure>`).join('');
    bouton.classList.toggle('cache', fichiers.length >= max);
  }

  entree.addEventListener('change', () => {
    for (const f of entree.files) {
      if (fichiers.length >= max) break;
      if (!f.type.startsWith('image/')) continue;
      if (f.size > POIDS_MAX_AVANT) {
        conteneur.dispatchEvent(new CustomEvent('erreur-photo', { detail: 'Photo trop lourde : 5 Mo au maximum', bubbles: true }));
        continue;
      }
      fichiers.push(f);
    }
    entree.value = '';
    dessiner();
  });
  apercu.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    fichiers.splice(Number(b.dataset.i), 1);
    dessiner();
  });

  return {
    fichiers: () => [...fichiers],
    vider: () => { fichiers = []; dessiner(); }
  };
}
