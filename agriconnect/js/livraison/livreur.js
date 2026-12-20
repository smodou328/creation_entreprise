// =====================================================================
// AgriConnect — livreur.js                                      (Lot 5)
// Missions de la route du livreur : accepter au tarif de la grille,
// suivi du transport, livraison confirmée par code et photos,
// client absent.
// =====================================================================

import { supabase } from '../commun/config.js';
import { exigerRole } from '../commun/auth.js';
import { afficherLayout, majCompteur } from '../commun/layout.js';
import { esc, formatFCFA, formatQuantite, formatPoids, formatDateHeure, formatTelephone } from '../commun/format.js';
import { icone } from '../commun/icones.js';
import { etatVide, afficherErreur, afficherMessage, confirmer, ouvrirFenetre, activerOnglets, pendant, barreProgression } from '../commun/ui.js';
import { STATUTS_COMMANDE, STATUTS_BON, ETAPES_TRANSPORT, badge, nomProduit } from '../commun/statuts.js';
import { ecouterTempsReel } from '../commun/temps-reel.js';
import { champPhotos, envoyerPhotos } from '../relais/photos.js';
import { demarrerCompteARebours, arreterTousLesComptes } from './compte-a-rebours.js';

const profil = await exigerRole(['livreur']);
afficherLayout(profil);

const liste = document.getElementById('liste-missions');
const EN_COURS = ['devis_envoye', 'payee', 'en_transport'];
let onglet = 'disponibles';
let missions = [];

// Taux de commission (table parametres) pour afficher la part du livreur
const { data: param } = await supabase.from('parametres').select('valeur').eq('cle', 'taux_commission_transport').maybeSingle();
const tauxCommission = Number(param?.valeur ?? 0.1);

const { data: route } = profil.route_id
  ? await supabase.from('routes').select('nom').eq('id', profil.route_id).maybeSingle() : { data: null };
document.getElementById('sous-titre').textContent =
  `Route ${route?.nom || 'non définie'} · capacité ${profil.capacite_kg ? formatPoids(profil.capacite_kg) : 'non précisée'}`;

activerOnglets(document.getElementById('onglets'), (o) => { onglet = o; dessiner(); });
document.getElementById('actualiser').addEventListener('click', (e) => pendant(e.currentTarget, charger, 'Actualisation…'));

async function charger() {
  await supabase.rpc('liberer_expires');
  const [{ data, error }, { data: gains }] = await Promise.all([
    supabase.from('v_missions').select('*').order('created_at', { ascending: false }),
    supabase.from('mouvements').select('montant').eq('type', 'paiement_livreur').eq('beneficiaire_id', profil.id)
  ]);
  if (error) {
    afficherErreur(error);
    return etatVide(liste, 'Impossible de charger les missions.', '', 'alerte');
  }
  missions = data;
  const dispo = data.filter((m) => m.statut === 'en_attente_livreur' && !m.livreur_id);
  const enCours = data.filter((m) => m.livreur_id === profil.id && EN_COURS.includes(m.statut));
  const terminees = data.filter((m) => m.livreur_id === profil.id && !EN_COURS.includes(m.statut));
  document.getElementById('n-disponibles').textContent = dispo.length;
  document.getElementById('n-en_cours').textContent = enCours.length;
  majCompteur('missions', dispo.length);
  const total = (gains || []).reduce((s, g) => s + g.montant, 0);
  document.getElementById('indicateurs').innerHTML = `
    <div class="indicateur indicateur--fort"><div class="indicateur__libelle">Gains cumulés</div><div class="indicateur__valeur">${formatFCFA(total)}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Livraisons effectuées</div><div class="indicateur__valeur">${terminees.filter((m) => ['livree', 'cloturee', 'deposee_point_retrait'].includes(m.statut)).length}</div></div>
    <div class="indicateur"><div class="indicateur__libelle">Ma note</div><div class="indicateur__valeur">${profil.nb_notes ? Number(profil.note_moyenne).toFixed(1).replace('.', ',') + ' / 5' : '—'}</div></div>`;
  dessiner();
}

