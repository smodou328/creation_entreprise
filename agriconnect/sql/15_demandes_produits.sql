-- =====================================================================
-- AgriConnect — 15_demandes_produits.sql
-- Migration idempotente : permet aux clients de demander un produit
-- absent du catalogue, et aux points relais de rechercher ce produit
-- sur l'ensemble des producteurs qualifiés du réseau AgriConnect.
-- À exécuter dans Supabase -> SQL Editor (après 14_produits_personnalises).
-- =====================================================================

-- 1. Table des demandes de produits hors catalogue
create table if not exists public.demandes_produits (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid not null references public.profils (id) on delete cascade,
  produit            text not null check (length(trim(produit)) between 2 and 60),
  quantite           integer not null check (quantite > 0),
  unite              text not null default 'kg' check (unite in ('kg', 'sac')),
  prix_max_souhaite  integer check (prix_max_souhaite is null or prix_max_souhaite > 0),
  zone               text not null default '',
  commentaire        text not null default '',
  statut             text not null default 'ouverte'
                       check (statut in ('ouverte', 'en_recherche', 'disponible', 'annulee')),
  point_relais_id    uuid references public.points (id) on delete set null,
  lot_id             uuid references public.lots (id) on delete set null,
  reponse_relais     text not null default '',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists demandes_produits_client_idx on public.demandes_produits (client_id, created_at desc);
create index if not exists demandes_produits_statut_idx on public.demandes_produits (statut, created_at desc);

alter table public.demandes_produits enable row level security;

drop policy if exists demandes_produits_lecture on public.demandes_produits;
create policy demandes_produits_lecture on public.demandes_produits
  for select using (
    client_id = auth.uid()
    or est_admin()
    or (mon_role() = 'point_relais' and (
      statut = 'ouverte'
      or point_relais_id = mon_point_relais()
    ))
    or (mon_role() = 'producteur' and statut in ('ouverte', 'en_recherche'))
  );

revoke all on public.demandes_produits from public, anon;
grant select on public.demandes_produits to authenticated;
revoke insert, update, delete on public.demandes_produits from anon, authenticated;

-- 2. Vue enrichie (sécurisée : le téléphone client n'est visible qu'aux points relais / admin,
--    et le budget détail client reste masqué aux producteurs)
create or replace view public.v_demandes_produits as
select d.id, d.client_id, d.produit, d.quantite, d.unite,
       case when mon_role() <> 'producteur' then d.prix_max_souhaite end as prix_max_souhaite,
       d.zone, d.commentaire, d.statut, d.point_relais_id, d.lot_id,
       d.reponse_relais, d.created_at, d.updated_at,
       case when mon_role() in ('point_relais', 'admin') then cl.prenom end as client_prenom,
       case when mon_role() in ('point_relais', 'admin') then cl.nom end as client_nom,
       case when mon_role() in ('point_relais', 'admin') then cl.telephone end as client_telephone,
       pr.nom as point_relais_nom, pr.commune as point_relais_commune,
       l.prix_vente_unitaire as lot_prix_vente, l.statut as lot_statut,
       l.quantite_disponible as lot_quantite_disponible, l.unite as lot_unite
from public.demandes_produits d
join public.profils cl on cl.id = d.client_id
left join public.points pr on pr.id = d.point_relais_id
left join public.lots l on l.id = d.lot_id
where d.client_id = auth.uid()
   or est_admin()
   or (mon_role() = 'point_relais' and (
     d.statut = 'ouverte'
     or d.point_relais_id = mon_point_relais()
   ))
   or (mon_role() = 'producteur' and d.statut in ('ouverte', 'en_recherche'));

revoke all on public.v_demandes_produits from public, anon, authenticated;
grant select on public.v_demandes_produits to authenticated;

-- 3. RPC Client : demander un produit absent du catalogue
create or replace function public.demander_produit(
  p_produit text,
  p_quantite integer,
  p_unite text default 'kg',
  p_prix_max integer default null,
  p_zone text default '',
  p_commentaire text default '')
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_produit text := trim(regexp_replace(coalesce(p_produit, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if mon_role() is distinct from 'client' then
    raise exception 'Action réservée aux clients acheteurs';
  end if;
  if length(v_produit) < 2 or length(v_produit) > 60 then
    raise exception 'Précisez le nom du produit (2 à 60 caractères)';
  end if;
  if coalesce(p_quantite, 0) <= 0 then
    raise exception 'La quantité doit être supérieure à 0';
  end if;
  if p_unite not in ('kg', 'sac') then
    raise exception 'Unité inconnue';
  end if;
  if p_prix_max is not null and p_prix_max <= 0 then
    raise exception 'Le prix maximum doit être supérieur à 0';
  end if;

  insert into public.demandes_produits (
    client_id, produit, quantite, unite, prix_max_souhaite, zone, commentaire
  ) values (
    auth.uid(),
    v_produit,
    p_quantite,
    p_unite,
    p_prix_max,
    left(trim(coalesce(p_zone, '')), 120),
    left(trim(coalesce(p_commentaire, '')), 500)
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- 4. RPC Client : annuler sa demande
create or replace function public.annuler_demande_produit(p_demande_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_dem demandes_produits%rowtype;
begin
  select * into v_dem from public.demandes_produits
  where id = p_demande_id and client_id = auth.uid()
  for update;
  if not found then
    raise exception 'Demande introuvable';
  end if;
  if v_dem.statut not in ('ouverte', 'en_recherche') then
    raise exception 'Cette demande ne peut plus être annulée';
  end if;

  update public.demandes_produits
  set statut = 'annulee', updated_at = now()
  where id = p_demande_id;
end;
$$;

-- 5. RPC Point relais : prendre en charge la recherche auprès des producteurs
create or replace function public.prendre_en_charge_demande(
  p_demande_id uuid,
  p_reponse text default '')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_point uuid := mon_point_relais();
  v_dem   demandes_produits%rowtype;
begin
  if mon_role() is distinct from 'point_relais' or v_point is null then
    raise exception 'Action réservée aux points relais';
  end if;
  select * into v_dem from public.demandes_produits where id = p_demande_id for update;
  if not found then
    raise exception 'Demande introuvable';
  end if;
  if v_dem.statut <> 'ouverte' and v_dem.point_relais_id is distinct from v_point then
    raise exception 'Cette demande est déjà prise en charge par un autre point relais';
  end if;
  if v_dem.statut in ('disponible', 'annulee') then
    raise exception 'Cette demande est déjà clôturée';
  end if;

  update public.demandes_produits
  set statut = 'en_recherche',
      point_relais_id = v_point,
      reponse_relais = coalesce(nullif(trim(p_reponse), ''), nullif(reponse_relais, ''),
        'Recherche en cours auprès de nos producteurs partenaires.'),
      updated_at = now()
  where id = p_demande_id;
end;
$$;

-- 6. RPC Point relais : annoncer que le produit est disponible (lié à un lot du catalogue)
create or replace function public.repondre_demande_produit(
  p_demande_id uuid,
  p_lot_id uuid default null,
  p_reponse text default '')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_point uuid := mon_point_relais();
  v_dem   demandes_produits%rowtype;
begin
  if mon_role() is distinct from 'point_relais' or v_point is null then
    raise exception 'Action réservée aux points relais';
  end if;
  select * into v_dem from public.demandes_produits where id = p_demande_id for update;
  if not found then
    raise exception 'Demande introuvable';
  end if;
  if v_dem.statut = 'annulee' then
    raise exception 'Cette demande a été annulée par le client';
  end if;
  if v_dem.point_relais_id is not null and v_dem.point_relais_id is distinct from v_point then
    raise exception 'Cette demande est gérée par un autre point relais';
  end if;
  if p_lot_id is not null then
    if not exists (select 1 from public.lots where id = p_lot_id and statut = 'disponible') then
      raise exception 'Le lot sélectionné n''est pas disponible au catalogue';
    end if;
  end if;

  update public.demandes_produits
  set statut = 'disponible',
      point_relais_id = v_point,
      lot_id = p_lot_id,
      reponse_relais = coalesce(nullif(trim(p_reponse), ''),
        case when p_lot_id is not null then 'Produit trouvé et publié au catalogue : vous pouvez commander !'
             else 'Produit disponible auprès de notre réseau de producteurs.' end),
      updated_at = now()
  where id = p_demande_id;
end;
$$;

-- 7. RPC Point relais : rechercher sur L'ENSEMBLE des producteurs qualifiés du réseau
create or replace function public.rechercher_producteurs_reseau(p_terme text default '')
returns table (
  id                  uuid,
  prenom              text,
  nom                 text,
  village             text,
  commune             text,
  telephone           text,
  point_relais_id     uuid,
  point_relais_nom    text,
  point_relais_commune text,
  est_mon_producteur  boolean,
  note_moyenne        numeric,
  nb_notes            integer,
  produits_habituels  text[]
)
language plpgsql security definer
set search_path = public
as $$
declare
  v_role  text := mon_role();
  v_point uuid := mon_point_relais();
  v_q     text := lower(trim(coalesce(p_terme, '')));
begin
  if v_role not in ('point_relais', 'admin') then
    raise exception 'Action réservée aux points relais et administrateurs';
  end if;

  return query
  select pr.id, pr.prenom, pr.nom, pr.village, pr.commune, pr.telephone,
         pr.point_relais_id,
         pt.nom as point_relais_nom,
         pt.commune as point_relais_commune,
         (pr.point_relais_id = v_point) as est_mon_producteur,
         pr.note_moyenne, pr.nb_notes,
         coalesce(array(
           select distinct l.produit from public.lots l
           where l.producteur_id = pr.id
           order by l.produit
         ), '{}'::text[]) as produits_habituels
  from public.producteurs pr
  left join public.points pt on pt.id = pr.point_relais_id
  where pr.qualifie = true
    and pr.statut = 'actif'
    and (
      v_q = ''
      or lower(pr.prenom || ' ' || pr.nom) like '%' || v_q || '%'
      or lower(pr.village) like '%' || v_q || '%'
      or lower(pr.commune) like '%' || v_q || '%'
      or lower(coalesce(pt.nom, '')) like '%' || v_q || '%'
      or exists (
        select 1 from public.lots l
        where l.producteur_id = pr.id and lower(l.produit) like '%' || v_q || '%'
      )
    )
  order by (pr.point_relais_id = v_point) desc, pr.note_moyenne desc, pr.nom asc;
end;
$$;

revoke execute on function public.demander_produit(text, integer, text, integer, text, text) from public, anon;
revoke execute on function public.annuler_demande_produit(uuid) from public, anon;
revoke execute on function public.prendre_en_charge_demande(uuid, text) from public, anon;
revoke execute on function public.repondre_demande_produit(uuid, uuid, text) from public, anon;
revoke execute on function public.rechercher_producteurs_reseau(text) from public, anon;

grant execute on function
  public.demander_produit(text, integer, text, integer, text, text),
  public.annuler_demande_produit(uuid),
  public.prendre_en_charge_demande(uuid, text),
  public.repondre_demande_produit(uuid, uuid, text),
  public.rechercher_producteurs_reseau(text)
to authenticated;

-- 8. Activer Realtime sur demandes_produits
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'demandes_produits'
  ) then
    alter publication supabase_realtime add table public.demandes_produits;
  end if;
exception when others then
  null;
end $$;
