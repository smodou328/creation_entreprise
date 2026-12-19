// =====================================================================
// AgriConnect — parametres.js                                   (Lot 6)
// Taux et durées (table parametres), grille de tarifs par route et par
// destination, points de retrait, zones couvertes, routes.
// Ces valeurs ne sont jamais écrites en dur dans le JavaScript.
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';
import { esc, formatFCFA, formatNombre } from '../commun/format.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, ouvrirFenetre, pendant } from '../commun/ui.js';

const profil = await exigerRole(['admin']);
afficherLayout(profil);

const d = { parametres: [], tarifs: [], points: [], routes: [] };

async function charger() {
  const [par, tar, pts, rts] = await Promise.all([
    supabase.from('parametres').select('*').order('cle'),
    supabase.from('tarifs').select('*').order('destination').order('zone').order('poids_min_kg'),
    supabase.from('points').select('*').order('type').order('nom'),
    supabase.from('routes').select('*').order('nom')
  ]);
  const erreur = par.error || tar.error || pts.error || rts.error;
  if (erreur) return afficherErreur(erreur);
  Object.assign(d, { parametres: par.data, tarifs: tar.data, points: pts.data, routes: rts.data });
  dessinerParametres();
  dessinerTarifs();
  dessinerPoints();
  dessinerRoutes();
}

const nomRoute = (id) => d.routes.find((r) => r.id === id)?.nom || '—';
const nomPoint = (id) => d.points.find((p) => p.id === id)?.nom || '—';

// --------------------------------------------------------- Taux et durées
function dessinerParametres() {
  const zone = document.getElementById('zone-parametres');
  zone.innerHTML = `<div class="tableau-conteneur"><table><thead><tr><th>Paramètre</th><th>Valeur</th></tr></thead><tbody>
    ${d.parametres.map((p) => `<tr><td>${esc(p.description || p.cle)}<br><span class="petit texte-doux">${esc(p.cle)}</span></td>
      <td><form class="parametre-valeur" data-cle="${esc(p.cle)}"><label class="sr-only" for="p-${esc(p.cle)}">${esc(p.description)}</label>
        <input id="p-${esc(p.cle)}" type="number" step="any" min="0" value="${esc(p.valeur)}" required>
        <button class="btn btn--secondaire btn--petit" type="submit">Enregistrer</button></form></td></tr>`).join('')}
  </tbody></table></div>`;
}

document.getElementById('zone-parametres').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target.closest('form[data-cle]');
  const valeur = Number(form.querySelector('input').value);
  if (!(valeur >= 0)) return afficherMessage('Valeur invalide.', 'erreur');
  if (form.dataset.cle.startsWith('taux_') && valeur >= 1) return afficherMessage('Un taux s’écrit en décimal : 0,10 pour 10 %.', 'erreur');
  await pendant(e.submitter, async () => {
    const { error } = await supabase.from('parametres').update({ valeur }).eq('cle', form.dataset.cle);
    if (error) return afficherErreur(error);
    afficherMessage('Paramètre enregistré.', 'succes');
  }, '…');
});

