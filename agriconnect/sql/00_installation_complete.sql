-- AgriConnect : installation complète (scripts 01 à 90 à la suite)
do $$ begin if to_regclass('public.profils') is not null then raise exception 'La base AgriConnect est déjà installée : rien n''a été modifié.'; end if; end $$;

-- ===== 01_schema.sql =====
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
  commande_id uuid primary key references public.commandes (id) on delete cascade,
  code        text not null check (code ~ '^[0-9]{6}$'),
  nb_essais   integer not null default 0,
  created_at  timestamptz not null default now()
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

-- ===== 02_fonctions_communes.sql =====
-- =====================================================================
-- AgriConnect — 02_fonctions_communes.sql                       (Lot 2)
-- Fonctions d'aide utilisées par les règles RLS et par les fonctions
-- métier des lots 3 à 6, et vue publique des profils.
-- =====================================================================

-- Rôle du compte connecté (null si non connecté ou suspendu).
-- security definer : lit profils sans repasser par RLS (évite la récursion).
create or replace function public.mon_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select role from profils where id = auth.uid() and statut = 'actif'
$$;

create or replace function public.est_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(mon_role() = 'admin', false)
$$;

-- Point relais dont le compte connecté est responsable
create or replace function public.mon_point_relais()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select id from points
  where responsable_id = auth.uid() and type = 'relais'
  order by created_at
  limit 1
$$;

-- Fiche producteur liée au compte connecté
create or replace function public.mon_producteur_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select id from producteurs where profil_id = auth.uid()
$$;

-- Lecture d'un paramètre réglable (table parametres)
create or replace function public.parametre(p_cle text)
returns numeric
language plpgsql stable security definer
set search_path = public
as $$
declare
  v numeric;
begin
  select valeur into v from parametres where cle = p_cle;
  if v is null then
    raise exception 'Paramètre manquant : %', p_cle;
  end if;
  return v;
end;
$$;

-- Vrai si le compte connecté peut voir la commande
-- (client, livreur, point relais d'un lot de la commande, admin)
create or replace function public.peut_voir_commande(p_commande_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select est_admin()
      or exists (select 1 from commandes c
                 where c.id = p_commande_id
                   and (c.client_id = auth.uid() or c.livreur_id = auth.uid()))
      or exists (select 1 from bons_achat b join lots l on l.id = b.lot_id
                 where b.commande_id = p_commande_id
                   and l.point_relais_id = mon_point_relais())
$$;

-- Ajoute une étape dans le suivi d'une commande (traçabilité)
create or replace function public.journaliser(p_commande_id uuid, p_statut text, p_commentaire text)
returns void
language sql security definer
set search_path = public
as $$
  insert into suivis (commande_id, statut, commentaire, auteur_id)
  values (p_commande_id, p_statut, coalesce(p_commentaire, ''),
          (select id from profils where id = auth.uid()));
$$;

-- Enregistre un paiement simulé
create or replace function public.enregistrer_mouvement(
  p_type text, p_commande_id uuid, p_lot_id uuid,
  p_beneficiaire_type text, p_beneficiaire_id uuid, p_montant integer, p_moyen text default 'wave')
returns void
language sql security definer
set search_path = public
as $$
  insert into mouvements (type, commande_id, lot_id, beneficiaire_type, beneficiaire_id, montant, moyen, reference)
  values (p_type, p_commande_id, p_lot_id, p_beneficiaire_type, p_beneficiaire_id, p_montant,
          coalesce(p_moyen, 'wave'),
          'SIM-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)));
$$;

-- Droits : les fonctions de lecture du rôle servent aux règles RLS ;
-- les fonctions d'écriture internes ne sont jamais appelables depuis le site.
revoke execute on function public.journaliser(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.enregistrer_mouvement(text, uuid, uuid, text, uuid, integer, text)
  from public, anon, authenticated;
revoke execute on function public.parametre(text) from public, anon, authenticated;
grant execute on function public.mon_role(), public.est_admin(), public.mon_point_relais(),
  public.mon_producteur_id(), public.peut_voir_commande(uuid) to anon, authenticated;

-- Vue publique des profils : jamais de téléphone ni d'e-mail
create or replace view public.v_profils_publics as
select id, prenom,
       case when nom <> '' then left(nom, 1) || '.' else '' end as initiale_nom,
       role, statut, note_moyenne, nb_notes
from profils;

-- Important : une vue simple sur une seule table accepte les UPDATE.
-- Comme Supabase donne par défaut tous les droits aux rôles anon et
-- authenticated, on retire tout puis on n'accorde que la lecture.
revoke all on public.v_profils_publics from public, anon, authenticated;
grant select on public.v_profils_publics to anon, authenticated;

-- ===== 03_rls.sql =====
-- =====================================================================
-- AgriConnect — 03_rls.sql                                      (Lot 2)
-- Row Level Security : chaque rôle ne lit et ne modifie que ce qui le
-- concerne. Toutes les tables ont RLS activé. Les tables métier n'ont
-- AUCUNE règle d'écriture : on n'y écrit que par les fonctions SQL.
-- =====================================================================

alter table public.routes        enable row level security;
alter table public.profils       enable row level security;
alter table public.points        enable row level security;
alter table public.producteurs   enable row level security;
alter table public.tarifs        enable row level security;
alter table public.parametres    enable row level security;
alter table public.lots          enable row level security;
alter table public.commandes     enable row level security;
alter table public.codes_retrait enable row level security;
alter table public.bons_achat    enable row level security;
alter table public.suivis        enable row level security;
alter table public.mouvements    enable row level security;
alter table public.incidents     enable row level security;
alter table public.notes         enable row level security;

-- ---------------------------------------------------------------- profils
drop policy if exists profils_lecture on public.profils;
create policy profils_lecture on public.profils
  for select using (id = auth.uid() or est_admin());

drop policy if exists profils_modification on public.profils;
create policy profils_modification on public.profils
  for update using (id = auth.uid()) with check (id = auth.uid());

-- RLS autorise une ligne entière : on limite en plus les colonnes
-- modifiables, sinon un utilisateur pourrait changer son rôle ou son statut.
revoke all on public.profils from anon;
revoke insert, update, delete on public.profils from authenticated;
grant select on public.profils to authenticated;
grant update (nom, prenom, telephone, type_client, capacite_kg, route_id) on public.profils to authenticated;

-- ------------------------------------- routes, points, tarifs, parametres
drop policy if exists routes_lecture on public.routes;
create policy routes_lecture on public.routes for select using (true);
drop policy if exists routes_admin on public.routes;
create policy routes_admin   on public.routes for all using (est_admin()) with check (est_admin());

drop policy if exists points_lecture on public.points;
create policy points_lecture on public.points for select using (true);
drop policy if exists points_admin on public.points;
create policy points_admin   on public.points for all using (est_admin()) with check (est_admin());

drop policy if exists tarifs_lecture on public.tarifs;
create policy tarifs_lecture on public.tarifs for select using (true);
drop policy if exists tarifs_admin on public.tarifs;
create policy tarifs_admin   on public.tarifs for all using (est_admin()) with check (est_admin());

drop policy if exists parametres_lecture on public.parametres;
create policy parametres_lecture on public.parametres for select using (auth.uid() is not null);
drop policy if exists parametres_admin on public.parametres;
create policy parametres_admin   on public.parametres for all using (est_admin()) with check (est_admin());

grant select on public.routes, public.points, public.tarifs to anon, authenticated;
grant insert, update, delete on public.routes, public.points, public.tarifs to authenticated;
revoke all on public.parametres from anon;
grant select, insert, update, delete on public.parametres to authenticated;

-- ----------------------------------------------------------- producteurs
-- Le téléphone d'un producteur n'est visible que par son point relais,
-- par lui-même et par l'administrateur (exigences §9).
drop policy if exists producteurs_lecture on public.producteurs;
create policy producteurs_lecture on public.producteurs
  for select using (
    est_admin()
    or profil_id = auth.uid()
    or point_relais_id = mon_point_relais()
  );

-- Un point relais ajoute un producteur sans smartphone sur son point,
-- avec son consentement. Il ne peut pas le qualifier lui-même.
drop policy if exists producteurs_ajout_relais on public.producteurs;
create policy producteurs_ajout_relais on public.producteurs
  for insert with check (
    mon_role() = 'point_relais'
    and point_relais_id = mon_point_relais()
    and profil_id is null
  );

drop policy if exists producteurs_modif_relais on public.producteurs;
create policy producteurs_modif_relais on public.producteurs
  for update using (point_relais_id = mon_point_relais())
  with check (point_relais_id = mon_point_relais());

revoke all on public.producteurs from anon;
revoke insert, update, delete on public.producteurs from authenticated;
grant select on public.producteurs to authenticated;
grant insert (nom, prenom, telephone, village, commune, point_relais_id, consentement_le)
  on public.producteurs to authenticated;
grant update (nom, prenom, telephone, village, commune) on public.producteurs to authenticated;

-- ------------------------------------------------------------------ lots
-- Le catalogue public passe par la vue v_catalogue (script 40).
drop policy if exists lots_lecture on public.lots;
create policy lots_lecture on public.lots
  for select using (
    est_admin()
    or point_relais_id = mon_point_relais()
    or producteur_id = mon_producteur_id()
  );

-- ------------------------------------------------------------- commandes
-- Le point relais passe par la vue v_enlevements, le livreur voit les
-- missions en attente par la vue v_missions.
drop policy if exists commandes_lecture on public.commandes;
create policy commandes_lecture on public.commandes
  for select using (client_id = auth.uid() or livreur_id = auth.uid() or est_admin());

-- La marge, la commission et les montants versés aux partenaires ne sont
-- pas lisibles directement : le tableau de bord passe par stats_tableau_bord()
-- et le livreur voit sa part dans v_missions. Le site doit donc lister ses
-- colonnes (pas de select('*') sur commandes).
revoke select on public.commandes from anon, authenticated;
grant select (id, reference, client_id, lot_id, quantite, mode_reception, point_retrait_id, zone,
              adresse, tarif_id, creneau, livreur_id, prix_produits, prix_transport, total_livre,
              reservation_expire_le, devis_expire_le, moyen_paiement, paye_le, photos_livraison,
              statut, created_at)
  on public.commandes to authenticated;

-- --------------------------------------------------------- codes_retrait
-- Le code n'est lisible que par le client de la commande.
drop policy if exists codes_lecture on public.codes_retrait;
create policy codes_lecture on public.codes_retrait
  for select using (
    exists (select 1 from public.commandes c
            where c.id = commande_id and c.client_id = auth.uid())
  );

-- ------------------------------------------------------------ bons_achat
drop policy if exists bons_lecture on public.bons_achat;
create policy bons_lecture on public.bons_achat
  for select using (
    est_admin()
    or producteur_id = mon_producteur_id()
    or exists (select 1 from public.lots l
               where l.id = lot_id and l.point_relais_id = mon_point_relais())
  );

-- ---------------------------------------------------------------- suivis
drop policy if exists suivis_lecture on public.suivis;
create policy suivis_lecture on public.suivis
  for select using (peut_voir_commande(commande_id));

-- ------------------------------------------------------------ mouvements
drop policy if exists mouvements_lecture on public.mouvements;
create policy mouvements_lecture on public.mouvements
  for select using (
    est_admin()
    or (beneficiaire_type in ('client', 'livreur', 'point_relais') and beneficiaire_id = auth.uid())
    or (beneficiaire_type = 'producteur' and beneficiaire_id = mon_producteur_id())
    or (beneficiaire_type = 'producteur' and exists (
          select 1 from public.producteurs p
          where p.id = beneficiaire_id and p.point_relais_id = mon_point_relais()))
  );

-- ------------------------------------------------------------- incidents
drop policy if exists incidents_lecture on public.incidents;
create policy incidents_lecture on public.incidents
  for select using (
    est_admin()
    or ouvert_par = auth.uid()
    or partenaire_id = auth.uid()
    or exists (select 1 from public.commandes c
               where c.id = commande_id and c.client_id = auth.uid())
  );

-- ----------------------------------------------------------------- notes
drop policy if exists notes_lecture on public.notes;
create policy notes_lecture on public.notes
  for select using (auth.uid() is not null);

-- Tables métier : lecture filtrée par RLS, aucune écriture directe depuis le site
revoke all on public.lots, public.codes_retrait, public.bons_achat,
  public.suivis, public.mouvements, public.incidents, public.notes from anon;
grant select on public.lots, public.codes_retrait, public.bons_achat,
  public.suivis, public.mouvements, public.incidents, public.notes to authenticated;
revoke insert, update, delete on public.lots, public.commandes, public.codes_retrait,
  public.bons_achat, public.suivis, public.mouvements, public.incidents, public.notes
  from anon, authenticated;

-- ===== 04_storage.sql =====
-- =====================================================================
-- AgriConnect — 04_storage.sql                       (écrit par le Lot 3,
--                                                     exécuté par le Lot 2)
-- Dossiers de photos (buckets) et règles d'accès.
-- Chemin des fichiers : <bucket>/<id du lot ou de la commande>/<fichier>.jpg
-- =====================================================================

insert into storage.buckets (id, name, public) values
  ('verifications', 'verifications', true),   -- photos du catalogue : publiques
  ('enlevements',   'enlevements',   false),
  ('livraisons',    'livraisons',    false),
  ('incidents',     'incidents',     false)
on conflict (id) do nothing;

-- Photos de déclaration / vérification : envoyées par le point relais ou le producteur du lot
drop policy if exists photos_verif_envoi on storage.objects;
create policy photos_verif_envoi on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'verifications'
    and exists (
      select 1 from public.lots l
      where l.id::text = (storage.foldername(name))[1]
        and ((public.mon_role() = 'point_relais' and l.point_relais_id = public.mon_point_relais())
          or (public.mon_role() = 'producteur' and l.producteur_id = public.mon_producteur_id()))
    )
  );

-- Photos d'enlèvement : envoyées par le point relais, dossier = commande
drop policy if exists photos_enlev_envoi on storage.objects;
create policy photos_enlev_envoi on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'enlevements'
    and public.mon_role() = 'point_relais'
    and public.peut_voir_commande(((storage.foldername(name))[1])::uuid)
  );

-- Photos de livraison : envoyées par le livreur de la commande
drop policy if exists photos_livr_envoi on storage.objects;
create policy photos_livr_envoi on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'livraisons'
    and exists (select 1 from public.commandes c
                where c.id::text = (storage.foldername(name))[1]
                  and c.livreur_id = auth.uid())
  );

-- Photos d'incident : envoyées par le client de la commande
drop policy if exists photos_incid_envoi on storage.objects;
create policy photos_incid_envoi on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'incidents'
    and exists (select 1 from public.commandes c
                where c.id::text = (storage.foldername(name))[1]
                  and c.client_id = auth.uid())
  );

-- Lecture des photos privées : les personnes liées à la commande et l'admin
drop policy if exists photos_privees_lecture on storage.objects;
create policy photos_privees_lecture on storage.objects
  for select to authenticated
  using (
    bucket_id in ('enlevements', 'livraisons', 'incidents')
    and public.peut_voir_commande(((storage.foldername(name))[1])::uuid)
  );

