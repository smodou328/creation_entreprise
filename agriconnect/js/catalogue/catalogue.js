// =====================================================================
// AgriConnect — catalogue.js                                    (Lot 4)
// Lots vérifiés : recherche par mot-clé, filtres combinables, tri,
// pagination par 20, sans recharger la page.
// =====================================================================

import { supabase } from '../commun/config.js';
import { getProfil } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherSquelettes, afficherMessage } from '../commun/ui.js';
import { PRODUITS } from '../commun/statuts.js';
import { t } from '../commun/langue.js';
import { renderCarteLot } from './carte-lot.js';
import { getFavoris, basculerFavori } from './favoris.js';
import { ouvrirModaleDemandeProduit } from './demande-produit.js';

const PAR_PAGE = 20;
const profil = await getProfil();
afficherLayout(profil);

const form = document.getElementById('form-filtres');
const champQ = document.getElementById('q');
const champRegion = document.getElementById('region');
const champPrix = document.getElementById('prix-max');
const champQte = document.getElementById('qte-min');
const champTri = document.getElementById('tri');
const zone = document.getElementById('resultats');
const nb = document.getElementById('nb-resultats');
const pagination = document.getElementById('pagination');
const pastilles = document.getElementById('pastilles');
document.getElementById('icone-recherche').innerHTML = icone('recherche');

// État des filtres, lu depuis l'adresse (ex. /catalogue?q=oignon)
const params = new URLSearchParams(location.search);
const etat = {
  q: params.get('q') || '',
  produit: params.get('produit') || '',
  favoris: params.get('favoris') === '1',
  region: params.get('region') || '',
  prix_max: params.get('prix_max') || '',
  qte_min: params.get('qte_min') || '',
  tri: params.get('tri') || 'recent',
  page: Math.max(0, Number(params.get('page') || 1) - 1)
};

let produitsExtras = [];

function rendrePastilles() {
  const nbFav = getFavoris().length;
  const boutonFav = `<button type="button" class="pastille-favoris" data-filtre-favoris="1" aria-pressed="${etat.favoris}">${icone('coeur', etat.favoris ? 'plein' : '')}${esc(t('cat_favoris', 'Favoris'))}${nbFav ? ` (${nbFav})` : ''}</button>`;
  const listeProduits = [
    ...Object.entries(PRODUITS).map(([code, p]) => [code, p.nom]),
    ...produitsExtras.map((nom) => [nom, nom])
  ];
  pastilles.innerHTML = `<button type="button" data-produit="" aria-pressed="${!etat.favoris && etat.produit === ''}">${esc(t('cat_tous', 'Tous'))}</button>${boutonFav}`
    + listeProduits.map(([code, nom]) =>
      `<button type="button" data-produit="${esc(code)}" aria-pressed="${!etat.favoris && etat.produit === code}">${esc(nom)}</button>`).join('');
}

function appliquerTextesCatalogue() {
  const h1 = document.querySelector('.titre-page h1');
  const p = document.querySelector('.titre-page p');
  if (h1) h1.textContent = t('cat_titre', 'Catalogue');
  if (p) p.textContent = t('cat_sous_titre', 'Lots vérifiés par nos points relais : photo, pesée, critères.');
  champQ.placeholder = t('cat_recherche', 'Produit, commune, village…');
  document.getElementById('effacer').textContent = t('cat_effacer', 'Effacer les filtres');
  rendrePastilles();
}

appliquerTextesCatalogue();

// Lots expirés retirés et réservations dépassées libérées (CDC §7)
await supabase.rpc('liberer_expires');

// Régions et produits personnalisés présents dans le catalogue
const { data: metaCatalogue } = await supabase.from('v_catalogue').select('region, produit');
[...new Set((metaCatalogue || []).map((r) => r.region).filter(Boolean))].sort().forEach((r) => {
  champRegion.insertAdjacentHTML('beforeend', `<option value="${esc(r)}">${esc(r)}</option>`);
});
produitsExtras = [...new Set((metaCatalogue || []).map((r) => r.produit).filter((p) => p && !PRODUITS[p]))].sort();
if (produitsExtras.length) rendrePastilles();

champQ.value = etat.q;
champRegion.value = etat.region;
champPrix.value = etat.prix_max;
champQte.value = etat.qte_min;
champTri.value = etat.tri;