// ------------------------------------------------------- Grille de tarifs
function dessinerTarifs() {
  const zone = document.getElementById('zone-tarifs');
  const zones = [...new Set(d.tarifs.filter((t) => t.destination === 'domicile').map((t) => t.zone))].sort();
  zone.innerHTML = `
    <p class="petit"><strong>Zones couvertes (livraison à domicile) :</strong> <span class="zones">${zones.map((z) => `<span class="badge badge--info">${esc(z)}</span>`).join(' ') || 'aucune'}</span></p>
    ${d.tarifs.length ? `<div class="tableau-conteneur"><table><thead><tr><th>Route</th><th>Destination</th><th class="nombre">Poids</th><th class="nombre">Prix</th><th></th></tr></thead><tbody>
    ${d.tarifs.map((t) => `<tr><td>${esc(nomRoute(t.route_id))}</td>
      <td>${t.destination === 'domicile' ? `Domicile — ${esc(t.zone)}` : esc(nomPoint(t.point_retrait_id))}</td>
      <td class="nombre">${formatNombre(t.poids_min_kg)} – ${formatNombre(t.poids_max_kg)} kg</td>
      <td class="nombre"><form class="parametre-valeur" data-tarif="${t.id}" style="justify-content:flex-end">
        <label class="sr-only" for="t-${t.id}">Prix</label><input id="t-${t.id}" type="number" min="1" step="100" value="${t.prix}" required>
        <button class="btn btn--secondaire btn--petit" type="submit">OK</button></form></td>
      <td><button class="btn btn--texte btn--petit" type="button" data-supprimer="${t.id}">Supprimer</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="texte-doux">Aucun tarif.</p>'}`;

  document.getElementById('ajout-tarif').innerHTML = `
    <h3>Ajouter une ligne à la grille</h3>
    <form class="formulaire" id="form-tarif" novalidate>
      <div class="ligne-champs">
        <div class="champ"><label for="t-route">Route</label><select id="t-route">${d.routes.map((r) => `<option value="${r.id}">${esc(r.nom)}</option>`).join('')}</select></div>
        <div class="champ"><label for="t-dest">Destination</label><select id="t-dest"><option value="point_retrait">Point de retrait</option><option value="domicile">Domicile (zone)</option></select></div>
      </div>
      <div class="champ" id="t-bloc-point"><label for="t-point">Point de retrait</label><select id="t-point">${d.points.filter((p) => p.type === 'retrait').map((p) => `<option value="${p.id}">${esc(p.nom)}</option>`).join('')}</select></div>
      <div class="champ cache" id="t-bloc-zone"><label for="t-zone">Zone couverte</label><input id="t-zone" type="text" list="t-zones" placeholder="Ex. Dakar Plateau">
        <datalist id="t-zones">${zones.map((z) => `<option value="${esc(z)}">`).join('')}</datalist></div>
      <div class="ligne-champs">
        <div class="champ"><label for="t-min">Poids au-dessus de (kg)</label><input id="t-min" type="number" min="0" value="0"></div>
        <div class="champ"><label for="t-max">Jusqu’à (kg)</label><input id="t-max" type="number" min="1" value="100"></div>
      </div>
      <div class="champ"><label for="t-prix">Prix (FCFA)</label><input id="t-prix" type="number" min="1" step="100" required></div>
      <button class="btn" type="submit">Ajouter</button>
    </form>`;
  const f = document.getElementById('form-tarif');
  f.querySelector('#t-dest').addEventListener('change', (e) => {
    document.getElementById('t-bloc-point').classList.toggle('cache', e.target.value !== 'point_retrait');
    document.getElementById('t-bloc-zone').classList.toggle('cache', e.target.value !== 'domicile');
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const dest = f.querySelector('#t-dest').value;
    const ligne = {
      route_id: f.querySelector('#t-route').value,
      destination: dest,
      point_retrait_id: dest === 'point_retrait' ? f.querySelector('#t-point').value : null,
      zone: dest === 'domicile' ? f.querySelector('#t-zone').value.trim() : null,
      poids_min_kg: Number(f.querySelector('#t-min').value),
      poids_max_kg: Number(f.querySelector('#t-max').value),
      prix: Number(f.querySelector('#t-prix').value)
    };
    if (dest === 'domicile' && !ligne.zone) return afficherMessage('Indiquez la zone couverte.', 'erreur');
    if (!(ligne.poids_max_kg > ligne.poids_min_kg)) return afficherMessage('Le poids maximum doit dépasser le minimum.', 'erreur');
    if (!(ligne.prix > 0)) return afficherMessage('Indiquez le prix.', 'erreur');
    await pendant(e.submitter, async () => {
      const { error } = await supabase.from('tarifs').insert(ligne);
      if (error) return afficherErreur(error);
      afficherMessage(`Tarif ajouté : ${formatFCFA(ligne.prix)}.`, 'succes');
      charger();
    }, 'Ajout…');
  });
}

document.getElementById('zone-tarifs').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target.closest('form[data-tarif]');
  const prix = Number(form.querySelector('input').value);
  if (!(prix > 0)) return afficherMessage('Prix invalide.', 'erreur');
  const { error } = await supabase.from('tarifs').update({ prix }).eq('id', form.dataset.tarif);
  if (error) return afficherErreur(error);
  afficherMessage('Tarif mis à jour.', 'succes');
});
document.getElementById('zone-tarifs').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-supprimer]');
  if (!b) return;
  if (!await confirmer('Les commandes déjà passées gardent leur prix.', { titre: 'Supprimer ce tarif ?', oui: 'Supprimer', danger: true })) return;
  const { error } = await supabase.from('tarifs').delete().eq('id', b.dataset.supprimer);
  if (error) return afficherErreur(error);
  charger();
});

