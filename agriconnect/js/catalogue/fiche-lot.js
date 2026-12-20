// =====================================================================
// AgriConnect — fiche-lot.js                                    (Lot 4)
// Fiche d'un lot : photos de vérification, poids, critères, prix,
// validité, notes du producteur et du point relais.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { getProfil } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatDate, formatPoids, tempsRestant } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, etoiles, afficherMessage } from '../commun/ui.js';
import { nomProduit, imageProduit, CATEGORIES } from '../commun/statuts.js';
import { urlPhoto } from '../relais/photos.js';
import { renderCarteLot } from './carte-lot.js';
import { estFavori, basculerFavori } from './favoris.js';

const profil = await getProfil();
afficherLayout(profil);
document.getElementById('retour').innerHTML = `${icone('gauche')}Retour au catalogue`;

const zone = document.getElementById('zone-lot');
const id = new URLSearchParams(location.search).get('id');

const { data: lot } = id
  ? await supabase.from('v_catalogue').select('*').eq('id', id).maybeSingle()
  : { data: null };

if (!lot) {
  etatVide(zone, 'Ce lot n’est plus disponible : il a été vendu, a expiré ou a été retiré.',
    `<a class="btn" href="${RACINE}catalogue.html">Voir les autres lots</a>`);
} else {
  const nom = nomProduit(lot.produit);
  document.title = `${nom} — lot vérifié — AgriConnect`;
  const unite = lot.unite === 'kg' ? 'kg' : 'sac';
  const photos = (lot.photos?.length ? lot.photos : [null]).map((p) =>
    (!p || p.startsWith('/img/produits/')) ? imageProduit(lot.produit) : urlPhoto(p));

  // Points de retrait de la route et autres offres disponibles pour ce produit
  const [{ data: retraits }, { data: autresLots }] = await Promise.all([
    supabase.from('points').select('id, nom, commune').eq('type', 'retrait').eq('route_id', lot.route_id).order('nom'),
    supabase.from('v_catalogue').select('*').eq('produit', lot.produit).neq('id', lot.id).order('prix_vente_unitaire', { ascending: true }).limit(6)
  ]);
  let estimation = null;
  if (retraits?.length) {
    const { data } = await supabase.rpc('estimer_transport', {
      p_lot_id: lot.id, p_quantite: 1, p_point_retrait_id: retraits[0].id, p_zone: null
    });
    estimation = data;
  }

  // Bouton « Commander » selon le compte
  let action;
  const lienCommande = `${RACINE}commander.html?lot=${encodeURIComponent(lot.id)}`;
  if (!profil) {
    action = `<a class="btn btn--accent" href="${RACINE}connexion.html?retour=${encodeURIComponent(lienCommande)}">Commander</a>`;
  } else if (profil.role === 'client') {
    action = `<a class="btn btn--accent" href="${lienCommande}">Commander</a>`;
  } else {
    action = '<span class="petit texte-doux">Commande réservée aux comptes acheteurs</span>';
  }

  zone.innerHTML = `
    <div class="fiche">
      <div class="fiche__gauche">
        <div class="galerie">
          <div class="galerie__principale"><img id="photo-principale" src="${esc(photos[0])}" alt="Photo de vérification : ${esc(nom)}, prise par le point relais" width="800" height="600"></div>
          ${photos.length > 1 ? `<div class="galerie__miniatures">${photos.map((p, i) =>
            `<button type="button" data-photo="${esc(p)}" aria-current="${i === 0}" aria-label="Photo ${i + 1}"><img src="${esc(p)}" alt=""></button>`).join('')}</div>` : ''}
        </div>

        <div class="carte fiche__criteres">
          <h2>Critères vérifiés</h2>
          <ul class="criteres">${(lot.criteres || []).map((c) => `<li>${icone('coche')}${esc(c)}</li>`).join('')}</ul>
        </div>

        <div class="carte fiche__fiabilite">
          <h2>Fiabilité</h2>
          <dl class="details">
            <dt>Producteur</dt><dd>${etoiles(lot.producteur_note, lot.producteur_nb_notes)}</dd>
            <dt>Point relais</dt><dd>${etoiles(lot.point_relais_note, lot.point_relais_nb_notes)}</dd>
          </dl>
        </div>
      </div>

      <div class="fiche__droite">
        <div class="fiche__entete">
          <div class="fiche__entete-haut">
            <span class="badge badge--succes">${icone('verifie')}Lot vérifié le ${formatDate(lot.verifie_le)}</span>
            <div class="fiche__partage">
              <button class="btn-favori-fiche ${estFavori(lot.id) ? 'actif' : ''}" type="button" id="btn-favori-lot" aria-pressed="${estFavori(lot.id)}" title="Ajouter aux favoris">
                ${icone('coeur', estFavori(lot.id) ? 'plein' : '')}<span>${estFavori(lot.id) ? 'Enregistré' : 'Favori'}</span>
              </button>
              <a class="btn-whatsapp" id="btn-whatsapp-lot" href="https://wa.me/?text=${encodeURIComponent(`🌱 *${nom}* vérifié sur AgriConnect\n💰 ${formatFCFA(lot.prix_vente_unitaire)} / ${unite} · ${formatQuantite(lot.quantite_disponible, lot.unite)} disponibles\n📍 ${lot.point_relais_commune}, ${lot.region}\n👉 ${location.href}`)}" target="_blank" rel="noopener">
                ${icone('partager')}<span>WhatsApp</span>
              </a>
            </div>
          </div>
          <h1>${esc(nom)}</h1>
          <p class="texte-doux" style="margin:0">${esc(CATEGORIES[lot.categorie] || '')}</p>
          <p class="prix prix--grand" style="margin:0">${formatFCFA(lot.prix_vente_unitaire)} <span class="petit texte-doux">/ ${unite}</span></p>
          <p class="ligne-icone">${icone('horloge')}Prix garanti encore ${esc(tempsRestant(lot.valide_jusqu_au))}, jusqu’au ${formatDate(lot.valide_jusqu_au)}</p>
        </div>

        <div class="carte fiche__details">
          <dl class="details">
            <dt>Disponible</dt><dd>${formatQuantite(lot.quantite_disponible, lot.unite)}</dd>
            ${lot.unite === 'sac' ? `<dt>Poids d’un sac</dt><dd>${formatPoids(lot.poids_unitaire_kg)}</dd>` : ''}
            <dt>Poids pesé du lot</dt><dd>${formatPoids(lot.poids_pese_kg)}</dd>
            <dt>Point relais</dt><dd>${esc(lot.point_relais_nom)}</dd>
            <dt>Lieu</dt><dd>${esc(lot.point_relais_commune)}, ${esc(lot.region)}</dd>
            <dt>Producteur</dt><dd>${esc(lot.producteur_prenom || 'Coopérative')} — ${esc(lot.producteur_village)}</dd>
          </dl>
        </div>

        ${estimation ? `<div class="encadre fiche__transport"><p class="ligne-icone" style="margin:0">${icone('camion')}Transport indicatif : à partir de <strong>${formatFCFA(estimation)}</strong> pour 1 ${unite} vers ${esc(retraits[0].nom)}. Le prix définitif arrive avec le devis.</p></div>` : ''}

        <div class="barre-commande">
          <div><strong class="prix">${formatFCFA(lot.prix_vente_unitaire)}</strong> <span class="petit texte-doux">/ ${unite}</span></div>
          ${action}
        </div>
      </div>
    </div>
    ${autresLots?.length ? `
    <section class="section" style="margin-top: var(--espace-6)" aria-labelledby="titre-autres-lots">
      <div class="section__entete">
        <h2 id="titre-autres-lots">Autres offres pour ${esc(nom)}</h2>
        <a href="${RACINE}catalogue.html?produit=${encodeURIComponent(lot.produit)}">Tout voir au catalogue</a>
      </div>
      <div class="grille-cartes">${autresLots.map((l) => renderCarteLot(l)).join('')}</div>
    </section>` : ''}`;

  zone.querySelector('.galerie__miniatures')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-photo]');
    if (!b) return;
    document.getElementById('photo-principale').src = b.dataset.photo;
    zone.querySelectorAll('.galerie__miniatures button').forEach((x) => x.setAttribute('aria-current', String(x === b)));
  });

  const btnFav = document.getElementById('btn-favori-lot');
  btnFav?.addEventListener('click', () => {
    const actif = basculerFavori(lot.id);
    btnFav.classList.toggle('actif', actif);
    btnFav.setAttribute('aria-pressed', String(actif));
    btnFav.innerHTML = `${icone('coeur', actif ? 'plein' : '')}<span>${actif ? 'Enregistré' : 'Favori'}</span>`;
    afficherMessage(actif ? `${nom} ajouté à vos favoris.` : `${nom} retiré de vos favoris.`, 'info', 2500);
  });

  zone.addEventListener('click', (e) => {
    const bf = e.target.closest('[data-favori]');
    if (!bf) return;
    e.preventDefault();
    e.stopPropagation();
    const actif = basculerFavori(bf.dataset.favori);
    bf.classList.toggle('actif', actif);
    bf.setAttribute('aria-pressed', String(actif));
    bf.innerHTML = icone('coeur', actif ? 'plein' : '');
  });
}
