// =====================================================================
// AgriConnect — accueil.js                                      (Lot 4)
// Page d'accueil : hero visuel, compteurs animés en direct, étapes,
// simulateur interactif de prix livré, FAQ accordéon.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { getProfil, accueilDuRole } from '../commun/auth.js';
import { afficherLayout, activerAlerteInstallAccueil } from '../commun/layout.js';
import { esc, formatFCFA, formatNombre, formatPoids, formatQuantite } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { nomProduit } from '../commun/statuts.js';

const profil = await getProfil();
afficherLayout(profil);
activerAlerteInstallAccueil();

// Comment ça marche, en 4 étapes
const ETAPES = [
  ['verifie', 'Le point relais vérifie', 'Le producteur appelle son point relais, qui photographie, pèse et contrôle le lot.'],
  ['portefeuille', 'Vous commandez et payez', 'Devis clair (produit + transport), paiement Wave ou Orange Money avant tout achat.'],
  ['feuille', 'Nous achetons au producteur', 'AgriConnect achète sous contrat, seulement après votre paiement.'],
  ['camion', 'Un livreur partenaire livre', 'Suivi jusqu’au point de retrait ; la livraison se confirme avec votre code.']
];
document.getElementById('etapes').innerHTML = ETAPES.map(([ic, titre, texte]) => `
  <li><span class="etapes__icone">${icone(ic)}</span><div><h3>${titre}</h3><p>${texte}</p></div></li>`).join('');

document.getElementById('titre-producteurs').innerHTML = `${icone('feuille')}Producteurs`;
document.getElementById('titre-acheteurs').innerHTML = `${icone('partenaires')}Acheteurs`;
document.getElementById('btn-voir-catalogue').innerHTML = `${icone('panier')}Accéder au catalogue${icone('droite')}`;

const ATOUTS = [
  ['lien', 'Mise en relation directe', 'producteurs et acheteurs'],
  ['cadenas', 'Paiement sécurisé', 'Wave, Orange Money'],
  ['camion', 'Livraison ou retrait', 'au point de retrait'],
  ['etoile', 'Avis et notation', 'des partenaires']
];
document.getElementById('atouts').innerHTML = ATOUTS.map(([ic, titre, detail]) =>
  `<div class="atout">${icone(ic)}<span>${titre}</span><small>${detail}</small></div>`).join('');

// FAQ interactive accordéon
const FAQ = [
  ['Comment AgriConnect garantit-il la qualité et le poids des produits ?',
    'Avant toute mise en ligne au catalogue, un point relais partenaire contrôle physiquement le lot : pesée réelle, vérification des critères qualité (fraîcheur, calibre, absence de pourriture) et photos prises sur place. Un second contrôle est effectué à l’enlèvement avant le départ du livreur.'],
  ['Pourquoi le client paie-t-il avant l’achat au producteur ?',
    'Ce modèle évite tout impayé et sécurise la chaîne : dès votre paiement Wave ou Orange Money, AgriConnect émet le bon d’achat au producteur sous contrat et conserve les fonds jusqu’au contrôle conforme à l’enlèvement et à la confirmation de livraison.'],
  ['Un producteur sans smartphone peut-il vendre sur AgriConnect ?',
    'Oui. Le producteur appelle simplement son point relais de village, qui enregistre ses informations avec son consentement et déclare ses lots pour lui. Son numéro de téléphone reste strictement confidentiel.'],
  ['Que se passe-t-il si un producteur est indisponible ou si le client est absent ?',
    'Si un producteur ne peut plus fournir, AgriConnect le remplace par un lot de réserve au même prix pour le client (ou rembourse intégralement). Si un client est absent lors de la livraison, la marchandise est déposée au point de retrait de la route où il peut la récupérer avec son code secret.'],
  ['Les paiements Wave et Orange Money sont-ils réels dans cette version ?',
    'Non : cette version de démonstration simule fidèlement les parcours Wave (QR / PIN) et Orange Money (#144# / OTP) sans débiter d’argent réel. Le passage en paiement réel interviendra lors du lancement commercial après agrément marchand.']
];
document.getElementById('faq-accueil').innerHTML = FAQ.map(([q, r], i) => `
  <details class="faq-item" ${i === 0 ? 'open' : ''}>
    <summary><span>${esc(q)}</span></summary>
    <p>${esc(r)}</p>
  </details>`).join('');

