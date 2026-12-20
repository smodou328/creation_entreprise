// =====================================================================
// AgriConnect — statuts.js                                      (Lot 2)
// Les statuts, produits, rôles et listes de l'application, déclarés une
// seule fois (CDC §11). Les codes sont les mêmes que dans les
// contraintes CHECK de la base (sql/01_schema.sql).
// Tons de badge : neutre, info, succes, alerte, danger.
// =====================================================================

import { RACINE } from './chemins.js';
import { esc } from './format.js';

export const STATUTS_COMMANDE = {
  en_attente_livreur:    { libelle: 'Recherche d’un livreur', ton: 'info' },
  devis_envoye:          { libelle: 'Devis à payer', ton: 'alerte' },
  payee:                 { libelle: 'Payée', ton: 'succes' },
  en_transport:          { libelle: 'En transport', ton: 'info' },
  livree:                { libelle: 'Livrée', ton: 'succes' },
  cloturee:              { libelle: 'Clôturée', ton: 'neutre' },
  annulee:               { libelle: 'Annulée', ton: 'neutre' },
  deposee_point_retrait: { libelle: 'Déposée au point de retrait', ton: 'alerte' },
  remboursee:            { libelle: 'Remboursée', ton: 'danger' }
};

export const STATUTS_LOT = {
  declare:    { libelle: 'À vérifier', ton: 'alerte' },
  disponible: { libelle: 'Disponible', ton: 'succes' },
  refuse:     { libelle: 'Refusé', ton: 'danger' },
  epuise:     { libelle: 'Épuisé', ton: 'neutre' },
  expire:     { libelle: 'Expiré', ton: 'neutre' },
  retire:     { libelle: 'Retiré', ton: 'danger' }
};

export const STATUTS_BON = {
  emis:         { libelle: 'À confirmer', ton: 'alerte' },
  confirme:     { libelle: 'Confirmé', ton: 'info' },
  refuse:       { libelle: 'Refusé', ton: 'danger' },
  enleve:       { libelle: 'Enlevé et payé', ton: 'succes' },
  non_conforme: { libelle: 'Non conforme', ton: 'danger' },
  annule:       { libelle: 'Annulé', ton: 'neutre' }
};

export const STATUTS_INCIDENT = {
  ouvert: { libelle: 'À traiter', ton: 'alerte' },
  traite: { libelle: 'Traité', ton: 'succes' }
};

export const STATUTS_DEMANDE = {
  ouverte:      { libelle: 'Envoyée aux points relais', ton: 'alerte' },
  en_recherche: { libelle: 'Recherche en cours', ton: 'info' },
  disponible:   { libelle: 'Produit trouvé !', ton: 'succes' },
  annulee:      { libelle: 'Annulée', ton: 'neutre' }
};

export const TYPES_INCIDENT = {
  retard: 'Retard',
  perte: 'Perte',
  non_conforme: 'Produit non conforme',
  client_absent: 'Client absent',
  fausse_declaration: 'Fausse déclaration',
  autre: 'Autre'
};

export const RESPONSABILITES = {
  agriconnect: 'AgriConnect',
  partenaire: 'Partenaire',
  client: 'Client'
};

export const ROLES = {
  client: 'Client',
  producteur: 'Producteur',
  point_relais: 'Point relais',
  livreur: 'Livreur',
  admin: 'Administrateur'
};

export const TYPES_CLIENT = { banabana: 'Banabana', grossiste: 'Grossiste' };

export const MOYENS_PAIEMENT = { wave: 'Wave', orange_money: 'Orange Money' };

export const TYPES_MOUVEMENT = {
  paiement_client:           { libelle: 'Encaissement client', ton: 'succes', sens: 1 },
  paiement_producteur:       { libelle: 'Paiement producteur', ton: 'info', sens: -1 },
  paiement_livreur:          { libelle: 'Paiement livreur', ton: 'info', sens: -1 },
  remuneration_point_relais: { libelle: 'Rémunération relais', ton: 'alerte', sens: -1 },
  remboursement:             { libelle: 'Remboursement client', ton: 'danger', sens: -1 }
};

export const CATEGORIES = {
  legumes: 'Légumes',
  cereales: 'Céréales',
  legumineuses: 'Légumineuses',
  autres: 'Autres produits'
};

const CRITERES_LEGUMES = ['Fermes au toucher', 'Sans germination', 'Secs, sans pourriture', 'Calibre homogène', 'Sacs propres et fermés'];
const CRITERES_LEGUMES_FRAIS = ['Frais et fermes', 'Sans taches ni meurtrissures', 'Sans pourriture', 'Calibre homogène', 'Caisses ou sacs propres'];
const CRITERES_GRAINS = ['Grains secs', 'Sans insectes', 'Sans cailloux ni impuretés', 'Couleur homogène', 'Sacs propres et fermés'];

