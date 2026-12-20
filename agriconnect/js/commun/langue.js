// =====================================================================
// AgriConnect — langue.js
// Sélecteur de langue Français (FR) / Wolof (WO) léger et instantané.
// Stocké dans localStorage sous « agri_langue ».
// =====================================================================

const CLE = 'agri_langue';

const WO = {
  // Navigation & en-tête
  nav_Accueil: 'Dal bi',
  nav_Catalogue: 'Mbay mi',
  'nav_Comment ça marche': 'Nu muy doxe',
  nav_Contact: 'Jokkoo',
  nav_Commandes: 'Komànd yi',
  nav_Profil: 'Sama kont',
  'nav_Mon espace': 'Sama barab',
  nav_Missions: 'Liggéey yi',
  nav_Tableau: 'Tablo',
  nav_Producteurs: 'Baykat yi',
  nav_Partenaires: 'Àndandoo yi',
  nav_Incidents: 'Jafe-jafe yi',
  nav_Paramètres: 'Tëralin yi',
  connexion: 'Dugg',
  inscrire: 'Bindu',
  deconnexion: 'Génn',
  creer_compte: 'Ubbi kont',
  notifs_titre: 'Yëgle yi',
  notifs_ok: 'Jaar na yoon',
  notifs_vide: 'Lépp jaar na yoon ! Amul dara lu la xaar.',

  // Page d'accueil
  hero_h1: 'Li jóge ci tool ba sa taabal, <em>ci wóolu gu mat</em>',
  hero_sous_titre: 'Mbay yu bees te poyin rële yi seet, ñu jébbal la ko ci Senegaal bépp.',
  hero_voir_catalogue: 'Xool mbay mi',
  hero_partenaire: 'Bokk ci àndandoo yi',
  hero_mon_espace: 'Sama barab',
  titre_etapes: 'Nu muy doxe',
  titre_produits: 'Sunuy mbay yu ñu seet',
  btn_catalogue: 'Dem ci mbay mi',
  titre_faq: 'Laaj yi gën a fëss',
  cta_rejoindre: 'Bokk ci AgriConnect léegi !',
  cta_slogan: 'Ànd nañu bay Senegaal gu naat.',
  producteurs: 'Baykat yi',
  acheteurs: 'Jëndkat yi',
  btn_devenir_prod: 'Nekkal baykat bu àndandoo',
  btn_creer_acheteur: 'Ubbi kont jëndkat',
  kpi_lots: 'Mbay yi ñu seet',
  kpi_prod: 'Baykat yi ñu nangu',
  kpi_relais: 'Poyin rële yi',
  kpi_livrees: 'Komànd yi ñu jébbal',
  etape1_t: 'Tànnal mbay mu ñu seet',
  etape1_p: 'Mbay mu nekk ci tablo bi, poyin rële bi natt na ko, jël foto te seet baaxug mbay mi.',
  etape2_t: 'Komàndal te jot sa njëg',
  etape2_p: 'Tànnal lim bi ak nu ñu koy jébbale (poyin rële walla sa kër ak GPS) : njëg li leer na.',
  etape3_t: 'Feyal ci wóolu gu mat',
  etape3_p: 'Feyal ak Wave walla Orange Money : da ngay jot sa resi ak sa kood bu làqu ci saa si.',
  etape4_t: 'Toppal te jël sa yëf',
  etape4_p: 'Toppal yóbbu gi. Kood bi, soo jëlee sa mbay ba mu mat rekk nga koy joxe.',
  atout1_t: 'Jokkoo gu jàkk',
  atout1_d: 'baykat yi ak jëndkat yi',
  atout2_t: 'Fey gu wóor',
  atout2_d: 'Wave, Orange Money',
  atout3_t: 'Jébbal walla jël',
  atout3_d: 'ci poyin rële walla sa kër',
  atout4_t: 'Xalaat ak natt',
  atout4_d: 'ci àndandoo yi',

  // Catalogue & cartes
  cat_titre: 'Mbay mi',
  cat_sous_titre: 'Mbay yi poyin rële yi seet : foto, natt, ak baaxug mbay mi.',
  cat_recherche: 'Sàkk soble, tamaate, gox…',
  cat_tous: 'Yépp',
  cat_favoris: 'Yi ma taamu',
  cat_effacer: 'Fey tànn yi',
  cat_verifie: 'Seet nañu ko',
  cat_stock_bas: 'Tuti la des',
  cat_voir_offre: 'Xool mbay mi'
};

export function getLangue() {
  try {
    return localStorage.getItem(CLE) === 'wo' ? 'wo' : 'fr';
  } catch {
    return 'fr';
  }
}

export function setLangue(code) {
  const c = code === 'wo' ? 'wo' : 'fr';
  try { localStorage.setItem(CLE, c); } catch {}
  document.documentElement.lang = c;
  window.dispatchEvent(new CustomEvent('agri:langue', { detail: c }));
  return c;
}

export function t(cle, fr) {
  return getLangue() === 'wo' && WO[cle] ? WO[cle] : fr;
}

export function estWolof() {
  return getLangue() === 'wo';
}