// Un partenaire connecté retrouve son espace en un clic
if (profil && profil.role !== 'client') {
  document.getElementById('actions-hero').insertAdjacentHTML('afterbegin',
    `<a class="btn" href="${accueilDuRole(profil.role)}">Mon espace</a>`);
}

// Animation fluide des compteurs (0 → valeur réelle)
function animerCompteur(el, cible) {
  const n = Number(cible) || 0;
  if (n <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = formatNombre(n);
    return;
  }
  const debut = performance.now();
  const duree = 750;
  function etape(maintenant) {
    const p = Math.min(1, (maintenant - debut) / duree);
    const courbe = 1 - Math.pow(1 - p, 3);
    el.textContent = formatNombre(Math.round(n * courbe));
    if (p < 1) requestAnimationFrame(etape);
  }
  requestAnimationFrame(etape);
}

// Chargement en parallèle : compteurs en direct + données réelles du simulateur
const [{ data: stats }, { data: lotsDispo }, { data: retraits }, { data: tarifsDom }, { count: nbRelaisFallback }] = await Promise.all([
  supabase.rpc('stats_accueil'),
  supabase.from('v_catalogue').select('id, produit, unite, poids_unitaire_kg, prix_vente_unitaire, quantite_disponible, route_id').order('prix_vente_unitaire', { ascending: true }).limit(80),
  supabase.from('points').select('id, nom, commune, route_id').eq('type', 'retrait').order('nom'),
  supabase.from('tarifs').select('zone, route_id').eq('destination', 'domicile'),
  supabase.from('points').select('id', { count: 'exact', head: true }).eq('type', 'relais')
]);

const nbLots = stats?.lots_disponibles ?? (lotsDispo || []).length;
const nbProd = stats?.producteurs_qualifies ?? 0;
const nbRelais = stats?.points_relais ?? (nbRelaisFallback || 0);
const nbLivrees = stats?.livraisons_reussies ?? 0;

if (nbLots > 0) {
  document.getElementById('resume-catalogue').textContent =
    `${formatNombre(nbLots)} lots agricoles vérifiés actuellement disponibles (légumes frais, céréales et légumineuses).`;
}

const cartesChiffres = [
  [icone('verifie'), nbLots, 'Lots vérifiés disponibles'],
  [icone('feuille'), nbProd, 'Producteurs qualifiés'],
  [icone('magasin'), nbRelais, 'Points relais actifs'],
  [icone('camion'), nbLivrees, 'Commandes livrées']
];
const zoneChiffres = document.getElementById('chiffres-accueil');
zoneChiffres.innerHTML = cartesChiffres.map(([ic, val, lib]) => `
  <div class="chiffre-cle">
    <span class="chiffre-cle__icone" aria-hidden="true">${ic}</span>
    <div><strong data-cible="${val}">0</strong><span>${lib}</span></div>
  </div>`).join('');
zoneChiffres.querySelectorAll('[data-cible]').forEach((el) => animerCompteur(el, el.dataset.cible));

// Simulateur interactif de prix livré (connecté aux vrais lots & tarifs)
const zoneSim = document.getElementById('corps-simulateur');
const meilleursParProduit = [];
const vus = new Set();
for (const l of (lotsDispo || [])) {
  if (vus.has(l.produit)) continue;
  vus.add(l.produit);
  meilleursParProduit.push(l);
}

