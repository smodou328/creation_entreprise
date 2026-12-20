-- =====================================================================
-- AgriConnect — 01_schema.sql                                   (Lot 2)
-- Les 14 tables du modèle de données (cahier des charges §7),
-- leurs clés étrangères et leurs contraintes CHECK.
-- À exécuter en premier, dans l'éditeur SQL de Supabase.
-- Montants en FCFA (entiers), identifiants en uuid, noms en snake_case.
-- =====================================================================

-- Numérotation des commandes : AC-2026-0001, AC-2026-0002...
create sequence if not exists public.commande_seq;

-- ---------------------------------------------------------------------
-- routes : une route de transport (ex. Niayes → Dakar)
-- ---------------------------------------------------------------------
create table public.routes (
  id            uuid primary key default gen_random_uuid(),
  nom           text not null,
  region_depart text not null,
  ville_arrivee text not null,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- profils : un compte, quel que soit son rôle, lié à auth.users
-- ---------------------------------------------------------------------
create table public.profils (
  id                 uuid primary key references auth.users (id) on delete cascade,
  nom                text not null default '',
  prenom             text not null default '',
  telephone          text check (telephone is null or telephone ~ '^221[0-9]{9}$'),
  role               text not null default 'client'
                       check (role in ('client', 'producteur', 'point_relais', 'livreur', 'admin')),
  type_client        text check (type_client in ('banabana', 'grossiste')),
  route_id           uuid references public.routes (id) on delete set null,
  capacite_kg        integer check (capacite_kg > 0),
  statut             text not null default 'actif' check (statut in ('actif', 'suspendu')),
  note_moyenne       numeric(3, 2) not null default 0,
  nb_notes           integer not null default 0,
  nb_incidents       integer not null default 0,
  contrat_version    text,
  contrat_accepte_le timestamptz,
  created_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- points : un point relais (village) ou un point de retrait (ville)
-- ---------------------------------------------------------------------
create table public.points (
  id             uuid primary key default gen_random_uuid(),
  type           text not null check (type in ('relais', 'retrait')),
  nom            text not null,
  commune        text not null default '',
  region         text not null default '',
  route_id       uuid references public.routes (id) on delete set null,
  responsable_id uuid references public.profils (id) on delete set null,
  horaires       text,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- producteurs : un producteur qualifié, avec ou sans compte
-- ---------------------------------------------------------------------
create table public.producteurs (
  id              uuid primary key default gen_random_uuid(),
  profil_id       uuid unique references public.profils (id) on delete set null,
  nom             text not null,
  prenom          text not null default '',
  telephone       text check (telephone is null or telephone ~ '^221[0-9]{9}$'),
  village         text not null default '',
  commune         text not null default '',
  point_relais_id uuid not null references public.points (id),
  consentement_le timestamptz not null default now(),
  qualifie        boolean not null default false,
  statut          text not null default 'actif' check (statut in ('actif', 'suspendu')),
  nb_incidents    integer not null default 0,
  note_moyenne    numeric(3, 2) not null default 0,
  nb_notes        integer not null default 0,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- tarifs : la grille de transport. Une ligne vaut soit pour un point de
-- retrait, soit pour une zone couverte (livraison à domicile).
-- Tranche de poids : poids_min_kg < poids <= poids_max_kg
-- ---------------------------------------------------------------------
create table public.tarifs (
  id               uuid primary key default gen_random_uuid(),
  route_id         uuid not null references public.routes (id) on delete cascade,
  destination      text not null check (destination in ('point_retrait', 'domicile')),
  point_retrait_id uuid references public.points (id) on delete cascade,
  zone             text,
  poids_min_kg     numeric not null default 0 check (poids_min_kg >= 0),
  poids_max_kg     numeric not null check (poids_max_kg > 0),
  prix             integer not null check (prix > 0),
  created_at       timestamptz not null default now(),
  check (poids_max_kg > poids_min_kg),
  check ((destination = 'point_retrait' and point_retrait_id is not null and zone is null)
      or (destination = 'domicile' and zone is not null and point_retrait_id is null))
);

-- ---------------------------------------------------------------------
-- parametres : valeurs réglables (taux, durées, rémunérations, seuils)
-- ---------------------------------------------------------------------
create table public.parametres (
  cle         text primary key,
  valeur      numeric not null,
  description text not null default '',
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- lots : un produit déclaré, puis vérifié par un point relais
-- Produits du lancement uniquement (cahier des charges §1).
-- ---------------------------------------------------------------------
create table public.lots (
  id                  uuid primary key default gen_random_uuid(),
  producteur_id       uuid not null references public.producteurs (id),
  point_relais_id     uuid not null references public.points (id),
  produit             text not null check (produit in ('oignon', 'pomme_de_terre', 'tomate', 'concombre',
                                                        'carotte', 'chou', 'poivron', 'salade',
                                                        'mil', 'mais', 'riz_local', 'niebe', 'arachide')),
  categorie           text not null check (categorie in ('legumes', 'cereales', 'legumineuses')),
  unite               text not null check (unite in ('kg', 'sac')),
  poids_unitaire_kg   numeric not null check (poids_unitaire_kg > 0),
  quantite_declaree   integer not null check (quantite_declaree > 0),
  poids_pese_kg       numeric check (poids_pese_kg > 0),
  criteres            text[] not null default '{}',
  photos              text[] not null default '{}',
  prix_achat_unitaire integer check (prix_achat_unitaire > 0),
  prix_vente_unitaire integer check (prix_vente_unitaire > 0),
  quantite_disponible integer not null default 0 check (quantite_disponible >= 0),
  quantite_reservee   integer not null default 0 check (quantite_reservee >= 0),
  verifie_par         uuid references public.profils (id) on delete set null,
  verifie_le          timestamptz,
  valide_jusqu_au     timestamptz,
  statut              text not null default 'declare'
                        check (statut in ('declare', 'disponible', 'refuse', 'epuise', 'expire', 'retire')),
  motif_refus         text,
  created_at          timestamptz not null default now(),
  -- Règle 2 : pas de lot disponible sans photo, pesée et critères
  constraint lot_verifie_complet check (
    statut in ('declare', 'refuse')
    or (cardinality(photos) > 0 and cardinality(criteres) > 0 and poids_pese_kg is not null
        and prix_achat_unitaire is not null and prix_vente_unitaire is not null
        and valide_jusqu_au is not null and verifie_le is not null)
  ),
  constraint lot_refus_motive check (statut <> 'refuse' or coalesce(motif_refus, '') <> '')
);

-- ---------------------------------------------------------------------
-- commandes : une commande d'un client
-- ---------------------------------------------------------------------
create table public.commandes (
  id                    uuid primary key default gen_random_uuid(),
  reference             text unique not null,
  client_id             uuid not null references public.profils (id),
  lot_id                uuid not null references public.lots (id),
  quantite              integer not null check (quantite > 0),
  mode_reception        text not null check (mode_reception in ('point_retrait', 'domicile')),
  point_retrait_id      uuid references public.points (id),
  zone                  text,
  adresse               text,
  tarif_id              uuid references public.tarifs (id) on delete set null,
  creneau               text not null,
  livreur_id            uuid references public.profils (id),
  prix_produits         integer,
  prix_transport        integer,
  total_livre           integer,
  marge                 integer,
  commission_transport  integer,
  montant_producteur    integer,
  montant_livreur       integer,
  reservation_expire_le timestamptz,
  devis_expire_le       timestamptz,
  moyen_paiement        text check (moyen_paiement in ('wave', 'orange_money')),
  paye_le               timestamptz,
  photos_livraison      text[] not null default '{}',
  statut                text not null default 'en_attente_livreur'
                          check (statut in ('en_attente_livreur', 'devis_envoye', 'payee', 'en_transport',
                                            'livree', 'cloturee', 'annulee', 'deposee_point_retrait',
                                            'remboursee')),
  created_at            timestamptz not null default now(),
  check ((mode_reception = 'point_retrait' and point_retrait_id is not null)
      or (mode_reception = 'domicile' and coalesce(adresse, '') <> '' and zone is not null)
      or statut = 'deposee_point_retrait'),
  -- Règle 1 : aucune commande payée sans montants calculés
  check (paye_le is null or (total_livre is not null and moyen_paiement is not null))
);

-- ---------------------------------------------------------------------
-- codes_retrait : le code secret d'une commande payée
-- ---------------------------------------------------------------------
create table public.codes_retrait (
  commande_id       uuid primary key references public.commandes (id) on delete cascade,
  code              text not null check (code ~ '^[0-9]{6}$'),
  nb_essais         integer not null default 0,
  envoye_livreur_le timestamptz,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- bons_achat : un achat au producteur sous contrat
-- ---------------------------------------------------------------------
create table public.bons_achat (
  id                uuid primary key default gen_random_uuid(),
  commande_id       uuid not null references public.commandes (id) on delete cascade,
  lot_id            uuid not null references public.lots (id),
  producteur_id     uuid not null references public.producteurs (id),
  quantite          integer not null check (quantite > 0),
  montant           integer not null check (montant > 0),
  statut            text not null default 'emis'
                      check (statut in ('emis', 'confirme', 'refuse', 'enleve', 'non_conforme', 'annule')),
  confirme_le       timestamptz,
  poids_controle_kg numeric check (poids_controle_kg > 0),
  photos_enlevement text[] not null default '{}',
  controle_par      uuid references public.profils (id) on delete set null,
  motif             text,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- suivis : une étape du suivi d'une commande
-- ---------------------------------------------------------------------
create table public.suivis (
  id          uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes (id) on delete cascade,
  statut      text not null,
  commentaire text not null default '',
  auteur_id   uuid references public.profils (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- mouvements : un paiement simulé
-- ---------------------------------------------------------------------
create table public.mouvements (
  id               uuid primary key default gen_random_uuid(),
  commande_id      uuid references public.commandes (id) on delete cascade,
  lot_id           uuid references public.lots (id) on delete cascade,
  type             text not null check (type in ('paiement_client', 'paiement_producteur', 'paiement_livreur',
                                                 'remuneration_point_relais', 'remboursement')),
  beneficiaire_type text not null check (beneficiaire_type in ('agriconnect', 'client', 'producteur',
                                                               'point_relais', 'livreur')),
  beneficiaire_id  uuid,
  montant          integer not null check (montant > 0),
  moyen            text not null default 'wave' check (moyen in ('wave', 'orange_money')),
  reference        text not null,
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- incidents : un litige ou un incident
-- ---------------------------------------------------------------------
create table public.incidents (
  id              uuid primary key default gen_random_uuid(),
  commande_id     uuid references public.commandes (id) on delete cascade,
  type            text not null check (type in ('retard', 'perte', 'non_conforme', 'client_absent',
                                                'fausse_declaration', 'autre')),
  partenaire_type text check (partenaire_type in ('producteur', 'point_relais', 'livreur')),
  partenaire_id   uuid,
  description     text not null default '',
  photos          text[] not null default '{}',
  responsabilite  text check (responsabilite in ('agriconnect', 'partenaire', 'client')),
  decision        text,
  statut          text not null default 'ouvert' check (statut in ('ouvert', 'traite')),
  ouvert_par      uuid references public.profils (id) on delete set null,
  traite_le       timestamptz,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- notes : une note après une livraison
-- ---------------------------------------------------------------------
create table public.notes (
  id          uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes (id) on delete cascade,
  auteur_id   uuid references public.profils (id) on delete set null,
  cible_type  text not null check (cible_type in ('producteur', 'point_relais', 'livreur')),
  cible_id    uuid not null,
  note        integer not null check (note between 1 and 5),
  commentaire text not null default '',
  created_at  timestamptz not null default now(),
  unique (commande_id, cible_type)
);

-- Index utiles aux listes paginées et aux règles RLS
create index on public.lots (statut, valide_jusqu_au);
create index on public.lots (point_relais_id);
create index on public.lots (producteur_id);
create index on public.commandes (client_id);
create index on public.commandes (livreur_id);
create index on public.commandes (statut);
create index on public.bons_achat (commande_id);
create index on public.bons_achat (lot_id);
create index on public.suivis (commande_id, created_at);
create index on public.mouvements (type, created_at);
create index on public.producteurs (point_relais_id);
