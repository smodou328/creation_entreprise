// =====================================================================
// AgriConnect — notifications.js
// Cloche de notifications en direct dans l'en-tête des comptes connectés.
// Charge les alertes propres au rôle connecté (RLS respectée).
// =====================================================================

import { lien } from './chemins.js';
import { supabase } from './config.js';
import { esc, formatFCFA, formatQuantite } from './format.js';
import { icone } from './icones.js';
import { nomProduit } from './statuts.js';
import { t } from './langue.js';

async function chargerItems(profil) {
  if (!profil) return [];
  const items = [];
  try {
    if (profil.role === 'client') {
      const [{ data }, resDem] = await Promise.all([
        supabase.from('v_commandes_client')
          .select('id, reference, produit, statut, notee, total_livre')
          .in('statut', ['devis_envoye', 'livree', 'deposee_point_retrait'])
          .order('created_at', { ascending: false })
          .limit(12),
        supabase.from('v_demandes_produits')
          .select('id, produit, lot_id, reponse_relais, statut')
          .eq('statut', 'disponible')
          .order('updated_at', { ascending: false })
          .limit(10)
      ]);
      for (const d of (resDem?.error ? [] : (resDem?.data || []))) {
        items.push({
          icone: 'verifie',
          ton: 'vert',
          titre: `Produit trouvé : ${nomProduit(d.produit)} disponible !`,
          detail: d.reponse_relais || 'Publié au catalogue — commandez dès maintenant',
          href: d.lot_id ? `${lien('/lot.html')}?id=${encodeURIComponent(d.lot_id)}` : `${lien('/commandes.html')}?onglet=demandes`
        });
      }
      for (const c of (data || [])) {
        if (c.statut === 'devis_envoye') {
          items.push({
            icone: 'portefeuille',
            ton: 'accent',
            titre: `Devis prêt à payer · ${formatFCFA(c.total_livre)}`,
            detail: `${nomProduit(c.produit)} (${c.reference})`,
            href: `${lien('/commandes.html')}?commande=${encodeURIComponent(c.id)}`
          });
        } else if (c.statut === 'deposee_point_retrait') {
          items.push({
            icone: 'lieu',
            ton: 'accent',
            titre: 'Commande déposée au point de retrait',
            detail: `${nomProduit(c.produit)} (${c.reference})`,
            href: `${lien('/commandes.html')}?commande=${encodeURIComponent(c.id)}`
          });
        } else if (c.statut === 'livree' && !c.notee) {
          items.push({
            icone: 'etoile',
            ton: 'vert',
            titre: 'Livraison reçue : donnez votre avis',
            detail: `${nomProduit(c.produit)} (${c.reference})`,
            href: `${lien('/commandes.html')}?commande=${encodeURIComponent(c.id)}`
          });
        }
      }
    } else if (profil.role === 'producteur') {
      const { data: fiche } = await supabase.from('producteurs').select('id').eq('profil_id', profil.id).maybeSingle();
      if (fiche) {
        const [{ data: bons }, { data: lots }, resDem] = await Promise.all([
          supabase.from('bons_achat').select('id, quantite, created_at').eq('producteur_id', fiche.id).eq('statut', 'emis').limit(10),
          supabase.from('lots').select('id, produit').eq('producteur_id', fiche.id).eq('statut', 'declare').limit(10),
          supabase.from('v_demandes_produits').select('id, produit, quantite, unite, zone').in('statut', ['ouverte', 'en_recherche']).order('created_at', { ascending: false }).limit(10)
        ]);
        for (const d of (resDem?.error ? [] : (resDem?.data || []))) {
          items.push({
            icone: 'recherche',
            ton: 'accent',
            titre: `Produit demandé : ${nomProduit(d.produit)} (${formatQuantite(d.quantite, d.unite)})`,
            detail: `${d.zone ? `Zone : ${d.zone} — ` : ''}Vous l’avez ? Déclarez un lot !`,
            href: `${lien('/producteur.html')}?onglet=demandes`
          });
        }
        for (const b of (bons || [])) {
          items.push({
            icone: 'portefeuille',
            ton: 'accent',
            titre: 'Bon d’achat à confirmer',
            detail: `${b.quantite} unité(s) vendues — confirmez votre disponibilité`,
            href: lien('/producteur.html')
          });
        }
        for (const l of (lots || [])) {
          items.push({
            icone: 'verifie',
            ton: 'vert',
            titre: 'Déclaration en attente de contrôle',
            detail: `${nomProduit(l.produit)} — vérification par votre point relais`,
            href: lien('/producteur.html')
          });
        }
      }
    } else if (profil.role === 'point_relais') {
      const { data: point } = await supabase.from('points').select('id').eq('responsable_id', profil.id).eq('type', 'relais').maybeSingle();
      if (point) {
        const [{ data: decls }, { data: bons }, resDem] = await Promise.all([
          supabase.from('lots').select('id, produit').eq('point_relais_id', point.id).eq('statut', 'declare').limit(10),
          supabase.from('v_enlevements').select('reference, produit, bon_statut, commande_statut').limit(20),
          supabase.from('v_demandes_produits').select('id, produit, quantite, unite, zone').eq('statut', 'ouverte').order('created_at', { ascending: false }).limit(10)
        ]);
        for (const d of (resDem?.error ? [] : (resDem?.data || []))) {
          items.push({
            icone: 'recherche',
            ton: 'accent',
            titre: `Demande client : ${nomProduit(d.produit)} (${formatQuantite(d.quantite, d.unite)})`,
            detail: `${d.zone ? `Zone : ${d.zone} — ` : ''}Recherchez chez nos producteurs`,
            href: `${lien('/relais.html')}?onglet=demandes`
          });
        }
        for (const l of (decls || [])) {
          items.push({
            icone: 'verifie',
            ton: 'vert',
            titre: `Lot à vérifier : ${nomProduit(l.produit)}`,
            detail: 'Pesée, critères qualité et photo',
            href: `${lien('/relais/verifier.html')}?id=${encodeURIComponent(l.id)}`
          });
        }
        for (const b of (bons || [])) {
          if (b.bon_statut === 'emis') {
            items.push({
              icone: 'telephone',
              ton: 'accent',
              titre: `Bon à confirmer (${b.reference})`,
              detail: `${nomProduit(b.produit)} — appelez le producteur`,
              href: lien('/relais.html')
            });
          } else if (b.bon_statut === 'confirme' && b.commande_statut === 'payee') {
            items.push({
              icone: 'camion',
              ton: 'accent',
              titre: `Enlèvement à contrôler (${b.reference})`,
              detail: `${nomProduit(b.produit)} — remise au livreur`,
              href: lien('/relais.html')
            });
          }
        }
      }
    } else if (profil.role === 'livreur') {
      const { data } = await supabase.from('v_missions')
        .select('*')
        .in('statut', ['en_attente_livreur', 'payee', 'en_transport'])
        .limit(20);
      for (const m of (data || [])) {
        if (m.statut === 'en_attente_livreur' && !m.livreur_id) {
          items.push({
            icone: 'camion',
            ton: 'accent',
            titre: `Mission disponible · ${nomProduit(m.produit)}`,
            detail: `Départ ${m.enlevement_commune} (${m.reference})`,
            href: lien('/livreur.html')
          });
        } else if (m.livreur_id === profil.id && m.statut === 'en_transport') {
          items.push({
            icone: 'cadenas',
            ton: 'vert',
            titre: m.code_recu ? `Code reçu du client : ${m.code_recu}` : `Livraison en cours (${m.reference})`,
            detail: m.code_recu ? `${m.reference} — copiez et confirmez la livraison` : 'Confirmez avec le code client et une photo',
            href: lien('/livreur.html')
          });
        } else if (m.livreur_id === profil.id && m.statut === 'payee') {
          items.push({
            icone: m.code_recu ? 'cadenas' : 'magasin',
            ton: 'vert',
            titre: m.code_recu ? `Code reçu du client : ${m.code_recu}` : `Commande payée (${m.reference})`,
            detail: `Enlèvement à ${m.enlevement_commune}`,
            href: lien('/livreur.html')
          });
        }
      }
    } else if (profil.role === 'admin') {
      const [{ data: s }, { data: refuses }] = await Promise.all([
        supabase.rpc('stats_tableau_bord'),
        supabase.from('bons_achat').select('commande_id').in('statut', ['refuse', 'non_conforme']).limit(20)
      ]);
      if (s?.incidents_ouverts > 0) {
        items.push({
          icone: 'alerte',
          ton: 'danger',
          titre: `${s.incidents_ouverts} incident${s.incidents_ouverts > 1 ? 's' : ''} à traiter`,
          detail: 'Litiges, clients absents ou remboursements',
          href: lien('/admin/incidents.html')
        });
      }
      if (refuses?.length) {
        const ids = [...new Set(refuses.map((b) => b.commande_id))];
        const { data: actifs } = await supabase.from('bons_achat').select('commande_id').in('commande_id', ids).in('statut', ['emis', 'confirme', 'enleve']);
        const avecBon = new Set((actifs || []).map((b) => b.commande_id));
        const nb = ids.filter((id) => !avecBon.has(id)).length;
        if (nb > 0) {
          items.push({
            icone: 'commandes',
            ton: 'accent',
            titre: `${nb} producteur${nb > 1 ? 's' : ''} à remplacer`,
            detail: 'Attribuer un lot de réserve ou rembourser',
            href: `${lien('/admin/commandes.html')}?statut=payee`
          });
        }
      }
      if (s?.partenaires_en_alerte > 0) {
        items.push({
          icone: 'partenaires',
          ton: 'accent',
          titre: `${s.partenaires_en_alerte} partenaire${s.partenaires_en_alerte > 1 ? 's' : ''} au seuil d’alerte`,
          detail: 'Vérifier la fiabilité dans Partenaires',
          href: lien('/admin/partenaires.html')
        });
      }
    }
  } catch {
    // Repli silencieux si hors connexion
  }
  return items;
}