function lienGpsAdresse(adresse) {
  const m = String(adresse || '').match(/GPS\s*[:(]?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
  if (!m) return '';
  const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${m[1]},${m[2]}`)}`;
  return ` · <a href="${url}" target="_blank" rel="noopener">Itinéraire GPS</a>`;
}

function trajet(m) {
  const destination = m.mode_reception === 'domicile'
    ? `À domicile — ${esc(m.zone)}${m.adresse ? ` : ${esc(m.adresse)}${lienGpsAdresse(m.adresse)}` : ''}`
    : `${esc(m.retrait_nom)}, ${esc(m.retrait_commune)}`;
  return `<div class="mission__trajet">
      ${icone('magasin')}<span><strong>Enlèvement :</strong> ${esc(m.enlevement_nom)}, ${esc(m.enlevement_commune)}</span>
      <span class="trait"></span><span></span>
      ${icone('lieu')}<span><strong>Livraison :</strong> ${destination}</span>
    </div>`;
}

function carte(m) {
  const titre = `<div class="carte__titre"><h3>${esc(nomProduit(m.produit))} · ${formatQuantite(m.quantite, m.unite)}</h3>${badge(STATUTS_COMMANDE, m.statut)}</div>
    <p class="petit texte-doux" style="margin:0">${esc(m.reference)} · ${formatPoids(m.poids_kg)} · ${esc(m.creneau)}</p>
    ${trajet(m)}`;

  if (m.statut === 'en_attente_livreur' && !m.livreur_id) {
    const commission = Math.round(m.tarif_grille * tauxCommission);
    return `<article class="carte carte-mission">${titre}
      <div class="mission__gain"><span>Tarif de la grille ${formatFCFA(m.tarif_grille)}<br><span class="petit texte-doux">commission AgriConnect ${formatFCFA(commission)}</span></span>
        <strong>${formatFCFA(m.tarif_grille - commission)}</strong></div>
      <div class="actions"><button class="btn btn--bloc" type="button" data-action="accepter" data-id="${m.id}">${icone('coche')}J’accepte la mission</button></div>
    </article>`;
  }

  let suite = m.livreur_id === profil.id ? barreProgression(m.statut) : '';
  if (m.statut === 'devis_envoye') {
    suite += `<p class="encadre petit">Devis envoyé au client : en attente de son paiement. <span data-rebours="${esc(m.devis_expire_le)}"></span></p>`;
  } else if (m.statut === 'payee') {
    suite += `<p class="encadre petit">Commande payée. Rendez-vous au point relais <strong>${esc(m.enlevement_nom)}</strong> : il contrôle la marchandise (poids, photos) avant de vous la remettre.<br>Bon d’achat : ${badge(STATUTS_BON, m.bon_statut)}</p>`;
    if (m.code_recu) {
      suite += `<div class="code-recu-client">
        <div><span class="petit texte-doux">Code de retrait envoyé par le client</span><strong class="code-recu-client__val">${esc(m.code_recu)}</strong></div>
        <button class="btn btn--secondaire btn--petit" type="button" data-action="copier-code-recu" data-id="${m.id}">Copier</button>
      </div>`;
    }
  } else if (m.statut === 'en_transport') {
    const bloque = (m.code_essais || 0) >= 5;
    suite += `
      <p class="petit">Client : <strong>${esc(m.client_prenom)}</strong>${m.client_telephone ? ` · <a href="tel:+${esc(m.client_telephone)}">${esc(formatTelephone(m.client_telephone))}</a>` : ''}</p>
      ${m.code_recu ? `<div class="code-recu-client">
        <div><span class="petit texte-doux">Code de retrait reçu du client</span><strong class="code-recu-client__val">${esc(m.code_recu)}</strong></div>
        <button class="btn btn--secondaire btn--petit" type="button" data-action="copier-code-recu" data-id="${m.id}">Copier le code</button>
      </div>` : ''}
      <div class="champ"><span class="libelle">Mettre à jour le suivi</span>
        <div class="etapes-transport">${ETAPES_TRANSPORT.map((etape, i) => `<button class="btn btn--secondaire btn--petit" type="button" data-action="suivi" data-id="${m.id}" data-etape="${i}">${esc(etape)}</button>`).join('')}</div></div>
      ${bloque ? '<p class="encadre encadre--erreur petit">Code bloqué après 5 essais erronés : demandez à AgriConnect de le débloquer.</p>'
        : m.code_essais > 0 ? `<p class="petit texte-doux">Essais de code restants : ${5 - m.code_essais} / 5</p>` : ''}
      <div class="actions">
        <button class="btn" type="button" data-action="livrer" data-id="${m.id}" ${bloque ? 'disabled' : ''}>${icone('cadenas')}Confirmer la livraison</button>
        <button class="btn btn--secondaire" type="button" data-action="absent" data-id="${m.id}">Client absent</button>
      </div>`;
  }
  if (m.montant_livreur && m.livreur_id === profil.id) {
    suite += `<p class="petit texte-doux">Votre part : <strong>${formatFCFA(m.montant_livreur)}</strong>${['livree', 'cloturee', 'deposee_point_retrait', 'remboursee'].includes(m.statut) ? ' — payée' : ' — payée après la confirmation de la livraison'}</p>`;
  }
  return `<article class="carte carte-mission">${titre}${suite}</article>`;
}

function dessiner() {
  arreterTousLesComptes();
  let visibles;
  if (onglet === 'disponibles') visibles = missions.filter((m) => m.statut === 'en_attente_livreur' && !m.livreur_id);
  else if (onglet === 'en_cours') visibles = missions.filter((m) => m.livreur_id === profil.id && EN_COURS.includes(m.statut));
  else visibles = missions.filter((m) => m.livreur_id === profil.id && !EN_COURS.includes(m.statut));
  if (!visibles.length) {
    return etatVide(liste, {
      disponibles: 'Aucune mission en attente sur votre route pour le moment.',
      en_cours: 'Aucune mission en cours.',
      terminees: 'Aucune mission terminée.'
    }[onglet], '', 'camion');
  }
  liste.innerHTML = `<div class="grille-missions">${visibles.map(carte).join('')}</div>`;
  liste.querySelectorAll('[data-rebours]').forEach((el) => demarrerCompteARebours(el, el.dataset.rebours, { prefixe: 'Expire dans' }));
}

// Formulaire avec photo(s) : appelle action({ code, fichiers, bouton, fermer }) à chaque envoi
function fenetrePhotos({ titre, texte, champCode = false, codeRecu = '', bouton }, action) {
  const { element, fermer } = ouvrirFenetre(`
    <h2>${esc(titre)}</h2><p class="petit texte-doux">${esc(texte)}</p>
    <form class="formulaire">
      ${champCode ? `<div class="champ"><label for="code">Code de retrait du client (6 chiffres)</label>
        <input id="code" class="saisie-code" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required>
        ${codeRecu ? `<p class="aide" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span>Code reçu : <strong>${esc(codeRecu)}</strong></span><button class="btn btn--texte btn--petit" type="button" id="coller-code-recu" style="min-height:32px;padding:0 8px">Coller le code</button></p>` : ''}</div>` : ''}
      <div class="champ"><span class="libelle">Photo${champCode ? ' de la livraison' : ' du dépôt'}</span><div id="zone-photos"></div></div>
      <div class="actions actions--colonne"><button class="btn" type="submit">${esc(bouton)}</button>
        <button class="btn btn--texte" type="button" data-fermer>Annuler</button></div>
    </form>`);
  element.querySelector('#coller-code-recu')?.addEventListener('click', () => {
    const inp = element.querySelector('#code');
    if (inp) { inp.value = codeRecu; inp.focus(); }
  });
  const photos = champPhotos(element.querySelector('#zone-photos'), { libelle: 'Prendre une photo', max: 2, id: 'photos-l' });
  element.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = element.querySelector('#code')?.value.trim();
    if (champCode && !/^\d{6}$/.test(code)) return afficherMessage('Le code contient 6 chiffres.', 'erreur');
    if (!photos.fichiers().length) return afficherMessage('Ajoutez au moins une photo.', 'erreur');
    action({ code, fichiers: photos.fichiers(), bouton: e.submitter, fermer });
  });
}