-- Lecture des photos de vérification (la lecture publique par adresse
-- ne passe pas par ces règles ; celle-ci sert aux listes de fichiers)
drop policy if exists photos_verif_lecture on storage.objects;
create policy photos_verif_lecture on storage.objects
  for select using (bucket_id = 'verifications');

-- ===== 05_trigger_inscription.sql =====
-- =====================================================================
-- AgriConnect — 05_trigger_inscription.sql                      (Lot 2)
-- À chaque inscription (Supabase Auth), crée la ligne profils et, selon
-- le rôle, la fiche producteur ou le point relais.
-- Le rôle « admin » n'est JAMAIS accepté à l'inscription : le compte
-- administrateur est désigné à la main (voir README).
-- =====================================================================

create or replace function public.creer_profil()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  m        jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role   text  := coalesce(m ->> 'role', 'client');
  v_tel    text  := nullif(regexp_replace(coalesce(m ->> 'telephone', ''), '[^0-9]', '', 'g'), '');
  v_route  uuid;
  v_point  uuid;
begin
  if v_role not in ('client', 'producteur', 'point_relais', 'livreur') then
    v_role := 'client';
  end if;

  -- Téléphone au format 221XXXXXXXXX (sinon il est laissé vide)
  if v_tel is not null and length(v_tel) = 9 then
    v_tel := '221' || v_tel;
  end if;
  if v_tel is not null and v_tel !~ '^221[0-9]{9}$' then
    v_tel := null;
  end if;

  select id into v_route from routes where active order by created_at limit 1;
  if m ? 'route_id' and (m ->> 'route_id') ~ '^[0-9a-f-]{36}$' then
    select id into v_route from routes where id = (m ->> 'route_id')::uuid;
  end if;

  insert into profils (id, nom, prenom, telephone, role, type_client, route_id, capacite_kg,
                       contrat_version, contrat_accepte_le)
  values (
    new.id,
    left(coalesce(m ->> 'nom', ''), 80),
    left(coalesce(m ->> 'prenom', ''), 80),
    v_tel,
    v_role,
    case when v_role = 'client' then
      case when m ->> 'type_client' = 'grossiste' then 'grossiste' else 'banabana' end
    end,
    case when v_role = 'livreur' then v_route end,
    case when v_role = 'livreur' and (m ->> 'capacite_kg') ~ '^[0-9]{1,6}$'
         then nullif((m ->> 'capacite_kg')::int, 0) end,
    m ->> 'contrat_version',
    case when m ? 'contrat_version' then now() end
  );

  if v_role = 'producteur' then
    if (m ->> 'point_relais_id') ~ '^[0-9a-f-]{36}$' then
      select id into v_point from points
      where id = (m ->> 'point_relais_id')::uuid and type = 'relais';
    end if;
    if v_point is null then
      select id into v_point from points where type = 'relais' order by created_at limit 1;
    end if;
    if v_point is not null then
      insert into producteurs (profil_id, nom, prenom, telephone, village, commune,
                               point_relais_id, consentement_le, qualifie)
      values (new.id, left(coalesce(m ->> 'nom', ''), 80), left(coalesce(m ->> 'prenom', ''), 80),
              v_tel, left(coalesce(m ->> 'village', ''), 80), left(coalesce(m ->> 'commune', ''), 80),
              v_point, now(), false);
    end if;

  elsif v_role = 'point_relais' then
    insert into points (type, nom, commune, region, route_id, responsable_id, horaires)
    values ('relais',
            left(coalesce(nullif(m ->> 'point_nom', ''), 'Point relais de ' || coalesce(m ->> 'prenom', '')), 80),
            left(coalesce(m ->> 'commune', ''), 80),
            left(coalesce(m ->> 'region', ''), 80),
            v_route, new.id,
            left(coalesce(m ->> 'horaires', ''), 120));
  end if;

  return new;
end;
$$;

revoke execute on function public.creer_profil() from public, anon, authenticated;

drop trigger if exists apres_inscription on auth.users;
create trigger apres_inscription
  after insert on auth.users
  for each row execute function public.creer_profil();

-- ===== 06_parametres.sql =====
-- =====================================================================
-- AgriConnect — 06_parametres.sql                    (écrit par le Lot 6,
--                                                     exécuté par le Lot 2)
-- Valeurs de démonstration, modifiables depuis /admin/parametres.
-- Les vrais montants seront fixés après l'enquête de terrain.
-- =====================================================================

insert into public.parametres (cle, valeur, description) values
  ('taux_marge',                0.10,   'Marge sur le produit (0,10 = 10 %)'),
  ('taux_commission_transport', 0.10,   'Commission sur le transport (0,10 = 10 %)'),
  ('validite_lot_jours',        7,      'Durée de validité d''un lot vérifié, en jours'),
  ('duree_devis_heures',        2,      'Durée de validité d''un devis, en heures'),
  ('recherche_livreur_heures',  12,     'Durée de recherche d''un livreur, en heures'),
  ('remuneration_point_relais', 500,    'Rémunération du point relais par lot vérifié, en FCFA'),
  ('seuil_incidents',           3,      'Nombre d''incidents qui déclenche une alerte'),
  ('fonds_reserve_initial',     100000, 'Fonds de réserve de départ, en FCFA')
on conflict (cle) do update set valeur = excluded.valeur, description = excluded.description;

-- ===== 30_relais.sql =====
-- =====================================================================
-- AgriConnect — 30_relais.sql                                   (Lot 3)
-- Déclaration et vérification des lots, bons d'achat côté producteur,
-- contrôle à l'enlèvement. Réexécutable sans risque (create or replace).
-- =====================================================================

-- Catégorie d'un produit du lancement
create or replace function public.categorie_produit(p_produit text)
returns text
language sql immutable
as $$
  select case p_produit
    when 'oignon' then 'legumes'
    when 'pomme_de_terre' then 'legumes'
    when 'tomate' then 'legumes'
    when 'concombre' then 'legumes'
    when 'carotte' then 'legumes'
    when 'chou' then 'legumes'
    when 'poivron' then 'legumes'
    when 'salade' then 'legumes'
    when 'mil' then 'cereales'
    when 'mais' then 'cereales'
    when 'riz_local' then 'cereales'
    when 'niebe' then 'legumineuses'
    when 'arachide' then 'legumineuses'
  end
$$;