// Produits du lancement (CDC §1) + produits frais des Niayes
export const PRODUITS = {
  oignon:         { nom: 'Oignon', categorie: 'legumes', unite: 'sac', poids: 50,
                    criteres: ['Bulbes fermes', 'Sans germination', 'Secs, sans pourriture', 'Calibre homogène', 'Sacs propres et fermés'] },
  pomme_de_terre: { nom: 'Pomme de terre', categorie: 'legumes', unite: 'sac', poids: 50,
                    criteres: ['Tubercules fermes', 'Sans germes', 'Sans verdissement', 'Sans pourriture', 'Sacs propres et fermés'] },
  tomate:         { nom: 'Tomate', categorie: 'legumes', unite: 'kg', poids: 1,
                    criteres: ['Tomates fermes et mûres', 'Sans taches ni fissures', 'Sans pourriture', 'Calibre homogène', 'Caisses propres'] },
  concombre:      { nom: 'Concombre', categorie: 'legumes', unite: 'kg', poids: 1,
                    criteres: ['Concombres fermes et droits', 'Peau lisse sans flétrissement', 'Sans meurtrissures', 'Calibre homogène', 'Caisses ou sacs propres'] },
  carotte:        { nom: 'Carotte', categorie: 'legumes', unite: 'kg', poids: 1,
                    criteres: ['Carottes fermes et croquantes', 'Sans fissures ni pourriture', 'Propres, sans terre excessive', 'Calibre homogène', 'Sacs propres et fermés'] },
  chou:           { nom: 'Chou', categorie: 'legumes', unite: 'kg', poids: 1,
                    criteres: ['Pommes fermes et denses', 'Feuilles extérieures saines', 'Sans insectes ni pourriture', 'Calibre homogène', 'Sacs ou filets propres'] },
  poivron:        { nom: 'Poivron', categorie: 'legumes', unite: 'kg', poids: 1,
                    criteres: ['Poivrons fermes et brillants', 'Sans taches molles', 'Pédoncule frais', 'Couleur homogène', 'Caisses propres'] },
  salade:         { nom: 'Salade', categorie: 'legumes', unite: 'kg', poids: 1,
                    criteres: ['Feuilles fraîches et croquantes', 'Sans jaunissement ni flétrissement', 'Sans terre ni insectes', 'Paniers ou caisses propres'] },
  mil:            { nom: 'Mil', categorie: 'cereales', unite: 'sac', poids: 50, criteres: CRITERES_GRAINS },
  mais:           { nom: 'Maïs', categorie: 'cereales', unite: 'sac', poids: 50, criteres: CRITERES_GRAINS },
  riz_local:      { nom: 'Riz local', categorie: 'cereales', unite: 'sac', poids: 50, criteres: CRITERES_GRAINS },
  niebe:          { nom: 'Niébé', categorie: 'legumineuses', unite: 'kg', poids: 1, criteres: CRITERES_GRAINS },
  arachide:       { nom: 'Arachide', categorie: 'legumineuses', unite: 'sac', poids: 50, criteres: CRITERES_GRAINS }
};
export const CRITERES_PAR_DEFAUT = CRITERES_LEGUMES_FRAIS;

export function nomProduit(code) {
  return PRODUITS[code]?.nom ?? code;
}

export function resoudreProduitSaisi(selection, autreTexte = '') {
  if (selection !== '__autre__') return selection;
  const propre = String(autreTexte || '').replace(/\s+/g, ' ').trim();
  if (propre.length < 2 || propre.length > 60) return null;
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const existant = Object.entries(PRODUITS).find(([k, p]) => norm(p.nom) === norm(propre) || norm(k) === norm(propre));
  if (existant) return existant[0];
  return propre.charAt(0).toUpperCase() + propre.slice(1);
}

export function imageProduit(code) {
  return PRODUITS[code] ? `${RACINE}img/produits/${code}.jpg` : `${RACINE}img/produits/paquet.svg`;
}

// Étapes que le livreur peut ajouter au suivi pendant le transport
export const ETAPES_TRANSPORT = [
  'Marchandise chargée dans le véhicule',
  'En route vers Dakar',
  'Arrivé en ville, livraison en cours'
];

// Créneaux proposés : les 3 prochains jours, matin ou après-midi
export function creneauxProposes(maintenant = new Date()) {
  const jours = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
  const liste = [];
  for (let i = 1; i <= 3; i++) {
    const d = new Date(maintenant);
    d.setDate(d.getDate() + i);
    const date = `${jours[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    liste.push(`${date}, matin (8 h – 12 h)`);
    liste.push(`${date}, après-midi (14 h – 18 h)`);
  }
  return liste;
}

// Badge HTML d'un statut : badge(STATUTS_COMMANDE, 'payee')
export function badge(table, code) {
  const s = table[code] || { libelle: code, ton: 'neutre' };
  return `<span class="badge badge--${s.ton}">${esc(s.libelle)}</span>`;
}