liste.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const m = missions.find((x) => x.id === b.dataset.id);
  if (!m) return;

  if (b.dataset.action === 'accepter') {
    if (!await confirmer(`Enlèvement à ${m.enlevement_commune}, ${m.creneau}. Le premier livreur qui accepte est retenu.`,
      { titre: 'Accepter cette mission ?', oui: 'J’accepte' })) return;
    await pendant(b, async () => {
      const { error } = await supabase.rpc('accepter_mission', { p_commande_id: m.id });
      if (error) { afficherErreur(error); return charger(); }
      afficherMessage('Mission acceptée : le devis est envoyé au client.', 'succes');
      onglet = 'en_cours';
      document.querySelectorAll('#onglets [data-onglet]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.onglet === 'en_cours')));
      charger();
    }, 'Acceptation…');
  }

  if (b.dataset.action === 'suivi') {
    const { error } = await supabase.rpc('ajouter_suivi', { p_commande_id: m.id, p_etape: ETAPES_TRANSPORT[Number(b.dataset.etape)] });
    if (error) return afficherErreur(error);
    afficherMessage('Suivi mis à jour : le client le voit.', 'succes');
  }

  if (b.dataset.action === 'copier-code-recu') {
    if (!m.code_recu) return;
    try {
      await navigator.clipboard.writeText(m.code_recu);
      afficherMessage(`Code ${m.code_recu} copié : cliquez sur « Confirmer la livraison » pour le saisir.`, 'succes');
    } catch {
      afficherMessage(`Code du client : ${m.code_recu}`, 'info');
    }
  }

  if (b.dataset.action === 'livrer') {
    fenetrePhotos({ titre: 'Confirmer la livraison', texte: 'Saisissez le code du client, puis photographiez la marchandise livrée.', champCode: true, codeRecu: m.code_recu || '', bouton: 'Confirmer la livraison' },
      (r) => pendant(r.bouton, async () => {
        try {
          const chemins = await envoyerPhotos(r.fichiers, 'livraisons', m.id);
          const { data, error } = await supabase.rpc('confirmer_livraison', { p_commande_id: m.id, p_code: r.code, p_photos: chemins });
          if (error) throw error;
          if (!data.ok) return afficherMessage(data.message, 'erreur', 7000);
          r.fermer();
          afficherMessage('Livraison confirmée : votre rémunération est créditée.', 'succes');
          charger();
        } catch (err) { afficherErreur(err); }
      }, 'Vérification…'));
  }

  if (b.dataset.action === 'absent') {
    fenetrePhotos({ titre: 'Client absent', texte: 'Déposez la marchandise au point de retrait et photographiez le dépôt. Le client n’est pas remboursé.', bouton: 'Déclarer le dépôt' },
      (r) => pendant(r.bouton, async () => {
        try {
          const chemins = await envoyerPhotos(r.fichiers, 'livraisons', m.id);
          const { error } = await supabase.rpc('declarer_client_absent', { p_commande_id: m.id, p_photos: chemins });
          if (error) throw error;
          r.fermer();
          afficherMessage('Dépôt au point de retrait enregistré.', 'succes');
          charger();
        } catch (err) { afficherErreur(err); }
      }, 'Envoi…'));
  }
});

charger();
ecouterTempsReel('livreur-missions', ['commandes', 'bons_achat', 'suivis'], charger);