// ---------------------------------------------------------------- Points
function dessinerPoints() {
  const zone = document.getElementById('zone-points');
  if (!d.points.length) etatVide(zone, 'Aucun point.');
  else {
    zone.innerHTML = `<div class="tableau-conteneur"><table><thead><tr><th>Point</th><th>Type</th><th>Lieu</th><th>Route</th><th>Horaires</th><th></th></tr></thead><tbody>
      ${d.points.map((p) => `<tr><td>${esc(p.nom)}</td><td>${p.type === 'relais' ? '<span class="badge badge--succes">Relais</span>' : '<span class="badge badge--info">Retrait</span>'}</td>
        <td>${esc(p.commune)}, ${esc(p.region)}</td><td>${esc(nomRoute(p.route_id))}</td><td>${esc(p.horaires || '—')}</td>
        <td><div class="cellule-actions">
          <button class="btn btn--secondaire btn--petit" type="button" data-action="modifier-point" data-id="${p.id}">Modifier</button>
          <button class="btn btn--danger btn--petit" type="button" data-action="supprimer-point" data-id="${p.id}">Supprimer</button>
        </div></td></tr>`).join('')}
    </tbody></table></div><p class="petit texte-doux">Les points relais se créent à l’inscription de leur responsable.</p>`;
  }
  document.getElementById('ajout-point').innerHTML = `
    <h3>Ajouter un point de retrait</h3>
    <form class="formulaire" id="form-point" novalidate>
      <div class="champ"><label for="pt-nom">Nom</label><input id="pt-nom" type="text" required placeholder="Point de retrait de …"></div>
      <div class="ligne-champs">
        <div class="champ"><label for="pt-commune">Commune</label><input id="pt-commune" type="text" required></div>
        <div class="champ"><label for="pt-region">Région</label><input id="pt-region" type="text" value="Dakar" required></div>
      </div>
      <div class="ligne-champs">
        <div class="champ"><label for="pt-route">Route</label><select id="pt-route">${d.routes.map((r) => `<option value="${r.id}">${esc(r.nom)}</option>`).join('')}</select></div>
        <div class="champ"><label for="pt-horaires">Horaires</label><input id="pt-horaires" type="text" placeholder="Lun–Sam, 7 h – 19 h"></div>
      </div>
      <button class="btn" type="submit">Ajouter</button>
    </form>`;
  document.getElementById('form-point').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const ligne = { type: 'retrait', nom: f.querySelector('#pt-nom').value.trim(), commune: f.querySelector('#pt-commune').value.trim(),
      region: f.querySelector('#pt-region').value.trim(), route_id: f.querySelector('#pt-route').value, horaires: f.querySelector('#pt-horaires').value.trim() };
    if (!ligne.nom || !ligne.commune) return afficherMessage('Indiquez le nom et la commune.', 'erreur');
    await pendant(e.submitter, async () => {
      const { error } = await supabase.from('points').insert(ligne);
      if (error) return afficherErreur(error);
      afficherMessage('Point de retrait ajouté. Pensez à ses tarifs dans la grille.', 'succes');
      charger();
    }, 'Ajout…');
  });
}

