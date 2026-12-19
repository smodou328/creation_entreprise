// =====================================================================
// AgriConnect — commander.js                                    (Lot 4)
// Commande : quantité limitée au disponible, point de retrait ou adresse
// (zone couverte, validée avant le paiement), créneau.
// La base réserve la quantité (fonction creer_commande).
// =====================================================================

import { lien, RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatPoids } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, pendant } from '../commun/ui.js';
import { nomProduit, imageProduit, creneauxProposes } from '../commun/statuts.js';
import { urlPhoto } from '../relais/photos.js';

const profil = await exigerRole(['client']);
afficherLayout(profil);

const zone = document.getElementById('zone-commande');
const idLot = new URLSearchParams(location.search).get('lot');
document.getElementById('retour').innerHTML = `${icone('gauche')}Retour au lot`;
document.getElementById('retour').href = idLot ? `${RACINE}lot.html?id=${encodeURIComponent(idLot)}` : lien('/catalogue.html');

const { data: lot } = idLot ? await supabase.from('v_catalogue').select('*').eq('id', idLot).maybeSingle() : { data: null };
if (!lot) {
  etatVide(zone, 'Ce lot n’est plus disponible.', `<a class="btn" href="${RACINE}catalogue.html">Voir le catalogue</a>`);
} else {
  const [{ data: retraits }, { data: tarifsDomicile }] = await Promise.all([
    supabase.from('points').select('id, nom, commune, horaires').eq('type', 'retrait').eq('route_id', lot.route_id).order('nom'),
    supabase.from('tarifs').select('zone').eq('route_id', lot.route_id).eq('destination', 'domicile')
  ]);
  const zones = [...new Set((tarifsDomicile || []).map((t) => t.zone))].sort();
  const nom = nomProduit(lot.produit);
  const unite = lot.unite === 'kg' ? 'kg' : 'sac';

  const photoBrute = lot.photos?.[0];
  const srcPhoto = (!photoBrute || photoBrute.startsWith('/img/produits/')) ? imageProduit(lot.produit) : urlPhoto(photoBrute);
  const secoursPhoto = imageProduit(lot.produit);

  zone.innerHTML = `
    <h1>Commander</h1>
    <form id="form-commande" class="formulaire" novalidate>
      <div class="grille-2 grille-2--large">
        <div class="carte formulaire">
          <div class="champ">
            <label for="quantite">Quantité (${unite === 'kg' ? 'en kg' : 'en sacs'})</label>
            <div class="quantite">
              <button type="button" data-pas="-1" aria-label="Moins">−</button>
              <input id="quantite" type="number" inputmode="numeric" min="1" max="${lot.quantite_disponible}" value="${Math.min(unite === 'kg' ? 50 : 1, lot.quantite_disponible)}">
              <button type="button" data-pas="1" aria-label="Plus">+</button>
            </div>
            <p class="aide" id="aide-quantite"></p>
          </div>

          <fieldset class="champ">
            <legend>Réception</legend>
            <div class="tuiles">
              <label class="tuile"><input type="radio" name="mode" value="point_retrait" checked>${icone('magasin')}<span>Point de retrait</span><small>par défaut</small></label>
              <label class="tuile" ${zones.length ? '' : 'aria-disabled="true"'}><input type="radio" name="mode" value="domicile" ${zones.length ? '' : 'disabled'}>${icone('accueil')}<span>À mon adresse</span><small>${zones.length ? 'zones couvertes' : 'pas encore disponible'}</small></label>
            </div>
          </fieldset>

          <div id="bloc-retrait" class="champ">
            <label for="point_retrait">Point de retrait</label>
            <select id="point_retrait">${(retraits || []).map((p) => `<option value="${p.id}">${esc(p.nom)} — ${esc(p.commune)}${p.horaires ? ` (${esc(p.horaires)})` : ''}</option>`).join('')}</select>
          </div>

          <div id="bloc-domicile" class="cache formulaire">
            <fieldset class="champ">
              <legend>Comment indiquer votre adresse ?</legend>
              <div class="tuiles">
                <label class="tuile"><input type="radio" name="mode_adresse" value="gps" checked>${icone('lieu')}<span>Position GPS</span><small>détection auto</small></label>
                <label class="tuile"><input type="radio" name="mode_adresse" value="manuel">${icone('accueil')}<span>Saisir l’adresse</span><small>zone + quartier</small></label>
              </div>
            </fieldset>
            <div id="bloc-gps" class="formulaire">
              <div class="carte" style="background:var(--color-agri-vert-tres-pale)">
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
                  <strong>Localisation GPS de livraison</strong>
                  <button class="btn btn--secondaire btn--petit" type="button" id="btn-gps">${icone('lieu')}Actualiser ma position</button>
                </div>
                <div id="resultat-gps" class="petit texte-doux">Activation du GPS pour détecter votre adresse et vérifier la grille tarifaire…</div>
              </div>
              <div id="bloc-repere" class="champ cache">
                <label for="repere">Repère pour le livreur (facultatif)</label>
                <input id="repere" type="text" placeholder="Ex. bâtiment bleu, en face de la pharmacie">
              </div>
            </div>
            <div id="bloc-secours" class="cache formulaire">
              <div class="champ"><label for="zone">Zone couverte (grille tarifaire)</label>
                <select id="zone">${zones.map((z) => `<option value="${esc(z)}">${esc(z)}</option>`).join('')}</select></div>
              <div class="champ"><label for="adresse">Adresse de livraison</label>
                <textarea id="adresse" placeholder="Quartier, rue, repère (ex. en face de la pharmacie)"></textarea></div>
            </div>
            <div id="verif-grille" class="cache"></div>
            <label class="case" id="case-adresse-ok"><input type="checkbox" id="adresse-ok"><span>Je confirme que cette adresse est exacte et accessible au livreur</span></label>
          </div>

          <div class="champ"><label for="creneau">Créneau de réception</label>
            <select id="creneau">${creneauxProposes().map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
        </div>

        <div class="formulaire">
          <div class="carte resume-lot">
            <img src="${esc(srcPhoto)}" onerror="this.onerror=null;this.src='${esc(secoursPhoto)}'" alt="${esc(nom)}">
            <div><h2>${esc(nom)}</h2><p class="prix">${formatFCFA(lot.prix_vente_unitaire)} <span class="petit texte-doux">/ ${unite}</span></p>
              <p class="petit texte-doux">${formatQuantite(lot.quantite_disponible, lot.unite)} disponible(s) · ${esc(lot.point_relais_commune)}</p></div>
          </div>

          <div class="carte">
            <h2>Estimation</h2>
            <ul class="recap" id="recap"></ul>
            <p class="petit texte-doux" style="margin-top:8px">Le prix du transport est confirmé dans le devis, après l’acceptation d’un livreur. Vous payez ensuite par Wave ou Orange Money, avant tout achat au producteur.</p>
          </div>

          <button class="btn btn--accent btn--bloc" type="submit">Commander</button>
        </div>
      </div>
    </form>`;

  const form = document.getElementById('form-commande');
  const champQ = document.getElementById('quantite');
  const recap = document.getElementById('recap');
  const btnGps = document.getElementById('btn-gps');
  const resultatGps = document.getElementById('resultat-gps');
  const verifGrille = document.getElementById('verif-grille');
  const blocGps = document.getElementById('bloc-gps');
  const blocRepere = document.getElementById('bloc-repere');
  const blocSecours = document.getElementById('bloc-secours');
  const selZone = document.getElementById('zone');
  const champAdresse = document.getElementById('adresse');

  const mode = () => form.querySelector('input[name="mode"]:checked').value;
  const modeAdresse = () => form.querySelector('input[name="mode_adresse"]:checked')?.value || 'gps';
  const quantite = () => Math.max(1, Math.min(lot.quantite_disponible, Math.floor(Number(champQ.value) || 1)));
  const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // Centres approximatifs des principales communes (km) pour vérifier la couverture GPS
  const CENTRES_ZONES = {
    'dakar plateau': [14.6697, -17.4380],
    'plateau': [14.6697, -17.4380],
    'dakar': [14.6928, -17.4467],
    'pikine': [14.7549, -17.3907],
    'parcelles assainies': [14.7645, -17.4412],
    'guediawaye': [14.7761, -17.3956],
    'rufisque': [14.7167, -17.2733],
    'keur massar': [14.7833, -17.3167],
    'almadies': [14.7450, -17.5100],
    'grand dakar': [14.7050, -17.4520],
    'thies': [14.7910, -17.9356],
    'mboro': [15.1400, -16.8900]
  };
  function distanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  const etatGps = {
    adresseGps: '',
    zoneDetectee: '',
    horsZone: false,
    prixTransport: null,
    dejaTente: false
  };

  function zoneActive() {
    return modeAdresse() === 'manuel' ? selZone.value : etatGps.zoneDetectee;
  }

  function synchroniserModeAdresse() {
    const estManuel = modeAdresse() === 'manuel';
    blocGps.classList.toggle('cache', estManuel);
    blocSecours.classList.toggle('cache', !estManuel);
    if (!estManuel) blocRepere.classList.toggle('cache', !etatGps.adresseGps || etatGps.horsZone);
  }

  function afficherVerifGrille(prix, poids) {
    if (mode() !== 'domicile') return;
    const estManuel = modeAdresse() === 'manuel';
    const z = zoneActive();
    verifGrille.classList.remove('cache');
    if (etatGps.horsZone && !estManuel) {
      verifGrille.className = 'encadre encadre--erreur petit';
      verifGrille.innerHTML = `<strong>Adresse hors grille tarifaire à domicile</strong><br>
        Zones couvertes sur cette route : ${zones.map(esc).join(', ')}.
        <div class="actions" style="margin-top:8px">
          <button class="btn btn--secondaire btn--petit" type="button" data-passer-retrait>Choisir un point de retrait</button>
          <button class="btn btn--texte btn--petit" type="button" data-activer-secours>Saisir une autre adresse</button>
        </div>`;
      return;
    }
    if (!z) {
      verifGrille.className = 'encadre petit';
      verifGrille.innerHTML = estManuel
        ? 'Choisissez une zone couverte pour vérifier le tarif de la grille.'
        : 'En attente de localisation GPS pour vérifier le tarif de livraison…';
      return;
    }
    if (prix) {
      verifGrille.className = 'encadre petit';
      verifGrille.innerHTML = `<strong>Grille tarifaire vérifiée :</strong> zone <strong>${esc(z)}</strong> couverte · transport <strong>${formatFCFA(prix)}</strong> pour ${formatPoids(poids)}.`;
    } else {
      verifGrille.className = 'encadre encadre--erreur petit';
      verifGrille.innerHTML = `<strong>Aucun tarif dans la grille pour ${formatPoids(poids)}</strong> dans la zone <strong>${esc(z)}</strong>. Réduisez la quantité ou choisissez un point de retrait.
        <div class="actions" style="margin-top:8px"><button class="btn btn--secondaire btn--petit" type="button" data-passer-retrait>Passer au point de retrait</button></div>`;
    }
  }

  let minuterie;
  async function majEstimation() {
    const q = quantite();
    const poids = q * lot.poids_unitaire_kg;
    document.getElementById('aide-quantite').textContent = `${formatPoids(poids)} au total · ${lot.quantite_disponible} au maximum`;
    const produits = q * lot.prix_vente_unitaire;
    recap.innerHTML = `<li><span>Produits (${formatQuantite(q, lot.unite)})</span><strong>${formatFCFA(produits)}</strong></li>
      <li><span>Transport estimé</span><strong id="transport">…</strong></li>
      <li class="total"><span>Total livré estimé</span><span id="total">…</span></li>`;
    clearTimeout(minuterie);
    minuterie = setTimeout(async () => {
      const estDomicile = mode() === 'domicile';
      const z = zoneActive();
      if (estDomicile && !z) {
        etatGps.prixTransport = null;
        document.getElementById('transport').textContent = etatGps.horsZone ? 'zone non couverte' : 'en attente du GPS';
        document.getElementById('total').textContent = formatFCFA(produits) + ' + transport';
        afficherVerifGrille(null, poids);
        return;
      }
      const { data: prix } = await supabase.rpc('estimer_transport', {
        p_lot_id: lot.id, p_quantite: q,
        p_point_retrait_id: estDomicile ? null : document.getElementById('point_retrait').value || null,
        p_zone: estDomicile ? z : null
      });
      etatGps.prixTransport = prix || null;
      document.getElementById('transport').textContent = prix ? formatFCFA(prix) : 'aucun tarif pour ce poids';
      document.getElementById('total').textContent = prix ? formatFCFA(produits + prix) : formatFCFA(produits) + ' + transport';
      if (estDomicile) afficherVerifGrille(prix, poids);
    }, 150);
  }

  function associerZoneGrille(lat, lon, texteAdresse) {
    const norm = sansAccent(texteAdresse);
    // 1. Correspondance directe sur le nom de la zone (retourné par le géocodage)
    const parNom = zones.find((z) => {
      const nz = sansAccent(z);
      return norm.includes(nz) || nz.split(/\s+/).every((mot) => mot.length <= 2 || norm.includes(mot));
    });
    if (parNom) return parNom;

    // 2. Proximité géographique (<= 8 km) avec les zones connues de la grille
    let meilleure = null;
    let distMin = 8;
    for (const z of zones) {
      const centre = CENTRES_ZONES[sansAccent(z)];
      if (!centre) continue;
      const d = distanceKm(lat, lon, centre[0], centre[1]);
      if (d <= distMin) { distMin = d; meilleure = z; }
    }
    return meilleure;
  }

  function lancerLocalisationGps() {
    etatGps.dejaTente = true;
    form.querySelector('input[name="mode_adresse"][value="gps"]').checked = true;
    synchroniserModeAdresse();
    if (!('geolocation' in navigator)) {
      resultatGps.innerHTML = 'GPS non pris en charge par cet appareil. <button class="btn btn--texte btn--petit" type="button" data-activer-secours style="padding:0;min-height:auto">Saisir manuellement</button>';
      return afficherMessage('La géolocalisation GPS n’est pas disponible sur cet appareil.', 'erreur');
    }
    resultatGps.textContent = 'Recherche de votre position GPS…';
    pendant(btnGps, async () => {
      try {
        const pos = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true, timeout: 12000, maximumAge: 60000
          });
        });
        const latNum = pos.coords.latitude;
        const lonNum = pos.coords.longitude;
        const lat = latNum.toFixed(5);
        const lon = lonNum.toFixed(5);
        const precision = Math.round(pos.coords.accuracy || 0);

        let libelle = '';
        let texteComplet = '';
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 5000);
          const rep = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=fr`,
            { signal: ctrl.signal }
          );
          clearTimeout(t);
          if (rep.ok) {
            const info = await rep.json();
            const a = info.address || {};
            const morceaux = [a.road, a.neighbourhood || a.suburb || a.city_district, a.city || a.town || a.village].filter(Boolean);
            libelle = [...new Set(morceaux)].join(', ') || info.display_name || '';
            texteComplet = `${libelle} ${info.display_name || ''}`;
          }
        } catch {
          // Service d'adresse indisponible : on utilise les coordonnées GPS
        }

        etatGps.adresseGps = libelle ? `${libelle} (GPS : ${lat}, ${lon})` : `Position GPS (${lat}, ${lon})`;
        const zoneTrouvee = associerZoneGrille(latNum, lonNum, texteComplet);
        etatGps.zoneDetectee = zoneTrouvee || '';
        etatGps.horsZone = !zoneTrouvee;

        const lienMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lon}`)}`;
        resultatGps.innerHTML = `<strong>${esc(libelle || `Position GPS (${lat}, ${lon})`)}</strong><br>
          <span>GPS : ${lat}, ${lon}${precision ? ` (±${precision} m)` : ''} · <a href="${lienMaps}" target="_blank" rel="noopener">Voir sur la carte</a></span>`;
        blocRepere.classList.toggle('cache', etatGps.horsZone);
        if (zoneTrouvee) selZone.value = zoneTrouvee;
        majEstimation();
        if (zoneTrouvee) afficherMessage(`Position GPS détectée (${zoneTrouvee}) : tarif vérifié.`, 'succes');
        else afficherMessage('Votre position GPS est en dehors des zones couvertes à domicile.', 'erreur', 6000);
      } catch (err) {
        etatGps.adresseGps = '';
        etatGps.zoneDetectee = '';
        etatGps.horsZone = false;
        const msg = err?.code === 1
          ? 'Accès GPS refusé : autorisez la localisation dans votre navigateur.'
          : err?.code === 3
            ? 'Délai GPS dépassé : vérifiez que le GPS de votre téléphone est activé.'
            : 'Position GPS indisponible : activez la localisation de votre téléphone.';
        resultatGps.innerHTML = `<span style="color:var(--color-agri-erreur)">${esc(msg)}</span>
          <div class="actions" style="margin-top:8px">
            <button class="btn btn--secondaire btn--petit" type="button" data-passer-retrait>Choisir un point de retrait</button>
            <button class="btn btn--texte btn--petit" type="button" data-activer-secours>Saisir une adresse couverte</button>
          </div>`;
        majEstimation();
        afficherMessage(msg, 'erreur', 6000);
      }
    }, 'Localisation…');
  }

  form.querySelector('.quantite').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pas]');
    if (!b) return;
    const pas = unite === 'kg' ? 10 : 1;
    champQ.value = Math.max(1, Math.min(lot.quantite_disponible, quantite() + Number(b.dataset.pas) * pas));
    majEstimation();
  });
  form.addEventListener('input', majEstimation);
  form.addEventListener('change', (e) => {
    const estDomicile = mode() === 'domicile';
    document.getElementById('bloc-retrait').classList.toggle('cache', estDomicile);
    document.getElementById('bloc-domicile').classList.toggle('cache', !estDomicile);
    if (estDomicile) {
      synchroniserModeAdresse();
      if ((e.target.name === 'mode' || e.target.name === 'mode_adresse') && modeAdresse() === 'gps' && !etatGps.dejaTente) {
        lancerLocalisationGps();
      }
    }
    majEstimation();
  });
  btnGps?.addEventListener('click', lancerLocalisationGps);
  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-passer-retrait]')) {
      form.querySelector('input[name="mode"][value="point_retrait"]').checked = true;
      document.getElementById('bloc-retrait').classList.remove('cache');
      document.getElementById('bloc-domicile').classList.add('cache');
      majEstimation();
    }
    if (e.target.closest('[data-activer-secours]')) {
      form.querySelector('input[name="mode_adresse"][value="manuel"]').checked = true;
      synchroniserModeAdresse();
      if (!selZone.value && zones.length) selZone.value = zones[0];
      if (!champAdresse.value.trim() && etatGps.adresseGps) champAdresse.value = etatGps.adresseGps;
      majEstimation();
    }
  });

  majEstimation();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = Number(champQ.value);
    if (!Number.isInteger(q) || q < 1) return afficherMessage('La quantité doit être un nombre entier supérieur à 0.', 'erreur');
    if (q > lot.quantite_disponible) return afficherMessage(`Quantité trop élevée : ${lot.quantite_disponible} au maximum.`, 'erreur');
    const m = mode();
    let zoneFinale = null;
    let adresseFinale = null;
    if (m === 'domicile') {
      const estManuel = modeAdresse() === 'manuel';
      zoneFinale = zoneActive();
      const repere = document.getElementById('repere')?.value.trim();
      adresseFinale = estManuel
        ? champAdresse.value.trim()
        : (etatGps.adresseGps ? (repere ? `${etatGps.adresseGps} — Repère : ${repere}` : etatGps.adresseGps) : '');
      if (!adresseFinale) return afficherMessage(estManuel ? 'Indiquez votre adresse de livraison.' : 'Activez le GPS ou choisissez « Saisir l’adresse ».', 'erreur');
      if (!zoneFinale) return afficherMessage('Cette adresse est hors zone couverte par la grille tarifaire à domicile.', 'erreur');
      if (!etatGps.prixTransport) return afficherMessage('Aucun tarif dans la grille pour ce poids dans cette zone : réduisez la quantité ou choisissez un point de retrait.', 'erreur');
      if (!document.getElementById('adresse-ok').checked) return afficherMessage('Confirmez que cette adresse est exacte et accessible.', 'erreur');
    }
    const bouton = e.submitter;
    bouton.disabled = true;
    bouton.textContent = 'Réservation…';
    const { data: idCommande, error } = await supabase.rpc('creer_commande', {
      p_lot_id: lot.id,
      p_quantite: q,
      p_mode_reception: m,
      p_point_retrait_id: m === 'point_retrait' ? document.getElementById('point_retrait').value : null,
      p_zone: zoneFinale,
      p_adresse: adresseFinale,
      p_creneau: document.getElementById('creneau').value
    });
    if (error) {
      bouton.disabled = false;
      bouton.textContent = 'Commander';
      return afficherErreur(error);
    }
    location.href = `${RACINE}commandes.html?commande=${encodeURIComponent(idCommande)}&nouvelle=1`;
  });
}