if (!meilleursParProduit.length) {
  document.getElementById('simulateur-accueil').closest('section')?.classList.add('cache');
} else {
  const destinations = [
    ...(retraits || []).map((p) => ({ valeur: `retrait:${p.id}`, libelle: `Point de retrait — ${p.nom} (${p.commune})`, type: 'retrait', id: p.id })),
    ...[...new Set((tarifsDom || []).map((t) => t.zone).filter(Boolean))].sort().map((z) => ({ valeur: `domicile:${z}`, libelle: `À domicile — ${z}`, type: 'domicile', zone: z }))
  ];

  zoneSim.innerHTML = `
    <div class="formulaire">
      <div class="champ">
        <label for="sim-produit">Produit vérifié</label>
        <select id="sim-produit">${meilleursParProduit.map((l) =>
          `<option value="${esc(l.id)}">${esc(nomProduit(l.produit))} — dès ${formatFCFA(l.prix_vente_unitaire)} / ${l.unite === 'kg' ? 'kg' : 'sac'}</option>`).join('')}</select>
      </div>
      <div class="ligne-champs">
        <div class="champ">
          <label for="sim-qte">Quantité (<span id="sim-unite">sacs</span>)</label>
          <input id="sim-qte" type="number" min="1" max="50" value="2" inputmode="numeric">
        </div>
        <div class="champ">
          <label for="sim-dest">Lieu de réception</label>
          <select id="sim-dest">${destinations.map((d) => `<option value="${esc(d.valeur)}">${esc(d.libelle)}</option>`).join('')}</select>
        </div>
      </div>
    </div>
    <div class="simulateur__resultat">
      <ul class="recap">
        <li><span id="sim-lib-prod">Marchandise</span><strong id="sim-prix-prod">—</strong></li>
        <li><span>Transport estimé (<span id="sim-poids">—</span>)</span><strong id="sim-prix-trans">—</strong></li>
        <li class="total"><span>Prix livré estimé</span><span id="sim-total">—</span></li>
      </ul>
      <a class="btn btn--accent btn--bloc" id="sim-cta" href="${RACINE}catalogue.html">Voir les lots disponibles</a>
    </div>`;

  const selProd = document.getElementById('sim-produit');
  const champQte = document.getElementById('sim-qte');
  const selDest = document.getElementById('sim-dest');
  let timerSim;

  function lotActif() {
    return meilleursParProduit.find((l) => l.id === selProd.value) || meilleursParProduit[0];
  }

  function majUniteSim(resetQte = false) {
    const l = lotActif();
    document.getElementById('sim-unite').textContent = l.unite === 'kg' ? 'kg' : 'sacs';
    champQte.max = String(l.quantite_disponible);
    if (resetQte) champQte.value = String(Math.min(l.unite === 'kg' ? 50 : 2, l.quantite_disponible));
  }

  function calculerSimulation() {
    const l = lotActif();
    const q = Math.max(1, Math.min(l.quantite_disponible, Math.floor(Number(champQte.value) || 1)));
    const poids = q * l.poids_unitaire_kg;
    const prixProd = q * l.prix_vente_unitaire;
    document.getElementById('sim-lib-prod').textContent = `${nomProduit(l.produit)} (${formatQuantite(q, l.unite)})`;
    document.getElementById('sim-prix-prod').textContent = formatFCFA(prixProd);
    document.getElementById('sim-poids').textContent = formatPoids(poids);
    document.getElementById('sim-cta').href = `${RACINE}catalogue.html?produit=${encodeURIComponent(l.produit)}`;
    document.getElementById('sim-cta').innerHTML = `Voir les lots de ${esc(nomProduit(l.produit))}${icone('droite')}`;

    clearTimeout(timerSim);
    timerSim = setTimeout(async () => {
      const dest = destinations.find((d) => d.valeur === selDest.value);
      const { data: prixTrans } = await supabase.rpc('estimer_transport', {
        p_lot_id: l.id,
        p_quantite: q,
        p_point_retrait_id: dest?.type === 'retrait' ? dest.id : null,
        p_zone: dest?.type === 'domicile' ? dest.zone : null
      });
      document.getElementById('sim-prix-trans').textContent = prixTrans ? formatFCFA(prixTrans) : 'selon devis';
      document.getElementById('sim-total').textContent = prixTrans ? formatFCFA(prixProd + prixTrans) : `${formatFCFA(prixProd)} + transport`;
    }, 150);
  }

  selProd.addEventListener('change', () => { majUniteSim(true); calculerSimulation(); });
  champQte.addEventListener('input', calculerSimulation);
  selDest.addEventListener('change', calculerSimulation);
  majUniteSim(true);
  calculerSimulation();
}