let timerNotifs = null;
let ecouteurLangueNotifs = null;

export function initialiserClocheNotifications(profil) {
  if (!profil) return;
  const conteneur = document.getElementById('zone-notifs');
  const btn = document.getElementById('btn-notifs');
  const panneau = document.getElementById('panneau-notifs');
  if (!conteneur || !btn || !panneau) return;

  let items = [];

  function rendre() {
    const n = items.length;
    btn.querySelector('.notifs-badge')?.remove();
    if (n > 0) {
      btn.insertAdjacentHTML('beforeend', `<span class="notifs-badge" aria-label="${n} notification${n > 1 ? 's' : ''}">${n > 9 ? '9+' : n}</span>`);
    }
    panneau.innerHTML = `
      <div class="notifs-panneau__entete">
        <strong>${esc(t('notifs_titre', 'Notifications'))}</strong>
        <span>${n > 0 ? `${n} en attente` : esc(t('notifs_ok', 'À jour'))}</span>
      </div>
      ${n > 0
        ? `<ul class="notifs-liste">${items.map((it) => `
            <li><a href="${it.href}" class="notif-item notif-item--${esc(it.ton || 'vert')}">
              <span class="notif-item__icone">${icone(it.icone)}</span>
              <div><strong>${esc(it.titre)}</strong><small>${esc(it.detail)}</small></div>
            </a></li>`).join('')}</ul>`
        : `<p class="notifs-vide">${icone('coche')}<span>${esc(t('notifs_vide', 'Tout est à jour ! Aucune action en attente.'))}</span></p>`}`;
  }

  async function actualiser() {
    items = await chargerItems(profil);
    rendre();
  }

  const fermer = () => {
    panneau.classList.add('cache');
    btn.setAttribute('aria-expanded', 'false');
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const ouvert = !panneau.classList.contains('cache');
    if (ouvert) {
      fermer();
    } else {
      panneau.classList.remove('cache');
      btn.setAttribute('aria-expanded', 'true');
      actualiser();
    }
  });

  if (!window._agriNotifsGlobal) {
    window._agriNotifsGlobal = true;
    document.addEventListener('click', (e) => {
      const z = document.getElementById('zone-notifs');
      if (z && !z.contains(e.target)) {
        document.getElementById('panneau-notifs')?.classList.add('cache');
        document.getElementById('btn-notifs')?.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.getElementById('panneau-notifs')?.classList.add('cache');
        document.getElementById('btn-notifs')?.setAttribute('aria-expanded', 'false');
      }
    });
  }

  if (ecouteurLangueNotifs) window.removeEventListener('agri:langue', ecouteurLangueNotifs);
  ecouteurLangueNotifs = rendre;
  window.addEventListener('agri:langue', ecouteurLangueNotifs);

  clearInterval(timerNotifs);
  timerNotifs = setInterval(() => {
    if (document.visibilityState === 'visible') actualiser();
  }, 30000);

  actualiser();
}