// ---------------------------------------------------------------- Routes
document.getElementById('zone-points').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const p = d.points.find((x) => x.id === b.dataset.id);
  if (!p) return;

  if (b.dataset.action === 'modifier-point') {
    const { element, fermer } = ouvrirFenetre(`
      <h2>Modifier le point ${p.type === 'relais' ? 'relais' : 'de retrait'}</h2>
      <form class="formulaire" novalidate>
        <div class="champ"><label for="mp-nom">Nom</label><input id="mp-nom" type="text" value="${esc(p.nom)}" required></div>
        <div class="ligne-champs">
          <div class="champ"><label for="mp-commune">Commune</label><input id="mp-commune" type="text" value="${esc(p.commune)}" required></div>
          <div class="champ"><label for="mp-region">Région</label><input id="mp-region" type="text" value="${esc(p.region)}" required></div>
        </div>
        <div class="ligne-champs">
          <div class="champ"><label for="mp-route">Route</label>
            <select id="mp-route"><option value="">— Aucune —</option>${d.routes.map((r) => `<option value="${r.id}" ${r.id === p.route_id ? 'selected' : ''}>${esc(r.nom)}</option>`).join('')}</select></div>
          <div class="champ"><label for="mp-horaires">Horaires</label><input id="mp-horaires" type="text" value="${esc(p.horaires || '')}" placeholder="Lun–Sam, 7 h – 19 h"></div>
        </div>
        <div class="actions actions--colonne">
          <button class="btn" type="submit">Enregistrer</button>
          <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
        </div>
      </form>`);
    element.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nom = element.querySelector('#mp-nom').value.trim();
      const commune = element.querySelector('#mp-commune').value.trim();
      const region = element.querySelector('#mp-region').value.trim();
      const route_id = element.querySelector('#mp-route').value || null;
      const horaires = element.querySelector('#mp-horaires').value.trim();
      if (!nom || !commune || !region) return afficherMessage('Complétez le nom, la commune et la région.', 'erreur');
      await pendant(ev.submitter, async () => {
        const { error } = await supabase.from('points').update({ nom, commune, region, route_id, horaires }).eq('id', p.id);
        if (error) return afficherErreur(error);
        fermer();
        afficherMessage('Point mis à jour.', 'succes');
        charger();
      }, 'Enregistrement…');
    });
  }

  if (b.dataset.action === 'supprimer-point') {
    if (!await confirmer(`Le point « ${p.nom} » sera supprimé s’il n’est lié à aucune commande, aucun lot et aucun producteur.`,
      { titre: 'Supprimer ce point ?', oui: 'Supprimer', danger: true })) return;
    await pendant(b, async () => {
      const { error } = await supabase.rpc('supprimer_point', { p_point_id: p.id });
      if (error) return afficherErreur(error);
      afficherMessage('Point supprimé.', 'succes');
      charger();
    }, 'Suppression…');
  }
});

function dessinerRoutes() {
  const zone = document.getElementById('zone-routes');
  zone.innerHTML = `<div class="tableau-conteneur"><table><thead><tr><th>Route</th><th>Départ</th><th>Arrivée</th><th>Active</th><th></th></tr></thead><tbody>
    ${d.routes.map((r) => `<tr><td>${esc(r.nom)}</td><td>${esc(r.region_depart)}</td><td>${esc(r.ville_arrivee)}</td>
      <td><label class="case" style="min-height:40px"><input type="checkbox" data-route="${r.id}" ${r.active ? 'checked' : ''}><span>${r.active ? 'Oui' : 'Non'}</span></label></td>
      <td><div class="cellule-actions">
        <button class="btn btn--secondaire btn--petit" type="button" data-action="modifier-route" data-id="${r.id}">Modifier</button>
        <button class="btn btn--danger btn--petit" type="button" data-action="supprimer-route" data-id="${r.id}">Supprimer</button>
      </div></td></tr>`).join('')}
  </tbody></table></div>
  <form class="formulaire carte" id="form-route" style="margin-top:12px" novalidate>
    <h3>Ajouter une route</h3>
    <div class="ligne-champs">
      <div class="champ"><label for="r-depart">Zone de départ</label><input id="r-depart" type="text" required placeholder="Vallée du fleuve"></div>
      <div class="champ"><label for="r-arrivee">Ville d’arrivée</label><input id="r-arrivee" type="text" required placeholder="Dakar"></div>
    </div>
    <button class="btn" type="submit">Ajouter</button>
  </form>`;
}

