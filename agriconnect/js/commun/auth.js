// =====================================================================
// AgriConnect — auth.js                                         (Lot 2)
// Session, profil du compte connecté et vérification du rôle.
// La vraie protection reste RLS : une page ouverte par erreur n'affiche
// aucune donnée interdite (CDC §8).
// =====================================================================

import { lien, RACINE } from './chemins.js';
import { supabase } from './config.js';

let profilEnCache; // undefined : pas encore chargé ; null : non connecté
let derniereErreurProfil = null;

export function getErreurProfil() {
  return derniereErreurProfil;
}

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

// Profil du compte connecté (table profils + e-mail), ou null
export async function getProfil(recharger = false) {
  if (profilEnCache !== undefined && !recharger) return profilEnCache;
  derniereErreurProfil = null;
  const session = await getSession();
  if (!session) {
    profilEnCache = null;
    return null;
  }
  const { data, error } = await supabase.from('profils').select('*').eq('id', session.user.id).maybeSingle();
  if (error) {
    console.error(error);
    derniereErreurProfil = error;
  }
  profilEnCache = data ? { ...data, email: session.user.email } : null;
  return profilEnCache;
}

// Page d'accueil de chaque rôle après la connexion
export function accueilDuRole(role) {
  return {
    client: lien('/catalogue.html'),
    producteur: lien('/producteur.html'),
    point_relais: lien('/relais.html'),
    livreur: lien('/livreur.html'),
    admin: lien('/admin.html')
  }[role] || lien('/index.html');
}

// Arrête la page en attendant la redirection
const jamais = () => new Promise(() => {});

// À appeler en haut de chaque page protégée :
//   const profil = await exigerRole(['client']);
// Non connecté → /connexion ; mauvais rôle → accueil.
export async function exigerRole(rolesAutorises = null) {
  const profil = await getProfil();
  if (!profil) {
    const retour = encodeURIComponent(location.pathname + location.search);
    location.replace(`${RACINE}connexion.html?retour=${retour}`);
    return jamais();
  }
  if (profil.statut === 'suspendu') {
    await supabase.auth.signOut();
    profilEnCache = null;
    location.replace(`${RACINE}connexion.html?suspendu=1`);
    return jamais();
  }
  if (rolesAutorises && !rolesAutorises.includes(profil.role)) {
    location.replace(accueilDuRole(profil.role));
    return jamais();
  }
  return profil;
}

export async function deconnecter() {
  await supabase.auth.signOut();
  profilEnCache = null;
  location.href = lien('/index.html');
}