const sansAccent = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function majAdresse() {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(etat)) {
    if (k === 'page') { if (v > 0) p.set('page', v + 1); continue; }
    if (k === 'favoris') { if (v) p.set('favoris', '1'); continue; }
    if (v && !(k === 'tri' && v === 'recent')) p.set(k, v);
  }
  history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}`);
}

let requeteEnCours = 0;
async function charger() {
  const numero = ++requeteEnCours;
  afficherSquelettes(zone, 6);
  majAdresse();

  const idsFavoris = etat.favoris ? getFavoris() : null;
  if (etat.favoris && !idsFavoris.length) {
    nb.textContent = '0 favori';
    pagination.innerHTML = '';
    return etatVide(zone, 'Vous n’avez pas encore de lot favori. Touchez le cœur sur un produit pour l’enregistrer.',
      '<button class="btn btn--secondaire btn--petit" type="button" data-effacer>Voir tout le catalogue</button>', 'coeur');
  }

  let req = supabase.from('v_catalogue').select('*', { count: 'exact' });
  if (etat.favoris) req = req.in('id', idsFavoris);

  // Mot-clé : nom du produit (sans accent), commune, région, village, point relais
  const q = etat.q.replace(/[%,()*:"\\]/g, ' ').trim();
  if (q) {
    const codes = Object.entries(PRODUITS).filter(([, p]) => sansAccent(p.nom).includes(sansAccent(q))).map(([k]) => k);
    const conditions = [`produit.ilike.%${q}%`, `point_relais_commune.ilike.%${q}%`, `region.ilike.%${q}%`,
      `producteur_village.ilike.%${q}%`, `point_relais_nom.ilike.%${q}%`];
    if (codes.length) conditions.unshift(`produit.in.(${codes.join(',')})`);
    req = req.or(conditions.join(','));
  }
  if (etat.produit) req = req.eq('produit', etat.produit);
  if (etat.region) req = req.eq('region', etat.region);
  if (Number(etat.prix_max) > 0) req = req.lte('prix_vente_unitaire', Number(etat.prix_max));
  if (Number(etat.qte_min) > 0) req = req.gte('quantite_disponible', Number(etat.qte_min));

  const tri = {
    recent: ['verifie_le', false],
    prix_asc: ['prix_vente_unitaire', true],
    prix_desc: ['prix_vente_unitaire', false],
    validite: ['valide_jusqu_au', true]
  }[etat.tri] || ['verifie_le', false];
  const grouperParProduit = !etat.favoris && !etat.produit && !etat.q;
  req = req.order(tri[0], { ascending: tri[1] }).order('id');
  if (grouperParProduit) req = req.limit(200);
  else req = req.range(etat.page * PAR_PAGE, etat.page * PAR_PAGE + PAR_PAGE - 1);

  const { data, count, error } = await req;
  if (numero !== requeteEnCours) return; // une recherche plus récente a été lancée

  if (error) {
    console.error(error);
    nb.textContent = '';
    pagination.innerHTML = '';
    return etatVide(zone, 'Le catalogue est momentanément indisponible. Vérifiez votre connexion.', '', 'alerte');
  }

  let visibles = data;
  let total = count ?? 0;
  const comptes = new Map();
  if (grouperParProduit) {
    const uniques = [];
    for (const lot of data) {
      comptes.set(lot.produit, (comptes.get(lot.produit) || 0) + 1);
      if (comptes.get(lot.produit) === 1) uniques.push(lot);
    }
    total = uniques.length;
    visibles = uniques.slice(etat.page * PAR_PAGE, etat.page * PAR_PAGE + PAR_PAGE);
    nb.textContent = `${total} produit${total > 1 ? 's' : ''} vérifié${total > 1 ? 's' : ''}`;
  } else {
    nb.textContent = `${total} lot${total > 1 ? 's' : ''} vérifié${total > 1 ? 's' : ''}`;
  }

  if (!visibles.length) {
    pagination.innerHTML = '';
    const btnDemande = (!profil || profil.role === 'client')
      ? ` <button class="btn btn--accent btn--petit" type="button" data-demander-produit="${esc(etat.q)}">${icone('plus')}Demander ce produit aux points relais</button>`
      : '';
    return etatVide(zone, 'Aucun lot ne correspond à votre recherche.',
      `<div class="actions" style="justify-content:center"><button class="btn btn--secondaire btn--petit" type="button" data-effacer>Effacer les filtres</button>${btnDemande}</div>`, 'recherche');
  }
  zone.innerHTML = visibles.map((lot) => renderCarteLot(lot, comptes.get(lot.produit) || 1)).join('');

  const pages = Math.ceil(total / PAR_PAGE);
  pagination.innerHTML = pages > 1 ? `
    <button class="btn btn--secondaire btn--petit" type="button" data-page="${etat.page - 1}" ${etat.page === 0 ? 'disabled' : ''}>${icone('gauche')}Précédent</button>
    <span class="petit texte-doux">Page ${etat.page + 1} sur ${pages}</span>
    <button class="btn btn--secondaire btn--petit" type="button" data-page="${etat.page + 1}" ${etat.page >= pages - 1 ? 'disabled' : ''}>Suivant${icone('droite')}</button>` : '';
}

function effacer() {
  Object.assign(etat, { q: '', produit: '', favoris: false, region: '', prix_max: '', qte_min: '', tri: 'recent', page: 0 });
  champQ.value = ''; champRegion.value = ''; champPrix.value = ''; champQte.value = ''; champTri.value = 'recent';
  rendrePastilles();
  charger();
}

let minuterie;
champQ.addEventListener('input', () => {
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { etat.q = champQ.value.trim(); etat.page = 0; charger(); }, 300);
});
form.addEventListener('submit', (e) => { e.preventDefault(); etat.q = champQ.value.trim(); etat.page = 0; charger(); });
form.addEventListener('change', (e) => {
  if (e.target === champQ) return;
  etat.region = champRegion.value;
  etat.prix_max = champPrix.value;
  etat.qte_min = champQte.value;
  etat.tri = champTri.value;
  etat.page = 0;
  charger();
});
pastilles.addEventListener('click', (e) => {
  const bf = e.target.closest('[data-filtre-favoris]');
  if (bf) {
    etat.favoris = !etat.favoris;
    if (etat.favoris) etat.produit = '';
    etat.page = 0;
    rendrePastilles();
    return charger();
  }
  const b = e.target.closest('[data-produit]');
  if (!b) return;
  etat.favoris = false;
  etat.produit = b.dataset.produit;
  etat.page = 0;
  rendrePastilles();
  charger();
});
pagination.addEventListener('click', (e) => {
  const b = e.target.closest('[data-page]');
  if (!b || b.disabled) return;
  etat.page = Number(b.dataset.page);
  charger();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
document.getElementById('effacer').addEventListener('click', effacer);
zone.addEventListener('click', (e) => {
  const favBtn = e.target.closest('[data-favori]');
  if (favBtn) {
    e.preventDefault();
    e.stopPropagation();
    const actif = basculerFavori(favBtn.dataset.favori);
    favBtn.classList.toggle('actif', actif);
    favBtn.setAttribute('aria-pressed', String(actif));
    favBtn.innerHTML = icone('coeur', actif ? 'plein' : '');
    rendrePastilles();
    afficherMessage(actif ? 'Lot ajouté à vos favoris.' : 'Lot retiré de vos favoris.', 'info', 2200);
    if (etat.favoris && !actif) charger();
    return;
  }
  if (e.target.closest('[data-effacer]')) effacer();
  const btnDem = e.target.closest('[data-demander-produit]');
  if (btnDem) ouvrirModaleDemandeProduit(profil, { produitInitial: btnDem.dataset.demanderProduit || '' });
});

const blocDemande = document.getElementById('bloc-demande-produit');
const btnDemandeBas = document.getElementById('btn-demander-produit');
if (profil && profil.role !== 'client') {
  blocDemande?.classList.add('cache');
} else if (btnDemandeBas) {
  btnDemandeBas.innerHTML = `${icone('plus')}Demander un produit`;
  btnDemandeBas.addEventListener('click', () => {
    ouvrirModaleDemandeProduit(profil, { produitInitial: etat.q });
  });
}

window.addEventListener('agri:langue', () => {
  appliquerTextesCatalogue();
  charger();
});

charger();