-- ---------------------------------------------------------------------
-- Étape 1 : déclaration d'un produit disponible
-- par le point relais (après l'appel du producteur) ou par le producteur
-- ---------------------------------------------------------------------
create or replace function public.declarer_lot(
  p_producteur_id uuid,
  p_produit text,
  p_unite text,
  p_poids_unitaire_kg numeric,
  p_quantite integer)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_role text := mon_role();
  v_prod producteurs%rowtype;
  v_id   uuid;
begin
  if v_role = 'producteur' then
    p_producteur_id := mon_producteur_id();
  elsif v_role <> 'point_relais' or v_role is null then
    raise exception 'Action réservée aux points relais et aux producteurs';
  end if;

  select * into v_prod from producteurs where id = p_producteur_id;
  if not found then
    raise exception 'Producteur introuvable';
  end if;
  if v_role = 'point_relais' and v_prod.point_relais_id is distinct from mon_point_relais() then
    raise exception 'Ce producteur n''est pas rattaché à votre point relais';
  end if;
  if not v_prod.qualifie then
    raise exception 'Ce producteur doit d''abord être qualifié par AgriConnect';
  end if;
  if v_prod.statut <> 'actif' then
    raise exception 'Ce producteur est suspendu';
  end if;
  if categorie_produit(p_produit) is null then
    raise exception 'Produit hors du lancement : %', p_produit;
  end if;
  if exists (
    select 1 from lots
    where producteur_id = v_prod.id and produit = p_produit and statut in ('declare', 'disponible')
  ) then
    raise exception 'Ce producteur a déjà un lot actif pour ce produit';
  end if;
  if p_unite not in ('kg', 'sac') then
    raise exception 'Unité inconnue';
  end if;
  if coalesce(p_quantite, 0) <= 0 or coalesce(p_poids_unitaire_kg, 0) <= 0 then
    raise exception 'La quantité et le poids doivent être supérieurs à 0';
  end if;
  if p_unite = 'kg' then
    p_poids_unitaire_kg := 1;
  end if;

  insert into lots (producteur_id, point_relais_id, produit, categorie, unite, poids_unitaire_kg,
                    quantite_declaree, statut)
  values (v_prod.id, v_prod.point_relais_id, p_produit, categorie_produit(p_produit), p_unite,
          p_poids_unitaire_kg, p_quantite, 'declare')
  returning id into v_id;

  return v_id;
end;
$$;

-- Enregistre les photos jointes lors de la déclaration (producteur ou point relais)
create or replace function public.enregistrer_photos_declaration(p_lot_id uuid, p_photos text[])
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_lot  lots%rowtype;
  v_role text := mon_role();
begin
  if coalesce(cardinality(p_photos), 0) = 0 then
    raise exception 'Ajoutez au moins une photo du lot';
  end if;
  select * into v_lot from lots where id = p_lot_id for update;
  if not found then
    raise exception 'Lot introuvable';
  end if;
  if v_lot.statut <> 'declare' then
    raise exception 'Ce lot a déjà été traité';
  end if;
  if not ((v_role = 'producteur' and v_lot.producteur_id = mon_producteur_id())
       or (v_role = 'point_relais' and v_lot.point_relais_id = mon_point_relais())) then
    raise exception 'Ce lot ne vous appartient pas';
  end if;
  update lots set photos = p_photos[1:3] where id = p_lot_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 2 : vérification par le point relais (photo, pesée, critères)
-- Le prix de vente est calculé ici, jamais saisi.
-- ---------------------------------------------------------------------
create or replace function public.verifier_lot(
  p_lot_id uuid,
  p_valider boolean,
  p_quantite integer default null,
  p_poids_pese_kg numeric default null,
  p_prix_achat_unitaire integer default null,
  p_criteres text[] default '{}',
  p_photos text[] default '{}',
  p_motif_refus text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_lot lots%rowtype;
begin
  if mon_role() is distinct from 'point_relais' then
    raise exception 'Action réservée aux points relais';
  end if;

  select * into v_lot from lots where id = p_lot_id for update;
  if not found or v_lot.point_relais_id is distinct from mon_point_relais() then
    raise exception 'Lot introuvable pour votre point relais';
  end if;
  if v_lot.statut <> 'declare' then
    raise exception 'Ce lot a déjà été vérifié';
  end if;

  if not p_valider then
    if coalesce(trim(p_motif_refus), '') = '' then
      raise exception 'Indiquez le motif du refus';
    end if;
    update lots set statut = 'refuse', motif_refus = trim(p_motif_refus),
                    verifie_par = auth.uid(), verifie_le = now(),
                    photos = coalesce(nullif(p_photos, '{}'), photos)
    where id = p_lot_id;
    return;
  end if;

  if coalesce(cardinality(p_photos), 0) = 0 then
    raise exception 'Ajoutez au moins une photo du lot';
  end if;
  if coalesce(cardinality(p_criteres), 0) = 0 then
    raise exception 'Cochez les critères vérifiés';
  end if;
  if coalesce(p_poids_pese_kg, 0) <= 0 then
    raise exception 'Indiquez le poids pesé';
  end if;
  if coalesce(p_prix_achat_unitaire, 0) <= 0 then
    raise exception 'Indiquez le prix producteur';
  end if;
  p_quantite := coalesce(p_quantite, v_lot.quantite_declaree);
  if p_quantite <= 0 then
    raise exception 'La quantité doit être supérieure à 0';
  end if;

  update lots set
    quantite_declaree   = p_quantite,
    poids_pese_kg       = p_poids_pese_kg,
    prix_achat_unitaire = p_prix_achat_unitaire,
    prix_vente_unitaire = round(p_prix_achat_unitaire * (1 + parametre('taux_marge')))::integer,
    criteres            = p_criteres,
    photos              = p_photos,
    quantite_disponible = p_quantite,
    quantite_reservee   = 0,
    verifie_par         = auth.uid(),
    verifie_le          = now(),
    valide_jusqu_au     = now() + make_interval(days => parametre('validite_lot_jours')::int),
    statut              = 'disponible'
  where id = p_lot_id;

  -- Rémunération simulée du point relais pour le lot vérifié
  perform enregistrer_mouvement('remuneration_point_relais', null, p_lot_id, 'point_relais',
                                auth.uid(), parametre('remuneration_point_relais')::integer, 'wave');
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 7 : le producteur (ou son point relais après l'avoir appelé)
-- confirme ou refuse le bon d'achat
-- ---------------------------------------------------------------------
create or replace function public.repondre_bon(p_bon_id uuid, p_accepte boolean, p_motif text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_bon bons_achat%rowtype;
  v_lot lots%rowtype;
  v_role text := mon_role();
begin
  select * into v_bon from bons_achat where id = p_bon_id for update;
  if not found then
    raise exception 'Bon d''achat introuvable';
  end if;
  select * into v_lot from lots where id = v_bon.lot_id;

  if not ((v_role = 'producteur' and v_bon.producteur_id = mon_producteur_id())
       or (v_role = 'point_relais' and v_lot.point_relais_id = mon_point_relais())) then
    raise exception 'Ce bon d''achat ne vous concerne pas';
  end if;
  if v_bon.statut <> 'emis' then
    raise exception 'Ce bon d''achat a déjà reçu une réponse';
  end if;

  if p_accepte then
    update bons_achat set statut = 'confirme', confirme_le = now() where id = p_bon_id;
    perform journaliser(v_bon.commande_id, 'payee',
      'Achat confirmé par le producteur : enlèvement au point relais');
  else
    update bons_achat set statut = 'refuse', motif = coalesce(nullif(trim(p_motif), ''), 'Producteur indisponible')
    where id = p_bon_id;
    -- Le producteur n'a plus ce lot : il sort du catalogue
    update lots set statut = 'retire', quantite_disponible = 0
    where id = v_bon.lot_id and statut in ('disponible', 'epuise');
    update producteurs set nb_incidents = nb_incidents + 1 where id = v_bon.producteur_id;
    insert into incidents (commande_id, type, partenaire_type, partenaire_id, description,
                           responsabilite, ouvert_par)
    values (v_bon.commande_id, 'autre', 'producteur', v_bon.producteur_id,
            'Refus du producteur : ' || coalesce(nullif(trim(p_motif), ''), 'Producteur indisponible'),
            'partenaire', auth.uid());
    perform journaliser(v_bon.commande_id, 'payee',
      'Producteur indisponible : AgriConnect le remplace par un producteur de réserve');
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 8 : contrôle à l'enlèvement par le point relais
-- Contrôle bon → producteur payé (simulé), commande « en transport »
-- ---------------------------------------------------------------------
create or replace function public.controler_enlevement(
  p_bon_id uuid,
  p_conforme boolean,
  p_poids_controle_kg numeric,
  p_photos text[],
  p_motif text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_bon bons_achat%rowtype;
  v_lot lots%rowtype;
  v_cmd commandes%rowtype;
begin
  if mon_role() is distinct from 'point_relais' then
    raise exception 'Action réservée aux points relais';
  end if;
  select * into v_bon from bons_achat where id = p_bon_id for update;
  if not found then
    raise exception 'Bon d''achat introuvable';
  end if;
  select * into v_lot from lots where id = v_bon.lot_id;
  if v_lot.point_relais_id is distinct from mon_point_relais() then
    raise exception 'Ce bon d''achat ne dépend pas de votre point relais';
  end if;
  select * into v_cmd from commandes where id = v_bon.commande_id for update;

  if v_bon.statut <> 'confirme' then
    raise exception 'Le producteur doit d''abord confirmer le bon d''achat';
  end if;
  if v_cmd.statut <> 'payee' or v_cmd.livreur_id is null then
    raise exception 'Cette commande n''est pas prête pour l''enlèvement';
  end if;
  if coalesce(cardinality(p_photos), 0) = 0 then
    raise exception 'Ajoutez au moins une photo de la marchandise';
  end if;
  if coalesce(p_poids_controle_kg, 0) <= 0 then
    raise exception 'Indiquez le poids contrôlé';
  end if;

  if p_conforme then
    update bons_achat set statut = 'enleve', poids_controle_kg = p_poids_controle_kg,
                          photos_enlevement = p_photos, controle_par = auth.uid()
    where id = p_bon_id;

    perform enregistrer_mouvement('paiement_producteur', v_cmd.id, v_bon.lot_id, 'producteur',
                                  v_bon.producteur_id, v_bon.montant, 'wave');

    update commandes set statut = 'en_transport' where id = v_cmd.id;
    perform journaliser(v_cmd.id, 'en_transport',
      'Marchandise contrôlée (' || p_poids_controle_kg || ' kg) et remise au livreur');
  else
    if coalesce(trim(p_motif), '') = '' then
      raise exception 'Indiquez le motif du refus';
    end if;
    update bons_achat set statut = 'non_conforme', poids_controle_kg = p_poids_controle_kg,
                          photos_enlevement = p_photos, controle_par = auth.uid(), motif = trim(p_motif)
    where id = p_bon_id;
    update producteurs set nb_incidents = nb_incidents + 1 where id = v_bon.producteur_id;
    insert into incidents (commande_id, type, partenaire_type, partenaire_id, description, photos,
                           responsabilite, ouvert_par)
    values (v_cmd.id, 'non_conforme', 'producteur', v_bon.producteur_id,
            'Refus à l''enlèvement : ' || trim(p_motif),
            array(select case when x ~ '^(/|http)' then x else 'enlevements:' || x end from unnest(p_photos) x),
            'partenaire', auth.uid());
    perform journaliser(v_cmd.id, 'payee',
      'Marchandise refusée au contrôle : AgriConnect remplace le producteur');
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Modification (quantité / renouvellement) et retrait manuel d'un lot
-- par son producteur ou son point relais
-- ---------------------------------------------------------------------
create or replace function public.modifier_lot(
  p_lot_id uuid,
  p_quantite_disponible integer default null,
  p_renouveler boolean default false)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_lot  lots%rowtype;
  v_prod producteurs%rowtype;
  v_role text := mon_role();
  v_qte  integer;
begin
  select * into v_lot from lots where id = p_lot_id for update;
  if not found then
    raise exception 'Lot introuvable';
  end if;
  if not ((v_role = 'producteur' and v_lot.producteur_id = mon_producteur_id())
       or (v_role = 'point_relais' and v_lot.point_relais_id = mon_point_relais())) then
    raise exception 'Ce lot ne vous appartient pas';
  end if;

  select * into v_prod from producteurs where id = v_lot.producteur_id;
  if not v_prod.qualifie or v_prod.statut <> 'actif' then
    raise exception 'Ce producteur doit être qualifié et actif';
  end if;

  if v_lot.statut = 'declare' then
    if coalesce(p_quantite_disponible, 0) <= 0 then
      raise exception 'La quantité doit être supérieure à 0';
    end if;
    update lots set quantite_declaree = p_quantite_disponible where id = p_lot_id;
    return;
  end if;

  if v_lot.statut not in ('disponible', 'epuise', 'expire', 'retire') or v_lot.verifie_le is null then
    raise exception 'Ce lot ne peut pas être modifié';
  end if;

  v_qte := coalesce(p_quantite_disponible, v_lot.quantite_disponible);
  if v_qte < 0 then
    raise exception 'La quantité ne peut pas être négative';
  end if;

  if coalesce(p_renouveler, false) then
    if v_qte <= 0 then
      raise exception 'Indiquez une quantité supérieure à 0 pour renouveler le lot';
    end if;
    if exists (
      select 1 from lots
      where producteur_id = v_lot.producteur_id and produit = v_lot.produit
        and statut in ('declare', 'disponible') and id <> p_lot_id
    ) then
      raise exception 'Un autre lot actif existe déjà pour ce produit';
    end if;
    update lots set
      quantite_disponible = v_qte,
      valide_jusqu_au     = now() + make_interval(days => parametre('validite_lot_jours')::int),
      statut              = 'disponible',
      motif_refus         = null
    where id = p_lot_id;
  else
    if v_lot.statut not in ('disponible', 'epuise') or v_lot.valide_jusqu_au <= now() then
      raise exception 'Ce lot n''est plus actif : renouvelez sa validité pour le remettre au catalogue';
    end if;
    update lots set
      quantite_disponible = v_qte,
      statut              = case when v_qte = 0 then 'epuise' else 'disponible' end
    where id = p_lot_id;
  end if;
end;
$$;

create or replace function public.retirer_lot(p_lot_id uuid, p_motif text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_lot  lots%rowtype;
  v_role text := mon_role();
begin
  select * into v_lot from lots where id = p_lot_id for update;
  if not found then
    raise exception 'Lot introuvable';
  end if;
  if not ((v_role = 'producteur' and v_lot.producteur_id = mon_producteur_id())
       or (v_role = 'point_relais' and v_lot.point_relais_id = mon_point_relais())) then
    raise exception 'Ce lot ne vous appartient pas';
  end if;

  if v_lot.statut = 'declare' then
    update lots set
      statut = 'refuse',
      motif_refus = coalesce(nullif(trim(p_motif), ''), 'Déclaration annulée')
    where id = p_lot_id;
  elsif v_lot.statut in ('disponible', 'epuise') then
    update lots set
      statut = 'retire',
      quantite_disponible = 0,
      motif_refus = nullif(trim(p_motif), '')
    where id = p_lot_id;
  else
    raise exception 'Ce lot est déjà retiré ou terminé';
  end if;
end;
$$;

-- Modification par le responsable des informations de son point relais
create or replace function public.modifier_mon_point_relais(
  p_nom text,
  p_commune text,
  p_region text,
  p_horaires text default null,
  p_route_id uuid default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_point points%rowtype;
begin
  if mon_role() is distinct from 'point_relais' then
    raise exception 'Action réservée aux points relais';
  end if;
  select * into v_point from points where id = mon_point_relais() for update;
  if not found then
    raise exception 'Point relais introuvable';
  end if;
  if coalesce(trim(p_nom), '') = '' or coalesce(trim(p_commune), '') = '' or coalesce(trim(p_region), '') = '' then
    raise exception 'Indiquez le nom, la commune et la région du point relais';
  end if;
  if p_route_id is not null and p_route_id is distinct from v_point.route_id
     and not exists (select 1 from routes where id = p_route_id and active) then
    raise exception 'Route inactive ou introuvable';
  end if;

  update points set
    nom      = left(trim(p_nom), 80),
    commune  = left(trim(p_commune), 80),
    region   = left(trim(p_region), 80),
    horaires = left(coalesce(trim(p_horaires), ''), 120),
    route_id = coalesce(p_route_id, route_id)
  where id = v_point.id;
end;
$$;

-- ---------------------------------------------------------------------
-- Vue du point relais : bons d'achat et enlèvements de ses lots
-- (sans données personnelles du client)
-- ---------------------------------------------------------------------
create or replace view public.v_enlevements as
select b.id as bon_id, b.statut as bon_statut, b.quantite, b.montant, b.created_at,
       b.confirme_le, b.poids_controle_kg, b.motif,
       c.id as commande_id, c.reference, c.statut as commande_statut, c.creneau,
       l.id as lot_id, l.produit, l.unite, l.poids_unitaire_kg,
       (b.quantite * l.poids_unitaire_kg) as poids_attendu_kg,
       pr.id as producteur_id, pr.prenom as producteur_prenom, pr.nom as producteur_nom,
       pr.telephone as producteur_telephone,
       lv.prenom as livreur_prenom
from bons_achat b
join lots l on l.id = b.lot_id
join commandes c on c.id = b.commande_id
join producteurs pr on pr.id = b.producteur_id
left join profils lv on lv.id = c.livreur_id
where l.point_relais_id = mon_point_relais();

revoke all on public.v_enlevements from public, anon, authenticated;
grant select on public.v_enlevements to authenticated;

revoke execute on function public.declarer_lot(uuid, text, text, numeric, integer) from public, anon;
revoke execute on function public.enregistrer_photos_declaration(uuid, text[]) from public, anon;
revoke execute on function public.verifier_lot(uuid, boolean, integer, numeric, integer, text[], text[], text)
  from public, anon;
revoke execute on function public.repondre_bon(uuid, boolean, text) from public, anon;
revoke execute on function public.controler_enlevement(uuid, boolean, numeric, text[], text) from public, anon;
revoke execute on function public.modifier_lot(uuid, integer, boolean) from public, anon;
revoke execute on function public.retirer_lot(uuid, text) from public, anon;
revoke execute on function public.modifier_mon_point_relais(text, text, text, text, uuid) from public, anon;
grant execute on function public.declarer_lot(uuid, text, text, numeric, integer),
  public.enregistrer_photos_declaration(uuid, text[]),
  public.verifier_lot(uuid, boolean, integer, numeric, integer, text[], text[], text),
  public.repondre_bon(uuid, boolean, text),
  public.controler_enlevement(uuid, boolean, numeric, text[], text),
  public.modifier_lot(uuid, integer, boolean),
  public.retirer_lot(uuid, text),
  public.modifier_mon_point_relais(text, text, text, text, uuid) to authenticated;

-- ===== 40_catalogue_commande.sql =====
-- =====================================================================
-- AgriConnect — 40_catalogue_commande.sql                       (Lot 4)
-- Catalogue public, commande avec réservation, expirations, notes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Catalogue public : lots vérifiés, disponibles et non expirés.
-- Colonnes publiques seulement : jamais le téléphone du producteur.
-- ---------------------------------------------------------------------
create or replace view public.v_catalogue as
select l.id, l.produit, l.categorie, l.unite, l.poids_unitaire_kg, l.poids_pese_kg,
       l.criteres, l.photos, l.prix_vente_unitaire, l.quantite_disponible,
       l.valide_jusqu_au, l.verifie_le,
       p.id as point_relais_id, p.nom as point_relais_nom, p.commune as point_relais_commune,
       p.region, p.route_id,
       pr.prenom as producteur_prenom, pr.village as producteur_village,
       pr.note_moyenne as producteur_note, pr.nb_notes as producteur_nb_notes,
       rp.note_moyenne as point_relais_note, rp.nb_notes as point_relais_nb_notes
from lots l
join points p on p.id = l.point_relais_id
join producteurs pr on pr.id = l.producteur_id
left join profils rp on rp.id = p.responsable_id
where l.statut = 'disponible'
  and l.valide_jusqu_au > now()
  and l.quantite_disponible > 0
  and pr.statut = 'actif'
  and pr.qualifie
  and coalesce(rp.statut, 'actif') = 'actif';

revoke all on public.v_catalogue from public, anon, authenticated;
grant select on public.v_catalogue to anon, authenticated;

-- ---------------------------------------------------------------------
-- Tarif de la grille pour une route, une destination et un poids
-- ---------------------------------------------------------------------
create or replace function public.trouver_tarif(
  p_route_id uuid, p_poids_kg numeric, p_point_retrait_id uuid, p_zone text)
returns tarifs
language sql stable security definer
set search_path = public
as $$
  select t.* from tarifs t
  where t.route_id = p_route_id
    and p_poids_kg > t.poids_min_kg and p_poids_kg <= t.poids_max_kg
    and ((p_point_retrait_id is not null and t.destination = 'point_retrait'
          and t.point_retrait_id = p_point_retrait_id)
      or (p_point_retrait_id is null and t.destination = 'domicile' and t.zone = p_zone))
  order by t.prix
  limit 1
$$;

-- Estimation indicative du transport (le prix définitif vient du devis)
create or replace function public.estimer_transport(
  p_lot_id uuid, p_quantite integer, p_point_retrait_id uuid default null, p_zone text default null)
returns integer
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_lot lots%rowtype;
  v_route uuid;
  v_tarif tarifs%rowtype;
begin
  select * into v_lot from lots where id = p_lot_id;
  if not found then
    return null;
  end if;
  select route_id into v_route from points where id = v_lot.point_relais_id;
  v_tarif := trouver_tarif(v_route, p_quantite * v_lot.poids_unitaire_kg, p_point_retrait_id, p_zone);
  return v_tarif.prix;
end;
$$;

-- Libère la quantité réservée par une commande non payée
create or replace function public.liberer_reservation(p_commande_id uuid, p_motif text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id for update;
  if v_cmd.statut not in ('en_attente_livreur', 'devis_envoye') then
    return;
  end if;
  update lots set
    quantite_reservee   = greatest(quantite_reservee - v_cmd.quantite, 0),
    quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                               then quantite_disponible + v_cmd.quantite else quantite_disponible end,
    statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                               then 'disponible' else statut end
  where id = v_cmd.lot_id;
  update commandes set statut = 'annulee' where id = p_commande_id;
  perform journaliser(p_commande_id, 'annulee', p_motif);
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 3 : le client commande ; la quantité est réservée
-- ---------------------------------------------------------------------
create or replace function public.creer_commande(
  p_lot_id uuid,
  p_quantite integer,
  p_mode_reception text,
  p_point_retrait_id uuid,
  p_zone text,
  p_adresse text,
  p_creneau text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_lot   lots%rowtype;
  v_route uuid;
  v_tarif tarifs%rowtype;
  v_poids numeric;
  v_id    uuid;
  v_ref   text;
begin
  if mon_role() is distinct from 'client' then
    raise exception 'Seuls les clients (banabanas, grossistes) peuvent commander';
  end if;

  select * into v_lot from lots where id = p_lot_id for update;
  if not found or v_lot.statut <> 'disponible' or v_lot.valide_jusqu_au <= now() then
    raise exception 'Ce lot n''est plus disponible';
  end if;
  if not exists (select 1 from v_catalogue where id = p_lot_id) then
    raise exception 'Ce lot n''est plus disponible';
  end if;
  if coalesce(p_quantite, 0) <= 0 then
    raise exception 'La quantité doit être supérieure à 0';
  end if;
  if p_quantite > v_lot.quantite_disponible then
    raise exception 'Quantité trop élevée : % disponible(s)', v_lot.quantite_disponible;
  end if;
  if coalesce(trim(p_creneau), '') = '' then
    raise exception 'Choisissez un créneau';
  end if;

  select route_id into v_route from points where id = v_lot.point_relais_id;
  v_poids := p_quantite * v_lot.poids_unitaire_kg;

  if p_mode_reception = 'point_retrait' then
    if not exists (select 1 from points where id = p_point_retrait_id and type = 'retrait'
                   and route_id = v_route) then
      raise exception 'Point de retrait inconnu sur cette route';
    end if;
    v_tarif := trouver_tarif(v_route, v_poids, p_point_retrait_id, null);
    p_zone := null;
    p_adresse := null;
  elsif p_mode_reception = 'domicile' then
    -- Règle 9 : livraison à domicile seulement dans une zone couverte,
    -- avec une adresse validée avant le paiement
    if coalesce(trim(p_adresse), '') = '' then
      raise exception 'Indiquez l''adresse de livraison';
    end if;
    if not exists (select 1 from tarifs where route_id = v_route and destination = 'domicile'
                   and zone = p_zone) then
      raise exception 'Cette zone n''est pas couverte par la livraison à domicile';
    end if;
    v_tarif := trouver_tarif(v_route, v_poids, null, p_zone);
    p_point_retrait_id := null;
  else
    raise exception 'Mode de réception inconnu';
  end if;

  if v_tarif.id is null then
    raise exception 'Aucun tarif de transport pour % kg vers cette destination', v_poids;
  end if;

  -- Réservation de la quantité
  update lots set
    quantite_disponible = quantite_disponible - p_quantite,
    quantite_reservee   = quantite_reservee + p_quantite,
    statut = case when quantite_disponible - p_quantite = 0 then 'epuise' else statut end
  where id = p_lot_id;

  v_ref := 'AC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('commande_seq')::text, 4, '0');

  insert into commandes (reference, client_id, lot_id, quantite, mode_reception, point_retrait_id,
                         zone, adresse, tarif_id, creneau, reservation_expire_le, statut)
  values (v_ref, auth.uid(), p_lot_id, p_quantite, p_mode_reception, p_point_retrait_id,
          p_zone, nullif(trim(p_adresse), ''), v_tarif.id, trim(p_creneau),
          now() + make_interval(hours => parametre('recherche_livreur_heures')::int),
          'en_attente_livreur')
  returning id into v_id;

  perform journaliser(v_id, 'en_attente_livreur', 'Commande passée : quantité réservée, recherche d''un livreur');
  return v_id;
end;
$$;

-- Annulation par le client (avant paiement, ou après paiement avant enlèvement)
create or replace function public.annuler_commande(p_commande_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;

  if v_cmd.statut in ('en_attente_livreur', 'devis_envoye') then
    perform liberer_reservation(p_commande_id, 'Commande annulée par le client avant le paiement');
    return;
  end if;

  if v_cmd.statut = 'payee' then
    if exists (select 1 from bons_achat where commande_id = p_commande_id and statut = 'enleve') then
      raise exception 'Impossible d''annuler : la marchandise a déjà été enlevée';
    end if;

    for v_bon in
      select * from bons_achat where commande_id = p_commande_id and statut in ('emis', 'confirme') for update
    loop
      update lots set
        quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                                   then quantite_disponible + v_bon.quantite else quantite_disponible end,
        statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                                   then 'disponible' else statut end
      where id = v_bon.lot_id;
      update bons_achat set statut = 'annule', motif = 'Commande annulée par le client'
      where id = v_bon.id;
    end loop;

    update incidents set
      statut = 'traite',
      decision = 'Commande annulée et remboursée au client',
      traite_le = now()
    where commande_id = p_commande_id and statut = 'ouvert' and partenaire_type = 'producteur';

    update commandes set statut = 'remboursee' where id = p_commande_id;
    perform enregistrer_mouvement('remboursement', p_commande_id, null, 'client', auth.uid(),
                                  v_cmd.total_livre, coalesce(v_cmd.moyen_paiement, 'wave'));
    perform journaliser(p_commande_id, 'remboursee',
      'Commande annulée par le client avant enlèvement : remboursement effectué (simulé)');
    return;
  end if;

  raise exception 'Cette commande ne peut plus être annulée';
end;
$$;

-- ---------------------------------------------------------------------
-- Retire les lots expirés et libère les réservations et devis dépassés.
-- Appelée à l'ouverture du catalogue et des commandes (même par un visiteur).
-- ---------------------------------------------------------------------
create or replace function public.liberer_expires()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select id, statut from commandes
    where (statut = 'en_attente_livreur' and reservation_expire_le < now())
       or (statut = 'devis_envoye' and devis_expire_le < now())
    for update skip locked
  loop
    perform liberer_reservation(r.id,
      case when r.statut = 'en_attente_livreur'
           then 'Aucun livreur trouvé à temps : commande annulée, quantité libérée'
           else 'Devis expiré : commande annulée, quantité libérée' end);
  end loop;

  update lots set statut = 'expire'
  where statut in ('disponible', 'epuise') and valide_jusqu_au < now();
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 9 : le client note le livreur, le producteur et le point relais
-- ---------------------------------------------------------------------
create or replace function public.recalculer_note(p_cible_type text, p_cible_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_moy numeric;
  v_nb  integer;
begin
  select round(avg(note)::numeric, 2), count(*) into v_moy, v_nb
  from notes where cible_type = p_cible_type and cible_id = p_cible_id;
  if p_cible_type = 'producteur' then
    update producteurs set note_moyenne = coalesce(v_moy, 0), nb_notes = v_nb where id = p_cible_id;
  else
    update profils set note_moyenne = coalesce(v_moy, 0), nb_notes = v_nb where id = p_cible_id;
  end if;
end;
$$;

create or replace function public.noter_commande(
  p_commande_id uuid,
  p_note_livreur integer,
  p_note_producteur integer,
  p_note_point_relais integer,
  p_commentaire text default '')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
  v_relais uuid;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut <> 'livree' then
    raise exception 'Vous pourrez noter le service après la livraison';
  end if;
  if exists (select 1 from notes where commande_id = p_commande_id) then
    raise exception 'Cette commande a déjà été notée';
  end if;
  if p_note_livreur not between 1 and 5 or p_note_producteur not between 1 and 5
     or p_note_point_relais not between 1 and 5 then
    raise exception 'Chaque note va de 1 à 5 étoiles';
  end if;

  select * into v_bon from bons_achat where commande_id = p_commande_id and statut = 'enleve'
  order by created_at desc limit 1;
  select p.responsable_id into v_relais from lots l join points p on p.id = l.point_relais_id
  where l.id = v_bon.lot_id;

  insert into notes (commande_id, auteur_id, cible_type, cible_id, note, commentaire) values
    (p_commande_id, auth.uid(), 'livreur', v_cmd.livreur_id, p_note_livreur, left(coalesce(p_commentaire, ''), 500)),
    (p_commande_id, auth.uid(), 'producteur', v_bon.producteur_id, p_note_producteur, ''),
    (p_commande_id, auth.uid(), 'point_relais', coalesce(v_relais, v_bon.lot_id), p_note_point_relais, '');

  perform recalculer_note('livreur', v_cmd.livreur_id);
  perform recalculer_note('producteur', v_bon.producteur_id);
  if v_relais is not null then
    perform recalculer_note('point_relais', v_relais);
  end if;

  update commandes set statut = 'cloturee' where id = p_commande_id;
  perform journaliser(p_commande_id, 'cloturee', 'Service noté par le client : commande clôturée');
end;
$$;

-- Compteurs publics de la page d'accueil (aucune donnée personnelle)
create or replace function public.stats_accueil()
returns json
language sql stable security definer
set search_path = public
as $$
  select json_build_object(
    'lots_disponibles',      (select count(*) from v_catalogue),
    'producteurs_qualifies', (select count(*) from producteurs where qualifie and statut = 'actif'),
    'points_relais',         (select count(*) from points where type = 'relais'),
    'livraisons_reussies',   (select count(*) from commandes where statut in ('livree', 'cloturee'))
  );
$$;

revoke execute on function public.trouver_tarif(uuid, numeric, uuid, text) from public, anon, authenticated;
revoke execute on function public.liberer_reservation(uuid, text) from public, anon, authenticated;
revoke execute on function public.recalculer_note(text, uuid) from public, anon, authenticated;
revoke execute on function public.creer_commande(uuid, integer, text, uuid, text, text, text) from public, anon;
revoke execute on function public.annuler_commande(uuid) from public, anon;
revoke execute on function public.noter_commande(uuid, integer, integer, integer, text) from public, anon;
grant execute on function public.creer_commande(uuid, integer, text, uuid, text, text, text),
  public.annuler_commande(uuid),
  public.noter_commande(uuid, integer, integer, integer, text) to authenticated;
grant execute on function public.estimer_transport(uuid, integer, uuid, text),
  public.liberer_expires(),
  public.stats_accueil() to anon, authenticated;

-- ===== 50_livraison.sql =====
-- =====================================================================
-- AgriConnect — 50_livraison.sql                                (Lot 5)
-- Missions des livreurs, devis, paiement simulé, code de retrait,
-- bon d'achat, suivi, livraison, client absent, contestation.
-- =====================================================================

-- Règle 1 : aucun bon d'achat sans commande payée (contrôlé par la base)
create or replace function public.verifier_bon_paye()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (select 1 from commandes where id = new.commande_id and paye_le is not null) then
    raise exception 'Aucun bon d''achat sans paiement du client';
  end if;
  return new;
end;
$$;

drop trigger if exists bon_seulement_si_paye on public.bons_achat;
create trigger bon_seulement_si_paye
  before insert on public.bons_achat
  for each row execute function public.verifier_bon_paye();

-- ---------------------------------------------------------------------
-- Missions visibles par le livreur connecté : celles qui attendent un
-- livreur sur sa route (dans sa capacité) et celles qu'il a acceptées.
-- Le point d'enlèvement suit le bon d'achat en cours (remplacement).
-- ---------------------------------------------------------------------
create or replace view public.v_missions as
select c.id, c.reference, c.statut, c.quantite, c.creneau, c.mode_reception, c.zone,
       case when c.livreur_id = auth.uid() then c.adresse end as adresse,
       c.reservation_expire_le, c.devis_expire_le, c.created_at,
       c.livreur_id, c.prix_transport, c.commission_transport, c.montant_livreur,
       l.produit, l.unite, (c.quantite * l.poids_unitaire_kg) as poids_kg,
       pe.nom as enlevement_nom, pe.commune as enlevement_commune, pe.region as enlevement_region,
       pt.nom as retrait_nom, pt.commune as retrait_commune,
       t.prix as tarif_grille,
       case when c.livreur_id = auth.uid() then cl.prenom end as client_prenom,
       case when c.livreur_id = auth.uid() then cl.telephone end as client_telephone,
       b.id as bon_id, b.statut as bon_statut,
       coalesce((select cr.nb_essais from codes_retrait cr where cr.commande_id = c.id), 0) as code_essais
from commandes c
left join lateral (
  select bb.* from bons_achat bb
  where bb.commande_id = c.id and bb.statut in ('emis', 'confirme', 'enleve')
  order by bb.created_at desc limit 1
) b on true
join lots l on l.id = coalesce(b.lot_id, c.lot_id)
join points pe on pe.id = l.point_relais_id
left join points pt on pt.id = c.point_retrait_id
left join tarifs t on t.id = c.tarif_id
join profils cl on cl.id = c.client_id
where mon_role() = 'livreur'
  and (
    c.livreur_id = auth.uid()
    or (c.statut = 'en_attente_livreur'
        and c.reservation_expire_le > now()
        and pe.route_id = (select route_id from profils where id = auth.uid())
        and coalesce((select capacite_kg from profils where id = auth.uid()), 1000000)
            >= c.quantite * l.poids_unitaire_kg)
  );

revoke all on public.v_missions from public, anon, authenticated;
grant select on public.v_missions to authenticated;

-- ---------------------------------------------------------------------
-- Commandes du client connecté, avec le produit, le point de retrait et
-- le prénom du livreur (sans prix d'achat ni marge).
-- Suit le bon d'achat actif en cas de remplacement de producteur.
-- ---------------------------------------------------------------------
create or replace view public.v_commandes_client as
select c.id, c.reference, c.statut, c.quantite, c.mode_reception, c.zone, c.adresse, c.creneau,
       c.prix_produits, c.prix_transport, c.total_livre, c.reservation_expire_le, c.devis_expire_le,
       c.moyen_paiement, c.paye_le, c.photos_livraison, c.created_at,
       l_orig.produit, l_orig.unite, l_orig.poids_unitaire_kg, l_orig.prix_vente_unitaire,
       l_actuel.photos[1] as photo,
       (c.quantite * l_orig.poids_unitaire_kg) as poids_kg,
       pt.nom as retrait_nom, pt.commune as retrait_commune, pt.horaires as retrait_horaires,
       pe.commune as enlevement_commune,
       lv.prenom as livreur_prenom,
       exists (select 1 from notes n where n.commande_id = c.id) as notee,
       exists (select 1 from incidents i where i.commande_id = c.id and i.statut = 'ouvert'
               and i.ouvert_par = auth.uid()) as contestation_ouverte,
       b.statut as bon_statut,
       (b.id is null and c.statut = 'payee'
        and exists (select 1 from bons_achat bb where bb.commande_id = c.id
                    and bb.statut in ('refuse', 'non_conforme'))) as attente_remplacement,
       (b.id is not null
        and exists (select 1 from bons_achat bb where bb.commande_id = c.id
                    and bb.statut in ('refuse', 'non_conforme'))) as producteur_remplace,
       coalesce((select cr.nb_essais from codes_retrait cr where cr.commande_id = c.id), 0) as code_essais
from commandes c
join lots l_orig on l_orig.id = c.lot_id
left join lateral (
  select bb.* from bons_achat bb
  where bb.commande_id = c.id and bb.statut in ('emis', 'confirme', 'enleve')
  order by bb.created_at desc limit 1
) b on true
join lots l_actuel on l_actuel.id = coalesce(b.lot_id, c.lot_id)
join points pe on pe.id = l_actuel.point_relais_id
left join points pt on pt.id = c.point_retrait_id
left join profils lv on lv.id = c.livreur_id
where c.client_id = auth.uid();

revoke all on public.v_commandes_client from public, anon, authenticated;
grant select on public.v_commandes_client to authenticated;

-- Vue admin du nombre d'essais sur les codes de retrait (sans jamais exposer le code secret)
create or replace view public.v_codes_admin as
select cr.commande_id, cr.nb_essais
from codes_retrait cr
where est_admin();

revoke all on public.v_codes_admin from public, anon, authenticated;
grant select on public.v_codes_admin to authenticated;

-- ---------------------------------------------------------------------
-- Étapes 4 et 5 : le premier livreur qui accepte est retenu ; le prix du
-- transport vient de la grille ; la base calcule le devis (prix livré).
-- ---------------------------------------------------------------------
create or replace function public.accepter_mission(p_commande_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd    commandes%rowtype;
  v_lot    lots%rowtype;
  v_tarif  tarifs%rowtype;
  v_moi    profils%rowtype;
  v_route  uuid;
  v_comm   integer;
  v_pp     integer;
  v_mp     integer;
begin
  if mon_role() is distinct from 'livreur' then
    raise exception 'Action réservée aux livreurs partenaires';
  end if;
  select * into v_moi from profils where id = auth.uid();

  -- Verrou : si deux livreurs acceptent en même temps, un seul est retenu
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found then
    raise exception 'Mission introuvable';
  end if;
  if v_cmd.statut <> 'en_attente_livreur' then
    raise exception 'Cette mission a déjà été acceptée par un autre livreur ou annulée';
  end if;
  if v_cmd.reservation_expire_le <= now() then
    raise exception 'La recherche de livreur pour cette commande est terminée';
  end if;

  select * into v_lot from lots where id = v_cmd.lot_id;
  select route_id into v_route from points where id = v_lot.point_relais_id;
  if v_moi.route_id is distinct from v_route then
    raise exception 'Cette mission n''est pas sur votre route';
  end if;
  if v_moi.capacite_kg is not null and v_moi.capacite_kg < v_cmd.quantite * v_lot.poids_unitaire_kg then
    raise exception 'Cette mission dépasse votre capacité de transport';
  end if;

  select * into v_tarif from tarifs where id = v_cmd.tarif_id;
  if not found then
    raise exception 'Tarif de transport introuvable : contactez AgriConnect';
  end if;

  v_comm := round(v_tarif.prix * parametre('taux_commission_transport'))::integer;
  v_pp   := v_cmd.quantite * v_lot.prix_vente_unitaire;
  v_mp   := v_cmd.quantite * v_lot.prix_achat_unitaire;

  update commandes set
    livreur_id           = auth.uid(),
    prix_produits        = v_pp,
    montant_producteur   = v_mp,
    marge                = v_pp - v_mp,
    prix_transport       = v_tarif.prix,
    commission_transport = v_comm,
    montant_livreur      = v_tarif.prix - v_comm,
    total_livre          = v_pp + v_tarif.prix,
    devis_expire_le      = now() + make_interval(hours => parametre('duree_devis_heures')::int),
    statut               = 'devis_envoye'
  where id = p_commande_id;

  perform journaliser(p_commande_id, 'devis_envoye',
    'Livreur trouvé : devis envoyé au client (' || (v_pp + v_tarif.prix) || ' FCFA livrés)');
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 6 : paiement simulé (Wave ou Orange Money), avant tout achat.
-- Renvoie {ok, message, reference, code}.
-- ---------------------------------------------------------------------
create or replace function public.payer_commande(p_commande_id uuid, p_moyen text, p_telephone text)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_lot  lots%rowtype;
  v_tel  text := regexp_replace(coalesce(p_telephone, ''), '[^0-9]', '', 'g');
  v_code text;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut <> 'devis_envoye' then
    raise exception 'Cette commande n''attend pas de paiement';
  end if;

  -- Règle 4 : un devis expiré ne peut plus être payé ; la quantité revient au lot
  if v_cmd.devis_expire_le <= now() then
    perform liberer_reservation(p_commande_id, 'Devis expiré : paiement refusé, quantité libérée');
    return json_build_object('ok', false,
      'message', 'Le devis a expiré : le paiement est refusé et la commande est annulée. Vous pouvez commander à nouveau.');
  end if;

  if p_moyen not in ('wave', 'orange_money') then
    raise exception 'Choisissez Wave ou Orange Money';
  end if;
  if length(v_tel) = 12 and left(v_tel, 3) = '221' then
    v_tel := substr(v_tel, 4);
  end if;
  if v_tel !~ '^7[0-9]{8}$' then
    raise exception 'Numéro de téléphone invalide (9 chiffres, ex. 77 123 45 67)';
  end if;

  update commandes set statut = 'payee', paye_le = now(), moyen_paiement = p_moyen
  where id = p_commande_id;

  -- La quantité réservée est maintenant vendue
  update lots set quantite_reservee = greatest(quantite_reservee - v_cmd.quantite, 0)
  where id = v_cmd.lot_id
  returning * into v_lot;

  perform enregistrer_mouvement('paiement_client', p_commande_id, v_cmd.lot_id, 'agriconnect', null,
                                v_cmd.total_livre, p_moyen);

  -- Code de retrait à 6 chiffres, remis au client seulement
  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into codes_retrait (commande_id, code) values (p_commande_id, v_code);

  -- Étape 7 : AgriConnect achète au producteur, seulement maintenant
  insert into bons_achat (commande_id, lot_id, producteur_id, quantite, montant, statut)
  values (p_commande_id, v_cmd.lot_id, v_lot.producteur_id, v_cmd.quantite, v_cmd.montant_producteur, 'emis');

  perform journaliser(p_commande_id, 'payee',
    'Paiement reçu (simulé, ' || case p_moyen when 'wave' then 'Wave' else 'Orange Money' end
    || ') : bon d''achat envoyé au producteur');

  return json_build_object('ok', true, 'reference', v_cmd.reference, 'code', v_code,
                           'message', 'Paiement reçu');
end;
$$;

-- Le livreur ajoute une étape de suivi pendant le transport
create or replace function public.ajouter_suivi(p_commande_id uuid, p_etape text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not exists (select 1 from commandes where id = p_commande_id and livreur_id = auth.uid()
                 and statut = 'en_transport') then
    raise exception 'Cette commande n''est pas en transport avec vous';
  end if;
  if coalesce(trim(p_etape), '') = '' then
    raise exception 'Indiquez l''étape';
  end if;
  perform journaliser(p_commande_id, 'en_transport', left(trim(p_etape), 200));
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 9 : livraison confirmée par le code du client et des photos.
-- Renvoie {ok, message} ; 5 essais au plus.
-- ---------------------------------------------------------------------
create or replace function public.confirmer_livraison(p_commande_id uuid, p_code text, p_photos text[])
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_code codes_retrait%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.livreur_id is distinct from auth.uid() or mon_role() is distinct from 'livreur' then
    raise exception 'Cette livraison ne vous est pas attribuée';
  end if;
  if v_cmd.statut <> 'en_transport' then
    raise exception 'Cette commande n''est pas en transport';
  end if;
  if coalesce(cardinality(p_photos), 0) = 0 then
    raise exception 'Ajoutez au moins une photo de la livraison';
  end if;

  select * into v_code from codes_retrait where commande_id = p_commande_id for update;
  if v_code.nb_essais >= 5 then
    return json_build_object('ok', false,
      'message', 'Trop d''essais : contactez AgriConnect pour débloquer la livraison');
  end if;
  if trim(coalesce(p_code, '')) <> v_code.code then
    update codes_retrait set nb_essais = nb_essais + 1 where commande_id = p_commande_id;
    return json_build_object('ok', false,
      'message', 'Code incorrect. Essais restants : ' || (4 - v_code.nb_essais));
  end if;

  update commandes set statut = 'livree', photos_livraison = p_photos where id = p_commande_id;
  perform enregistrer_mouvement('paiement_livreur', p_commande_id, null, 'livreur', auth.uid(),
                                v_cmd.montant_livreur, 'wave');
  perform journaliser(p_commande_id, 'livree', 'Livraison confirmée par le code du client');
  return json_build_object('ok', true, 'message', 'Livraison confirmée');
end;
$$;

-- Client absent : dépôt au point de retrait, sans remboursement (règle 10)
create or replace function public.declarer_client_absent(p_commande_id uuid, p_photos text[])
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd   commandes%rowtype;
  v_point uuid;
begin
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.livreur_id is distinct from auth.uid() or mon_role() is distinct from 'livreur' then
    raise exception 'Cette livraison ne vous est pas attribuée';
  end if;
  if v_cmd.statut <> 'en_transport' then
    raise exception 'Cette commande n''est pas en transport';
  end if;
  if coalesce(cardinality(p_photos), 0) = 0 then
    raise exception 'Ajoutez une photo du dépôt';
  end if;

  v_point := v_cmd.point_retrait_id;
  if v_point is null then
    select p.id into v_point from points p
    join lots l on l.id = v_cmd.lot_id
    join points pr on pr.id = l.point_relais_id
    where p.type = 'retrait' and p.route_id = pr.route_id
    order by p.created_at limit 1;
  end if;

  update commandes set statut = 'deposee_point_retrait', point_retrait_id = v_point,
                       photos_livraison = p_photos
  where id = p_commande_id;

  -- Le livreur a fait sa part : il est payé
  perform enregistrer_mouvement('paiement_livreur', p_commande_id, null, 'livreur', auth.uid(),
                                v_cmd.montant_livreur, 'wave');

  insert into incidents (commande_id, type, partenaire_type, partenaire_id, description, photos,
                         responsabilite, ouvert_par)
  values (p_commande_id, 'client_absent', 'livreur', auth.uid(),
          'Client absent à la livraison : marchandise déposée au point de retrait',
          array(select case when x ~ '^(/|http)' then x else 'livraisons:' || x end from unnest(p_photos) x),
          'client', auth.uid());

  perform journaliser(p_commande_id, 'deposee_point_retrait',
    'Client absent : marchandise déposée au point de retrait, sans remboursement');
end;
$$;

-- Le client confirme avoir récupéré sa marchandise déposée au point de retrait
create or replace function public.confirmer_reception_retrait(p_commande_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut <> 'deposee_point_retrait' then
    raise exception 'Cette commande n''est pas en attente de retrait';
  end if;

  update commandes set statut = 'cloturee' where id = p_commande_id;
  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'client'),
    decision = 'Réception au point de retrait confirmée par le client',
    traite_le = now()
  where commande_id = p_commande_id and type = 'client_absent' and statut = 'ouvert';

  perform journaliser(p_commande_id, 'cloturee', 'Marchandise récupérée par le client au point de retrait');
end;
$$;

-- Contestation par le client, avec photos : ouvre un incident imputé au bon partenaire
drop function if exists public.contester_commande(uuid, text, text, text[]);
create or replace function public.contester_commande(
  p_commande_id uuid, p_type text, p_description text, p_photos text[] default '{}',
  p_partenaire_type text default null)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd      commandes%rowtype;
  v_bon      bons_achat%rowtype;
  v_lot      lots%rowtype;
  v_relais   uuid;
  v_cible    text;
  v_cible_id uuid;
  v_id       uuid;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid();
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut not in ('payee', 'en_transport', 'livree', 'deposee_point_retrait') then
    raise exception 'Cette commande ne peut pas être contestée';
  end if;
  if p_type not in ('retard', 'perte', 'non_conforme', 'autre') then
    raise exception 'Type de contestation inconnu';
  end if;
  if p_partenaire_type is not null and p_partenaire_type not in ('producteur', 'point_relais', 'livreur') then
    raise exception 'Type de partenaire inconnu';
  end if;
  if coalesce(trim(p_description), '') = '' then
    raise exception 'Décrivez le problème';
  end if;
  if exists (select 1 from incidents where commande_id = p_commande_id and statut = 'ouvert'
             and ouvert_par = auth.uid()) then
    raise exception 'Une contestation est déjà en cours pour cette commande';
  end if;

  select * into v_bon from bons_achat
  where commande_id = p_commande_id and statut in ('enleve', 'confirme', 'emis')
  order by created_at desc limit 1;
  select * into v_lot from lots where id = coalesce(v_bon.lot_id, v_cmd.lot_id);
  select responsable_id into v_relais from points where id = v_lot.point_relais_id;

  v_cible := coalesce(nullif(trim(p_partenaire_type), ''), case
    when p_type = 'non_conforme' then 'producteur'
    when p_type in ('retard', 'perte') then
      case when v_cmd.livreur_id is not null and v_cmd.statut in ('en_transport', 'livree', 'deposee_point_retrait')
           then 'livreur' else 'point_relais' end
    else null
  end);

  if v_cible = 'livreur' then
    v_cible_id := v_cmd.livreur_id;
  elsif v_cible = 'producteur' then
    v_cible_id := coalesce(v_bon.producteur_id, v_lot.producteur_id);
  elsif v_cible = 'point_relais' then
    v_cible_id := v_relais;
  end if;
  if v_cible_id is null then
    v_cible := null;
  end if;

  insert into incidents (commande_id, type, partenaire_type, partenaire_id, description, photos, ouvert_par)
  values (p_commande_id, p_type, v_cible, v_cible_id, left(trim(p_description), 1000),
          array(select case when x ~ '^(/|http)' then x else 'incidents:' || x end
                from unnest(coalesce(p_photos, '{}')) x),
          auth.uid())
  returning id into v_id;

  perform journaliser(p_commande_id, v_cmd.statut, 'Contestation ouverte par le client');
  return v_id;
end;
$$;

revoke execute on function public.verifier_bon_paye() from public, anon, authenticated;
revoke execute on function public.accepter_mission(uuid) from public, anon;
revoke execute on function public.payer_commande(uuid, text, text) from public, anon;
revoke execute on function public.ajouter_suivi(uuid, text) from public, anon;
revoke execute on function public.confirmer_livraison(uuid, text, text[]) from public, anon;
revoke execute on function public.declarer_client_absent(uuid, text[]) from public, anon;
revoke execute on function public.confirmer_reception_retrait(uuid) from public, anon;
revoke execute on function public.contester_commande(uuid, text, text, text[], text) from public, anon;
grant execute on function public.accepter_mission(uuid), public.payer_commande(uuid, text, text),
  public.ajouter_suivi(uuid, text), public.confirmer_livraison(uuid, text, text[]),
  public.declarer_client_absent(uuid, text[]), public.confirmer_reception_retrait(uuid),
  public.contester_commande(uuid, text, text, text[], text)
  to authenticated;

-- ===== 60_admin.sql =====
-- =====================================================================
-- AgriConnect — 60_admin.sql                                    (Lot 6)
-- Remplacement d'un producteur, incidents et remboursements,
-- qualification et suspension des partenaires, tableau de bord.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Règle 7 : remplacer un producteur défaillant par un lot de réserve
-- du même produit. Le prix payé par le client ne change pas.
-- ---------------------------------------------------------------------
create or replace function public.remplacer_producteur(p_bon_id uuid, p_lot_reserve_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_bon     bons_achat%rowtype;
  v_cmd     commandes%rowtype;
  v_ancien  lots%rowtype;
  v_reserve lots%rowtype;
  v_qte integer;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;

  select * into v_bon from bons_achat where id = p_bon_id for update;
  if not found or v_bon.statut not in ('refuse', 'non_conforme') then
    raise exception 'Seul un bon refusé ou non conforme peut être remplacé';
  end if;
  select * into v_cmd from commandes where id = v_bon.commande_id for update;
  if v_cmd.statut <> 'payee' then
    raise exception 'La commande n''attend plus de producteur';
  end if;
  if exists (select 1 from bons_achat where commande_id = v_cmd.id and statut in ('emis', 'confirme', 'enleve')) then
    raise exception 'Cette commande a déjà un bon d''achat en cours';
  end if;

  select * into v_ancien from lots where id = v_bon.lot_id;
  select * into v_reserve from lots where id = p_lot_reserve_id for update;
  if not found or v_reserve.statut <> 'disponible' or v_reserve.valide_jusqu_au <= now() then
    raise exception 'Le lot de réserve n''est pas disponible';
  end if;
  if v_reserve.produit <> v_ancien.produit then
    raise exception 'Le lot de réserve doit être du même produit';
  end if;
  if v_reserve.producteur_id = v_bon.producteur_id then
    raise exception 'Choisissez un autre producteur';
  end if;
  if v_reserve.quantite_disponible * v_reserve.poids_unitaire_kg < v_bon.quantite * v_ancien.poids_unitaire_kg then
    raise exception 'Quantité insuffisante dans le lot de réserve';
  end if;
  if not exists (select 1 from producteurs where id = v_reserve.producteur_id and qualifie and statut = 'actif') then
    raise exception 'Le producteur de réserve doit être qualifié et actif';
  end if;
  if (select route_id from points where id = v_reserve.point_relais_id)
     is distinct from (select route_id from points where id = v_ancien.point_relais_id) then
    raise exception 'Le lot de réserve doit être sur la même route';
  end if;

  -- Même poids que la commande, au prix producteur du lot de réserve
  v_qte := ceil(v_bon.quantite * v_ancien.poids_unitaire_kg / v_reserve.poids_unitaire_kg)::integer;
  update lots set
    quantite_disponible = quantite_disponible - v_qte,
    statut = case when quantite_disponible - v_qte = 0 then 'epuise' else statut end
  where id = p_lot_reserve_id;

  insert into bons_achat (commande_id, lot_id, producteur_id, quantite, montant, statut)
  values (v_cmd.id, p_lot_reserve_id, v_reserve.producteur_id, v_qte,
          v_qte * v_reserve.prix_achat_unitaire, 'emis');

  -- AgriConnect absorbe l'écart de prix : la marge est recalculée
  update commandes set
    montant_producteur = v_qte * v_reserve.prix_achat_unitaire,
    marge = prix_produits - v_qte * v_reserve.prix_achat_unitaire
  where id = v_cmd.id;

  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'partenaire'),
    decision = 'Producteur remplacé par un lot de réserve',
    traite_le = now()
  where commande_id = v_cmd.id
    and statut = 'ouvert'
    and partenaire_type = 'producteur'
    and (description like 'Refus du producteur : %' or description like 'Refus à l''enlèvement%');

  perform journaliser(v_cmd.id, 'payee', 'Producteur remplacé : nouveau bon d''achat sur un lot de réserve');
end;
$$;

-- Remboursement direct par l'admin si aucun producteur de réserve n'est disponible
create or replace function public.rembourser_commande(
  p_commande_id uuid, p_decision text default 'Aucun lot de réserve disponible')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.paye_le is null or v_cmd.statut <> 'payee' then
    raise exception 'Cette commande ne peut pas être remboursée ici';
  end if;
  if exists (select 1 from bons_achat where commande_id = p_commande_id and statut = 'enleve') then
    raise exception 'La marchandise a déjà été enlevée';
  end if;

  for v_bon in
    select * from bons_achat where commande_id = p_commande_id and statut in ('emis', 'confirme') for update
  loop
    update lots set
      quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                                 then quantite_disponible + v_bon.quantite else quantite_disponible end,
      statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                                 then 'disponible' else statut end
    where id = v_bon.lot_id;
    update bons_achat set statut = 'annule', motif = left(trim(p_decision), 200) where id = v_bon.id;
  end loop;

  update commandes set statut = 'remboursee' where id = p_commande_id;
  perform enregistrer_mouvement('remboursement', p_commande_id, null, 'client', v_cmd.client_id,
                                v_cmd.total_livre, coalesce(v_cmd.moyen_paiement, 'wave'));

  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'partenaire'),
    decision = coalesce(nullif(trim(p_decision), ''), 'Client remboursé faute de producteur de réserve'),
    traite_le = now()
  where commande_id = p_commande_id and statut = 'ouvert' and partenaire_type = 'producteur';

  perform journaliser(p_commande_id, 'remboursee',
    'Client remboursé (simulé) : ' || coalesce(nullif(trim(p_decision), ''), 'Aucun lot de réserve disponible'));
end;
$$;

-- Débloque un code de retrait bloqué après 5 essais (avec régénération optionnelle)
create or replace function public.debloquer_code_retrait(
  p_commande_id uuid, p_regenerer boolean default false)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_code codes_retrait%rowtype;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.statut not in ('payee', 'en_transport', 'deposee_point_retrait') then
    raise exception 'Commande introuvable ou non éligible au déblocage';
  end if;
  select * into v_code from codes_retrait where commande_id = p_commande_id for update;
  if not found then
    raise exception 'Aucun code de retrait pour cette commande';
  end if;

  update codes_retrait set
    nb_essais = 0,
    code = case when coalesce(p_regenerer, false)
                then lpad((floor(random() * 1000000))::int::text, 6, '0')
                else code end
  where commande_id = p_commande_id;

  perform journaliser(p_commande_id, v_cmd.statut,
    case when coalesce(p_regenerer, false)
         then 'Code de retrait régénéré et débloqué par AgriConnect'
         else 'Essais du code de retrait réinitialisés par AgriConnect' end);

  return json_build_object('ok', true, 'regenere', coalesce(p_regenerer, false));
end;
$$;

-- Enregistre la remise effective au client d'une commande déposée au point de retrait
create or replace function public.confirmer_retrait_client(
  p_commande_id uuid, p_code text default null, p_sans_code boolean default false)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_code codes_retrait%rowtype;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.statut <> 'deposee_point_retrait' then
    raise exception 'Cette commande n''est pas en attente au point de retrait';
  end if;

  if not coalesce(p_sans_code, false) then
    select * into v_code from codes_retrait where commande_id = p_commande_id for update;
    if not found or trim(coalesce(p_code, '')) <> v_code.code then
      return json_build_object('ok', false, 'message', 'Code de retrait incorrect.');
    end if;
  end if;

  update commandes set statut = 'cloturee' where id = p_commande_id;
  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'client'),
    decision = case when coalesce(p_sans_code, false)
                    then 'Marchandise remise au point de retrait (identité vérifiée)'
                    else 'Marchandise retirée au point de retrait avec code' end,
    traite_le = now()
  where commande_id = p_commande_id and type = 'client_absent' and statut = 'ouvert';

  perform journaliser(p_commande_id, 'cloturee',
    'Marchandise remise au client au point de retrait');
  return json_build_object('ok', true, 'message', 'Retrait enregistré : commande clôturée.');
end;
$$;

-- ---------------------------------------------------------------------
-- Règle 10 : décision sur un incident. Remboursement simulé seulement si
-- l'échec vient d'AgriConnect ou d'un partenaire (jamais si client absent).
-- ---------------------------------------------------------------------
drop function if exists public.traiter_incident(uuid, text, text, boolean);
create or replace function public.traiter_incident(
  p_incident_id uuid, p_responsabilite text, p_decision text, p_rembourser boolean default false,
  p_partenaire_type text default null, p_partenaire_id uuid default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_inc incidents%rowtype;
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
  v_cible_type text;
  v_cible_id   uuid;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_inc from incidents where id = p_incident_id for update;
  if not found or v_inc.statut <> 'ouvert' then
    raise exception 'Incident introuvable ou déjà traité';
  end if;
  if p_responsabilite not in ('agriconnect', 'partenaire', 'client') then
    raise exception 'Responsabilité inconnue';
  end if;
  if p_partenaire_type is not null and p_partenaire_type not in ('producteur', 'point_relais', 'livreur') then
    raise exception 'Type de partenaire inconnu';
  end if;
  if coalesce(trim(p_decision), '') = '' then
    raise exception 'Écrivez la décision';
  end if;
  if p_rembourser and p_responsabilite = 'client' then
    raise exception 'Pas de remboursement quand la responsabilité est celle du client';
  end if;

  v_cible_type := coalesce(nullif(trim(p_partenaire_type), ''), v_inc.partenaire_type);
  v_cible_id   := coalesce(p_partenaire_id, v_inc.partenaire_id);
  if p_responsabilite = 'partenaire' and (v_cible_type is null or v_cible_id is null) then
    raise exception 'Choisissez le partenaire responsable';
  end if;

  select * into v_cmd from commandes where id = v_inc.commande_id for update;

  if p_rembourser then
    if v_cmd.paye_le is null or v_cmd.statut = 'remboursee' then
      raise exception 'Cette commande n''a pas de paiement à rembourser';
    end if;
    for v_bon in
      select * from bons_achat where commande_id = v_cmd.id and statut in ('emis', 'confirme') for update
    loop
      update lots set
        quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                                   then quantite_disponible + v_bon.quantite else quantite_disponible end,
        statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                                   then 'disponible' else statut end
      where id = v_bon.lot_id;
      update bons_achat set statut = 'annule', motif = 'Commande remboursée' where id = v_bon.id;
    end loop;
    update commandes set statut = 'remboursee' where id = v_cmd.id;
    perform enregistrer_mouvement('remboursement', v_cmd.id, null, 'client', v_cmd.client_id,
                                  v_cmd.total_livre, coalesce(v_cmd.moyen_paiement, 'wave'));
    perform journaliser(v_cmd.id, 'remboursee', 'Client remboursé (simulé) : ' || trim(p_decision));
  elsif v_cmd.statut = 'deposee_point_retrait' then
    update commandes set statut = 'cloturee' where id = v_cmd.id;
    perform journaliser(v_cmd.id, 'cloturee', 'Incident traité : ' || trim(p_decision));
  elsif v_cmd.id is not null then
    perform journaliser(v_cmd.id, v_cmd.statut, 'Incident traité : ' || trim(p_decision));
  end if;

  -- Fiabilité des partenaires : un incident de plus quand ils sont responsables
  if p_responsabilite = 'partenaire' and v_cible_id is not null
     and not (v_inc.type = 'non_conforme' and v_cible_type = 'producteur'
              and v_inc.description like 'Refus à l''enlèvement%')
     and not (v_inc.type = 'autre' and v_cible_type = 'producteur'
              and v_inc.description like 'Refus du producteur : %') then
    if v_cible_type = 'producteur' then
      update producteurs set nb_incidents = nb_incidents + 1 where id = v_cible_id;
    else
      update profils set nb_incidents = nb_incidents + 1 where id = v_cible_id;
    end if;
  end if;

  update incidents set statut = 'traite', responsabilite = p_responsabilite,
                       partenaire_type = v_cible_type, partenaire_id = v_cible_id,
                       decision = trim(p_decision), traite_le = now()
  where id = p_incident_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Qualifier, suspendre ou réactiver un partenaire.
-- p_type : 'producteur' (id de la fiche producteur) ou 'profil' (compte)
-- Un partenaire suspendu ne reçoit plus de commande ni de mission,
-- et ses lots disparaissent du catalogue.
-- ---------------------------------------------------------------------
create or replace function public.changer_statut_partenaire(p_type text, p_id uuid, p_action text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_profil uuid;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  if p_action not in ('qualifier', 'suspendre', 'reactiver') then
    raise exception 'Action inconnue';
  end if;

  if p_type = 'producteur' then
    select profil_id into v_profil from producteurs where id = p_id;
    if not found then
      raise exception 'Producteur introuvable';
    end if;
    if p_action = 'qualifier' then
      update producteurs set qualifie = true, statut = 'actif' where id = p_id;
    elsif p_action = 'suspendre' then
      update producteurs set statut = 'suspendu' where id = p_id;
      update lots set statut = 'retire' where producteur_id = p_id and statut in ('declare', 'disponible', 'epuise');
      if v_profil is not null then
        update profils set statut = 'suspendu' where id = v_profil;
      end if;
    else
      update producteurs set statut = 'actif' where id = p_id;
      if v_profil is not null then
        update profils set statut = 'actif' where id = v_profil;
      end if;
    end if;

  elsif p_type = 'profil' then
    if p_id = auth.uid() then
      raise exception 'Vous ne pouvez pas changer votre propre statut';
    end if;
    if (select role from profils where id = p_id) = 'admin' then
      raise exception 'Le statut d''un administrateur ne se change pas ici';
    end if;
    if p_action = 'suspendre' then
      update profils set statut = 'suspendu' where id = p_id;
      -- Point relais suspendu : ses lots sortent du catalogue
      update lots set statut = 'retire'
      where point_relais_id in (select id from points where responsable_id = p_id)
        and statut in ('declare', 'disponible', 'epuise');
      update producteurs set statut = 'suspendu' where profil_id = p_id;
    else
      update profils set statut = 'actif' where id = p_id;
      update producteurs set statut = 'actif' where profil_id = p_id;
    end if;
  else
    raise exception 'Type de partenaire inconnu';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Chiffres du tableau de bord, calculés dans la base
-- ---------------------------------------------------------------------
create or replace function public.stats_tableau_bord()
returns json
language plpgsql stable security definer
set search_path = public
as $$
declare
  v json;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;

  with payees as (
    select * from commandes
    where paye_le is not null and statut <> 'remboursee'
  ),
  mv as (
    select type, sum(montant)::bigint as total from mouvements group by type
  )
  select json_build_object(
    'commandes_par_statut', (select coalesce(json_object_agg(statut, n), '{}'::json)
                             from (select statut, count(*) as n from commandes group by statut) s),
    'nb_commandes',         (select count(*) from commandes),
    'nb_commandes_payees',  (select count(*) from payees),
    'total_livre',          (select coalesce(sum(total_livre), 0) from payees),
    'marges',               (select coalesce(sum(marge), 0) from payees),
    'commissions_transport',(select coalesce(sum(commission_transport), 0) from payees),
    'paiements_producteurs',coalesce((select total from mv where type = 'paiement_producteur'), 0),
    'paiements_livreurs',   coalesce((select total from mv where type = 'paiement_livreur'), 0),
    'remunerations_relais', coalesce((select total from mv where type = 'remuneration_point_relais'), 0),
    'remboursements',       coalesce((select total from mv where type = 'remboursement'), 0),
    'fonds_reserve_initial', parametre('fonds_reserve_initial'),
    'fonds_reserve',        parametre('fonds_reserve_initial')
                            - coalesce((select total from mv where type = 'remboursement'), 0),
    'lots_disponibles',     (select count(*) from v_catalogue),
    'incidents_ouverts',    (select count(*) from incidents where statut = 'ouvert'),
    'partenaires_en_alerte',(select count(*) from producteurs where nb_incidents >= parametre('seuil_incidents'))
                          + (select count(*) from profils where nb_incidents >= parametre('seuil_incidents')),
    'revenus_par_jour',     (select coalesce(json_agg(j order by j.jour), '[]'::json) from (
                               select to_char(d::date, 'YYYY-MM-DD') as jour,
                                      coalesce(sum(p.marge), 0) as marges,
                                      coalesce(sum(p.commission_transport), 0) as commissions
                               from generate_series(current_date - 13, current_date, interval '1 day') d
                               left join payees p on p.paye_le::date = d::date
                               group by d) j)
  ) into v;
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Fermeture / anonymisation volontaire de son compte par l'utilisateur
-- ---------------------------------------------------------------------
create or replace function public.fermer_mon_compte(p_motif text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_prof     profils%rowtype;
  v_prod_id  uuid;
  v_point_id uuid;
begin
  if v_uid is null then
    raise exception 'Connexion requise';
  end if;
  select * into v_prof from profils where id = v_uid for update;
  if not found or v_prof.statut = 'suspendu' then
    raise exception 'Ce compte est déjà fermé ou suspendu';
  end if;
  if v_prof.role = 'admin' and not exists (
    select 1 from profils where role = 'admin' and statut = 'actif' and id <> v_uid
  ) then
    raise exception 'Impossible de fermer le dernier compte administrateur actif';
  end if;
  if exists (
    select 1 from commandes
    where (client_id = v_uid or livreur_id = v_uid)
      and statut not in ('cloturee', 'annulee', 'remboursee')
  ) then
    raise exception 'Terminez ou annulez d''abord vos commandes en cours avant de fermer votre compte';
  end if;

  select id into v_prod_id from producteurs where profil_id = v_uid;
  if v_prod_id is not null and exists (
    select 1 from bons_achat b join commandes c on c.id = b.commande_id
    where b.producteur_id = v_prod_id
      and b.statut in ('emis', 'confirme')
      and c.statut not in ('cloturee', 'annulee', 'remboursee')
  ) then
    raise exception 'Vous avez encore des bons d''achat en cours à traiter';
  end if;

  select id into v_point_id from points where responsable_id = v_uid and type = 'relais' limit 1;
  if v_point_id is not null and exists (
    select 1 from bons_achat b
    join lots l on l.id = b.lot_id
    join commandes c on c.id = b.commande_id
    where l.point_relais_id = v_point_id
      and b.statut in ('emis', 'confirme')
      and c.statut not in ('cloturee', 'annulee', 'remboursee')
  ) then
    raise exception 'Votre point relais a encore des enlèvements ou bons d''achat en cours';
  end if;

  if v_prod_id is not null then
    update lots set statut = 'refuse', motif_refus = 'Compte producteur fermé'
    where producteur_id = v_prod_id and statut = 'declare';
    update lots set statut = 'retire', quantite_disponible = 0, motif_refus = 'Compte producteur fermé'
    where producteur_id = v_prod_id and statut in ('disponible', 'epuise');
    update producteurs set statut = 'suspendu', nom = 'Compte fermé', prenom = '', telephone = null
    where id = v_prod_id;
  end if;

  if v_point_id is not null then
    update lots set statut = 'refuse', motif_refus = 'Compte point relais fermé'
    where point_relais_id = v_point_id and statut = 'declare';
    update lots set statut = 'retire', quantite_disponible = 0, motif_refus = 'Compte point relais fermé'
    where point_relais_id = v_point_id and statut in ('disponible', 'epuise');
    update points set responsable_id = null where responsable_id = v_uid;
  end if;

  update profils set
    statut      = 'suspendu',
    nom         = 'Compte fermé',
    prenom      = '',
    telephone   = null,
    route_id    = null,
    capacite_kg = null
  where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------
-- Suppression contrôlée d'un point ou d'une route (admin)
-- ---------------------------------------------------------------------
create or replace function public.supprimer_point(p_point_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  if not exists (select 1 from points where id = p_point_id) then
    raise exception 'Point introuvable';
  end if;
  if exists (select 1 from producteurs where point_relais_id = p_point_id) then
    raise exception 'Impossible de supprimer ce point : des producteurs y sont rattachés';
  end if;
  if exists (select 1 from lots where point_relais_id = p_point_id) then
    raise exception 'Impossible de supprimer ce point : des lots y sont associés';
  end if;
  if exists (select 1 from commandes where point_retrait_id = p_point_id) then
    raise exception 'Impossible de supprimer ce point : des commandes y font référence';
  end if;
  delete from points where id = p_point_id;
end;
$$;

create or replace function public.supprimer_route(p_route_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  if not exists (select 1 from routes where id = p_route_id) then
    raise exception 'Route introuvable';
  end if;
  if exists (select 1 from points where route_id = p_route_id) then
    raise exception 'Impossible de supprimer cette route : des points y sont rattachés. Détachez-les ou désactivez la route.';
  end if;
  if exists (select 1 from tarifs where route_id = p_route_id) then
    raise exception 'Impossible de supprimer cette route : des tarifs de transport y sont rattachés. Supprimez-les ou désactivez la route.';
  end if;
  if exists (select 1 from profils where route_id = p_route_id) then
    raise exception 'Impossible de supprimer cette route : des livreurs y sont rattachés. Désactivez-la plutôt.';
  end if;
  delete from routes where id = p_route_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Liste des comptes avec e-mail et gestion du rôle administrateur
-- ---------------------------------------------------------------------
create or replace function public.lister_comptes_admin()
returns table (
  id uuid,
  email text,
  prenom text,
  nom text,
  telephone text,
  role text,
  statut text,
  created_at timestamptz)
language plpgsql stable security definer
set search_path = public, auth
as $$
begin
  if not public.est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  return query
    select p.id, u.email::text, p.prenom, p.nom, p.telephone, p.role, p.statut, p.created_at
    from public.profils p
    left join auth.users u on u.id = p.id
    order by p.prenom, p.nom;
end;
$$;

create or replace function public.definir_role_admin(
  p_profil_id uuid, p_est_admin boolean, p_role_retour text default 'client')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_prof profils%rowtype;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  if p_profil_id = auth.uid() then
    raise exception 'Vous ne pouvez pas modifier votre propre rôle administrateur';
  end if;
  select * into v_prof from profils where id = p_profil_id for update;
  if not found then
    raise exception 'Compte introuvable';
  end if;

  if coalesce(p_est_admin, false) then
    if v_prof.statut <> 'actif' then
      raise exception 'Seul un compte actif peut être nommé administrateur';
    end if;
    update profils set role = 'admin', type_client = null where id = p_profil_id;
  else
    if v_prof.role <> 'admin' then
      raise exception 'Ce compte n''est pas administrateur';
    end if;
    if not exists (select 1 from profils where role = 'admin' and statut = 'actif' and id <> p_profil_id) then
      raise exception 'Impossible de retirer le dernier administrateur actif';
    end if;
    if p_role_retour not in ('client', 'livreur', 'point_relais', 'producteur') then
      raise exception 'Rôle de retour invalide';
    end if;
    update profils set
      role = p_role_retour,
      type_client = case when p_role_retour = 'client' then 'banabana' else null end
    where id = p_profil_id;
  end if;
end;
$$;

revoke execute on function public.remplacer_producteur(uuid, uuid) from public, anon;
revoke execute on function public.rembourser_commande(uuid, text) from public, anon;
revoke execute on function public.debloquer_code_retrait(uuid, boolean) from public, anon;
revoke execute on function public.confirmer_retrait_client(uuid, text, boolean) from public, anon;
revoke execute on function public.traiter_incident(uuid, text, text, boolean, text, uuid) from public, anon;
revoke execute on function public.changer_statut_partenaire(text, uuid, text) from public, anon;
revoke execute on function public.stats_tableau_bord() from public, anon;
revoke execute on function public.fermer_mon_compte(text) from public, anon;
revoke execute on function public.supprimer_point(uuid) from public, anon;
revoke execute on function public.supprimer_route(uuid) from public, anon;
revoke execute on function public.lister_comptes_admin() from public, anon;
revoke execute on function public.definir_role_admin(uuid, boolean, text) from public, anon;
grant execute on function public.remplacer_producteur(uuid, uuid),
  public.rembourser_commande(uuid, text),
  public.debloquer_code_retrait(uuid, boolean),
  public.confirmer_retrait_client(uuid, text, boolean),
  public.traiter_incident(uuid, text, text, boolean, text, uuid),
  public.changer_statut_partenaire(text, uuid, text),
  public.stats_tableau_bord(),
  public.fermer_mon_compte(text),
  public.supprimer_point(uuid),
  public.supprimer_route(uuid),
  public.lister_comptes_admin(),
  public.definir_role_admin(uuid, boolean, text) to authenticated;

-- Expirations automatiques toutes les 15 min si pg_cron est activé sur le projet
do $$
declare
  v_job_id bigint;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    select jobid into v_job_id from cron.job where jobname = 'agriconnect_liberer_expires';
    if v_job_id is not null then
      perform cron.unschedule(v_job_id);
    end if;
    perform cron.schedule('agriconnect_liberer_expires', '*/15 * * * *', 'select public.liberer_expires();');
  end if;
end $$;

-- ===== 90_demo.sql =====
-- =====================================================================
-- AgriConnect — 90_demo.sql                                     (Lot 6)
-- Remet la base de démonstration à neuf EN UNE SEULE EXÉCUTION.
-- À relancer la veille de chaque répétition et de la soutenance.
--
-- Données créées (toutes fictives, aucun vrai numéro de téléphone) :
--   1 route (Niayes → Dakar), 2 points relais, 1 point de retrait,
--   8 producteurs (au moins 2 par produit), 3 livreurs, 5 clients,
--   20 lots vérifiés, 13 commandes à différents statuts (dont un devis
--   expiré, un producteur à remplacer et des incidents à traiter).
--
-- Comptes de démo (mot de passe commun : AgriDemo2026)
--   admin@demo.agriconnect.sn    administrateur
--   modou@demo.agriconnect.sn    point relais de Mboro (Modou)
--   astou@demo.agriconnect.sn    point relais de Notto (Astou)
--   awa@demo.agriconnect.sn      productrice avec smartphone (Awa)
--   cheikh@demo.agriconnect.sn   livreur (Cheikh)
--   fatou@demo.agriconnect.sn    cliente banabana (Fatou)
--   + pape, aliou (livreurs), mamediarra, babacar, rokhaya, serigne (clients)
--
-- Le producteur Ibrahima (sans smartphone) n'a pas de compte : son point
-- relais déclare pour lui. Son lot d'oignons se déclare EN DIRECT pendant
-- la démo (scénario, étape 2).
--
-- Attention : ce script efface toutes les données métier (lots, commandes,
-- producteurs, points, routes) et les comptes @demo.agriconnect.sn.
-- Les comptes personnels de test sont conservés.
-- =====================================================================

-- ------------------------------------------------------------ 1. Remise à zéro
delete from public.notes;
delete from public.incidents;
delete from public.mouvements;
delete from public.suivis;
delete from public.codes_retrait;
delete from public.bons_achat;
delete from public.commandes;
delete from public.lots;
delete from public.producteurs;
delete from public.tarifs;
delete from auth.users where email like '%@demo.agriconnect.sn';
delete from public.points;
delete from public.routes;
alter sequence public.commande_seq restart with 1;
update public.profils set nb_incidents = 0, note_moyenne = 0, nb_notes = 0;

-- ------------------------------------------------------------ 2. Outils du script
-- Fonctions temporaires : elles disparaissent à la fin de la session.

-- Crée un compte Supabase Auth (le déclencheur crée le profil)
create or replace function pg_temp.compte(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
          extensions.crypt('AgriDemo2026', extensions.gen_salt('bf')), now(),
          '{"provider": "email", "providers": ["email"]}'::jsonb,
          p_meta || '{"contrat_version": "2026-12"}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', p_email, 'email_verified', true),
          'email', now(), now(), now());
  return v_id;
end $$;

-- Exécute la suite « au nom de » un compte (comme si cette personne était connectée)
create or replace function pg_temp.agir_en(p_id uuid)
returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- Critères vérifiés par défaut selon le produit
create or replace function pg_temp.criteres(p_produit text)
returns text[] language sql as $$
  select case
    when p_produit = 'oignon' then array['Bulbes fermes', 'Sans germination', 'Secs, sans pourriture', 'Sacs propres et fermés']
    when p_produit = 'pomme_de_terre' then array['Tubercules fermes', 'Sans germes', 'Sans verdissement', 'Sacs propres et fermés']
    when p_produit in ('tomate', 'concombre', 'carotte', 'chou', 'poivron', 'salade')
      then array['Produits frais et fermes', 'Sans taches ni pourriture', 'Calibre homogène', 'Caisses ou sacs propres']
    else array['Grains secs', 'Sans insectes', 'Sans cailloux ni impuretés', 'Sacs propres et fermés']
  end
$$;

-- Le point relais déclare puis vérifie un lot
create or replace function pg_temp.lot(p_relais uuid, p_producteur uuid, p_produit text, p_unite text,
                                       p_poids numeric, p_qte integer, p_prix integer)
returns uuid language plpgsql as $$
declare
  v_id uuid;
begin
  perform pg_temp.agir_en(p_relais);
  v_id := public.declarer_lot(p_producteur, p_produit, p_unite, p_poids, p_qte);
  perform public.verifier_lot(v_id, true, p_qte,
                              round(p_qte * (case when p_unite = 'kg' then 1 else p_poids end) * 0.995, 1),
                              p_prix, pg_temp.criteres(p_produit),
                              array['/img/produits/' || p_produit || '.jpg']);
  return v_id;
end $$;

-- Fait avancer une commande jusqu'à l'étape voulue, puis la date de « p_jours » jours
-- Étapes : 1 attente, 2 devis, 3 payée, 4 bon confirmé, 5 en transport, 6 livrée, 7 clôturée
create or replace function pg_temp.commande(p_client uuid, p_lot uuid, p_qte integer, p_livreur uuid,
                                            p_etape integer, p_jours numeric, p_moyen text default 'wave')
returns uuid language plpgsql as $$
declare
  v_id     uuid;
  v_bon    uuid;
  v_relais uuid;
  v_code   text;
  v_retrait uuid;
  v_poids  numeric;
  v_decal  interval := make_interval(secs => p_jours * 86400);
begin
  select id into v_retrait from public.points where type = 'retrait' order by created_at limit 1;
  perform pg_temp.agir_en(p_client);
  v_id := public.creer_commande(p_lot, p_qte, 'point_retrait', v_retrait, null, null,
            to_char(now() - v_decal + interval '1 day', 'DD/MM/YYYY') || ', matin (8 h – 12 h)');

  if p_etape >= 2 then
    perform pg_temp.agir_en(p_livreur);
    perform public.accepter_mission(v_id);
  end if;
  if p_etape >= 3 then
    perform pg_temp.agir_en(p_client);
    perform public.payer_commande(v_id, p_moyen, '700000000');
  end if;
  if p_etape >= 4 then
    select b.id, p.responsable_id, b.quantite * l.poids_unitaire_kg into v_bon, v_relais, v_poids
    from public.bons_achat b join public.lots l on l.id = b.lot_id join public.points p on p.id = l.point_relais_id
    where b.commande_id = v_id;
    perform pg_temp.agir_en(v_relais);
    perform public.repondre_bon(v_bon, true);
  end if;
  if p_etape >= 5 then
    perform public.controler_enlevement(v_bon, true, v_poids, array['/img/produits/controle.jpg']);
  end if;
  if p_etape >= 6 then
    select code into v_code from public.codes_retrait where commande_id = v_id;
    perform pg_temp.agir_en(p_livreur);
    perform public.confirmer_livraison(v_id, v_code, array['/img/produits/livraison.jpg']);
  end if;
  if p_etape >= 7 then
    perform pg_temp.agir_en(p_client);
    perform public.noter_commande(v_id, 5, 4 + (random() > 0.5)::int, 5, 'Livraison soignée, merci.');
  end if;

  -- Antidate la commande et son historique (pour le tableau de bord)
  if p_jours > 0 then
    update public.commandes set created_at = created_at - v_decal, paye_le = paye_le - v_decal
    where id = v_id;
    update public.suivis set created_at = created_at - v_decal where commande_id = v_id;
    update public.mouvements set created_at = created_at - v_decal where commande_id = v_id;
    update public.bons_achat set created_at = created_at - v_decal, confirme_le = confirme_le - v_decal
    where commande_id = v_id;
    update public.notes set created_at = created_at - v_decal where commande_id = v_id;
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------------ 3. Données
do $$
declare
  v_route uuid; v_retrait uuid; v_mboro uuid; v_notto uuid;
  v_admin uuid; v_modou uuid; v_astou uuid; v_awa uuid;
  v_cheikh uuid; v_pape uuid; v_aliou uuid;
  v_fatou uuid; v_mame uuid; v_babacar uuid; v_rokhaya uuid; v_serigne uuid;
  p_ibrahima uuid; p_awa uuid; p_moussa uuid; p_seynabou uuid;
  p_ousmane uuid; p_khady uuid; p_mamadou uuid; p_jappoo uuid;
  l uuid[] := '{}';
  c uuid;
  v_bon uuid;
begin
  -- Route et point de retrait
  insert into public.routes (nom, region_depart, ville_arrivee)
  values ('Niayes → Dakar', 'Thiès (Niayes)', 'Dakar') returning id into v_route;

  insert into public.points (type, nom, commune, region, route_id, horaires)
  values ('retrait', 'Point de retrait de Thiaroye', 'Pikine', 'Dakar', v_route, 'Lun–Sam, 7 h – 19 h')
  returning id into v_retrait;

  -- Grille de tarifs de démonstration (valeurs à fixer après l'enquête)
  insert into public.tarifs (route_id, destination, point_retrait_id, zone, poids_min_kg, poids_max_kg, prix) values
    (v_route, 'point_retrait', v_retrait, null, 0, 100, 3000),
    (v_route, 'point_retrait', v_retrait, null, 100, 300, 6000),
    (v_route, 'point_retrait', v_retrait, null, 300, 1000, 12000),
    (v_route, 'point_retrait', v_retrait, null, 1000, 3000, 25000),
    (v_route, 'domicile', null, 'Dakar Plateau', 0, 100, 4500),
    (v_route, 'domicile', null, 'Dakar Plateau', 100, 300, 8000),
    (v_route, 'domicile', null, 'Dakar Plateau', 300, 1000, 15000),
    (v_route, 'domicile', null, 'Pikine', 0, 100, 4000),
    (v_route, 'domicile', null, 'Pikine', 100, 300, 7000),
    (v_route, 'domicile', null, 'Pikine', 300, 1000, 14000),
    (v_route, 'domicile', null, 'Parcelles Assainies', 0, 100, 4500),
    (v_route, 'domicile', null, 'Parcelles Assainies', 100, 300, 8000),
    (v_route, 'domicile', null, 'Parcelles Assainies', 300, 1000, 15000);

  -- Comptes (le déclencheur crée les profils, les points relais et la fiche d'Awa)
  v_admin := pg_temp.compte('admin@demo.agriconnect.sn',
    '{"prenom": "Équipe", "nom": "AgriConnect", "role": "client", "telephone": "700000001"}');
  update public.profils set role = 'admin', type_client = null where id = v_admin;

  v_modou := pg_temp.compte('modou@demo.agriconnect.sn',
    '{"prenom": "Modou", "nom": "Diagne", "role": "point_relais", "telephone": "700000002",
      "point_nom": "Boutique Modou – Mboro", "commune": "Mboro", "region": "Thiès", "horaires": "Tous les jours, 8 h – 20 h"}');
  v_astou := pg_temp.compte('astou@demo.agriconnect.sn',
    '{"prenom": "Astou", "nom": "Mbaye", "role": "point_relais", "telephone": "700000003",
      "point_nom": "Relais Astou – Notto Gouye Diama", "commune": "Notto Gouye Diama", "region": "Thiès", "horaires": "Lun–Sam, 9 h – 19 h"}');
  select id into v_mboro from public.points where responsable_id = v_modou;
  select id into v_notto from public.points where responsable_id = v_astou;

  v_awa := pg_temp.compte('awa@demo.agriconnect.sn',
    jsonb_build_object('prenom', 'Awa', 'nom', 'Ndiaye', 'role', 'producteur', 'telephone', '700000004',
                       'village', 'Darou Alpha', 'commune', 'Mboro', 'point_relais_id', v_mboro));

  v_cheikh := pg_temp.compte('cheikh@demo.agriconnect.sn',
    '{"prenom": "Cheikh", "nom": "Gueye", "role": "livreur", "telephone": "700000005", "capacite_kg": "2000"}');
  v_pape := pg_temp.compte('pape@demo.agriconnect.sn',
    '{"prenom": "Pape", "nom": "Diouf", "role": "livreur", "telephone": "700000006", "capacite_kg": "1500"}');
  v_aliou := pg_temp.compte('aliou@demo.agriconnect.sn',
    '{"prenom": "Aliou", "nom": "Kane", "role": "livreur", "telephone": "700000007", "capacite_kg": "3000"}');

  v_fatou := pg_temp.compte('fatou@demo.agriconnect.sn',
    '{"prenom": "Fatou", "nom": "Sall", "role": "client", "type_client": "banabana", "telephone": "700000008"}');
  v_mame := pg_temp.compte('mamediarra@demo.agriconnect.sn',
    '{"prenom": "Mame Diarra", "nom": "Thiam", "role": "client", "type_client": "grossiste", "telephone": "700000009"}');
  v_babacar := pg_temp.compte('babacar@demo.agriconnect.sn',
    '{"prenom": "Babacar", "nom": "Ndour", "role": "client", "type_client": "banabana", "telephone": "700000010"}');
  v_rokhaya := pg_temp.compte('rokhaya@demo.agriconnect.sn',
    '{"prenom": "Rokhaya", "nom": "Diallo", "role": "client", "type_client": "grossiste", "telephone": "700000011"}');
  v_serigne := pg_temp.compte('serigne@demo.agriconnect.sn',
    '{"prenom": "Serigne", "nom": "Cissé", "role": "client", "type_client": "banabana", "telephone": "700000012"}');

  -- Producteurs qualifiés (au moins 2 par produit)
  select id into p_awa from public.producteurs where profil_id = v_awa;
  update public.producteurs set qualifie = true where id = p_awa;

  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Diop', 'Ibrahima', '221700000101', 'Fass Boye', 'Mboro', v_mboro, true) returning id into p_ibrahima;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Ba', 'Ousmane', '221700000102', 'Mboro', 'Mboro', v_mboro, true) returning id into p_ousmane;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Sow', 'Mamadou', '221700000103', 'Diogo', 'Mboro', v_mboro, true) returning id into p_mamadou;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Fall', 'Moussa', '221700000104', 'Notto', 'Notto Gouye Diama', v_notto, true) returning id into p_moussa;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Sarr', 'Seynabou', '221700000105', 'Gouye Diama', 'Notto Gouye Diama', v_notto, true) returning id into p_seynabou;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Faye', 'Khady', '221700000106', 'Ndiassane', 'Notto Gouye Diama', v_notto, true) returning id into p_khady;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Coopérative Jappoo', '', '221700000107', 'Notto', 'Notto Gouye Diama', v_notto, true) returning id into p_jappoo;

  -- 20 lots vérifiés (sacs de 50 kg ; niébé vendu au kg). Prix producteur de démonstration.
  l := l || pg_temp.lot(v_modou, p_ibrahima, 'pomme_de_terre', 'sac', 50, 15, 22500);  -- 1
  l := l || pg_temp.lot(v_modou, p_awa,      'oignon',         'sac', 50, 20, 20000);  -- 2
  l := l || pg_temp.lot(v_modou, p_awa,      'niebe',          'kg',   1, 400, 650);   -- 3
  l := l || pg_temp.lot(v_modou, p_ousmane,  'riz_local',      'sac', 50, 30, 21000);  -- 4
  l := l || pg_temp.lot(v_modou, p_ousmane,  'mais',           'sac', 50, 25, 15000);  -- 5
  l := l || pg_temp.lot(v_modou, p_mamadou,  'riz_local',      'sac', 50, 12, 20500);  -- 6
  l := l || pg_temp.lot(v_modou, p_mamadou,  'arachide',       'sac', 50, 18, 25000);  -- 7
  l := l || pg_temp.lot(v_modou, p_mamadou,  'oignon',         'sac', 50, 8,  19500);  -- 8
  l := l || pg_temp.lot(v_astou, p_moussa,   'pomme_de_terre', 'sac', 50, 20, 22000);  -- 9
  l := l || pg_temp.lot(v_astou, p_moussa,   'mais',           'sac', 50, 15, 15500);  -- 10
  l := l || pg_temp.lot(v_astou, p_seynabou, 'mil',            'sac', 50, 25, 17500);  -- 11
  l := l || pg_temp.lot(v_astou, p_seynabou, 'arachide',       'sac', 50, 30, 24500);  -- 12
  l := l || pg_temp.lot(v_astou, p_khady,    'mil',            'sac', 50, 10, 18000);  -- 13
  l := l || pg_temp.lot(v_astou, p_khady,    'niebe',          'kg',   1, 300, 640);   -- 14
  l := l || pg_temp.lot(v_astou, p_jappoo,   'oignon',         'sac', 50, 40, 19000);  -- 15
  l := l || pg_temp.lot(v_astou, p_jappoo,   'arachide',       'sac', 50, 22, 24000);  -- 16
  l := l || pg_temp.lot(v_astou, p_moussa,   'oignon',         'sac', 50, 12, 20500);  -- 17
  l := l || pg_temp.lot(v_astou, p_seynabou, 'niebe',          'kg',   1, 200, 660);   -- 18
  l := l || pg_temp.lot(v_astou, p_jappoo,   'mais',           'sac', 50, 30, 15000);  -- 19
  l := l || pg_temp.lot(v_modou, p_awa,      'pomme_de_terre', 'sac', 50, 10, 23000);  -- 20

  -- Produits frais des Niayes (vendus au kg)
  l := l || pg_temp.lot(v_modou, p_ibrahima, 'tomate',    'kg', 1, 250, 450); -- 21
  l := l || pg_temp.lot(v_modou, p_ousmane,  'concombre', 'kg', 1, 180, 400); -- 22
  l := l || pg_temp.lot(v_modou, p_mamadou,  'carotte',   'kg', 1, 300, 350); -- 23
  l := l || pg_temp.lot(v_astou, p_moussa,   'chou',      'kg', 1, 220, 300); -- 24
  l := l || pg_temp.lot(v_astou, p_seynabou, 'poivron',   'kg', 1, 150, 750); -- 25
  l := l || pg_temp.lot(v_astou, p_khady,    'salade',    'kg', 1, 120, 500); -- 26

  -- Commandes à différents statuts (client, lot, quantité, livreur, étape, jours passés)
  perform pg_temp.commande(v_mame,    l[15], 4, v_pape,   7, 9);   -- clôturée
  perform pg_temp.commande(v_babacar, l[4],  3, v_cheikh, 7, 7, 'orange_money');
  perform pg_temp.commande(v_fatou,   l[17], 3, v_aliou,  7, 6);   -- historique de Fatou
  perform pg_temp.commande(v_rokhaya, l[11], 2, v_aliou,  7, 5);
  perform pg_temp.commande(v_serigne, l[3], 100, v_cheikh, 6, 3);  -- livrée, pas encore notée
  perform pg_temp.commande(v_mame,    l[12], 5, v_pape,   5, 1);   -- en transport

  -- Remboursement : perte prouvée, faute d'AgriConnect
  c := pg_temp.commande(v_babacar, l[7], 1, v_cheikh, 6, 4);
  perform pg_temp.agir_en(v_babacar);
  perform public.contester_commande(c, 'perte', 'Il manquait le sac commandé à la livraison.', '{}');
  perform pg_temp.agir_en(v_admin);
  perform public.traiter_incident((select id from public.incidents where commande_id = c),
    'agriconnect', 'Perte confirmée par les photos de livraison : client remboursé.', true);
  update public.incidents set created_at = created_at - interval '4 days', traite_le = traite_le - interval '3 days'
  where commande_id = c;

  -- Client absent : déposée au point de retrait, incident à traiter
  c := pg_temp.commande(v_serigne, l[9], 2, v_pape, 5, 2);
  perform pg_temp.agir_en(v_pape);
  perform public.declarer_client_absent(c, array['/img/produits/livraison.jpg']);

  -- Contestation « non conforme » à traiter (scénario, étape 10)
  c := pg_temp.commande(v_mame, l[6], 2, v_aliou, 6, 2);
  perform pg_temp.agir_en(v_mame);
  perform public.contester_commande(c, 'non_conforme',
    'Deux sacs de riz sont arrivés humides. Photos à l''appui.', array['/img/produits/riz_local.jpg']);

  -- Payée, bon d'achat en attente de confirmation par le producteur
  perform pg_temp.commande(v_babacar, l[5], 2, v_cheikh, 3, 0);

  -- Producteur défaillant : Awa refuse le bon → l'admin doit le remplacer (étape 10)
  c := pg_temp.commande(v_rokhaya, l[2], 3, v_aliou, 3, 0, 'orange_money');
  select id into v_bon from public.bons_achat where commande_id = c;
  perform pg_temp.agir_en(v_awa);
  perform public.repondre_bon(v_bon, false, 'Récolte déjà vendue au marché de Mboro');

  -- Devis expiré (étape 9) : il ne peut plus être payé
  c := pg_temp.commande(v_fatou, l[13], 2, v_cheikh, 2, 0);
  update public.commandes set devis_expire_le = now() - interval '30 minutes' where id = c;

  -- Commande en attente de livreur (mission visible par les livreurs)
  perform pg_temp.commande(v_rokhaya, l[20], 2, null, 1, 0);

  perform set_config('request.jwt.claims', '', true);
end $$;

select 'Base de démo prête : ' || (select count(*) from public.lots where statut = 'disponible') || ' lots disponibles, '
       || (select count(*) from public.commandes) || ' commandes.' as resultat;