document.getElementById('zone-routes').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const r = d.routes.find((x) => x.id === b.dataset.id);
  if (!r) return;

  if (b.dataset.action === 'modifier-route') {
    const { element, fermer } = ouvrirFenetre(`
      <h2>Modifier la route</h2>
      <form class="formulaire" novalidate>
        <div class="champ"><label for="mr-nom">Nom de la route</label><input id="mr-nom" type="text" value="${esc(r.nom)}" required></div>
        <div class="ligne-champs">
          <div class="champ"><label for="mr-depart">Zone de départ</label><input id="mr-depart" type="text" value="${esc(r.region_depart)}" required></div>
          <div class="champ"><label for="mr-arrivee">Ville d’arrivée</label><input id="mr-arrivee" type="text" value="${esc(r.ville_arrivee)}" required></div>
        </div>
        <label class="case"><input type="checkbox" id="mr-active" ${r.active ? 'checked' : ''}><span>Route active</span></label>
        <div class="actions actions--colonne">
          <button class="btn" type="submit">Enregistrer</button>
          <button class="btn btn--texte" type="button" data-fermer>Annuler</button>
        </div>
      </form>`);
    element.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nom = element.querySelector('#mr-nom').value.trim();
      const region_depart = element.querySelector('#mr-depart').value.trim();
      const ville_arrivee = element.querySelector('#mr-arrivee').value.trim();
      const active = element.querySelector('#mr-active').checked;
      if (!nom || !region_depart || !ville_arrivee) return afficherMessage('Complétez le nom, le départ et l’arrivée.', 'erreur');
      await pendant(ev.submitter, async () => {
        const { error } = await supabase.from('routes').update({ nom, region_depart, ville_arrivee, active }).eq('id', r.id);
        if (error) return afficherErreur(error);
        fermer();
        afficherMessage('Route mise à jour.', 'succes');
        charger();
      }, 'Enregistrement…');
    });
  }

  if (b.dataset.action === 'supprimer-route') {
    if (!await confirmer(`La route « ${r.nom} » sera supprimée si aucun point, tarif ni livreur n’y est rattaché. Sinon, désactivez-la plutôt.`,
      { titre: 'Supprimer cette route ?', oui: 'Supprimer', danger: true })) return;
    await pendant(b, async () => {
      const { error } = await supabase.rpc('supprimer_route', { p_route_id: r.id });
      if (error) return afficherErreur(error);
      afficherMessage('Route supprimée.', 'succes');
      charger();
    }, 'Suppression…');
  }
});

document.getElementById('zone-routes').addEventListener('change', async (e) => {
  const c = e.target.closest('[data-route]');
  if (!c) return;
  const { error } = await supabase.from('routes').update({ active: c.checked }).eq('id', c.dataset.route);
  if (error) return afficherErreur(error);
  afficherMessage(c.checked ? 'Route activée.' : 'Route désactivée.', 'succes');
  charger();
});
document.getElementById('zone-routes').addEventListener('submit', async (e) => {
  e.preventDefault();
  const depart = document.getElementById('r-depart').value.trim();
  const arrivee = document.getElementById('r-arrivee').value.trim();
  if (!depart || !arrivee) return afficherMessage('Indiquez le départ et l’arrivée.', 'erreur');
  const { error } = await supabase.from('routes').insert({ nom: `${depart} → ${arrivee}`, region_depart: depart, ville_arrivee: arrivee });
  if (error) return afficherErreur(error);
  afficherMessage('Route ajoutée.', 'succes');
  charger();
});

charger();
