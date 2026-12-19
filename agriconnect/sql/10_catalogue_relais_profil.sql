-- =====================================================================
-- AgriConnect — 10_catalogue_relais_profil.sql
-- Migration à exécuter dans l'éditeur SQL de Supabase pour activer :
--  1. Modification / renouvellement / retrait manuel d'un lot
--     (producteur ou point relais) : modifier_lot, retirer_lot
--  2. Modification des informations et horaires du point relais :
--     modifier_mon_point_relais
--  3. Modification de sa route par le livreur (colonne route_id sur profils)
--     et garantie du droit de modification d'un producteur par son relais
-- Script idempotent : peut être relancé sans risque.
-- =====================================================================

-- Droits colonnes : route_id sur profils (livreur) et fiche producteur (relais)
grant update (nom, prenom, telephone, type_client, capacite_kg, route_id)
  on public.profils to authenticated;

grant update (nom, prenom, telephone, village, commune)
  on public.producteurs to authenticated;

-- ---------------------------------------------------------------------
-- Modification (quantité / renouvellement) d'un lot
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

-- ---------------------------------------------------------------------
-- Retrait manuel d'un lot (ou annulation d'une déclaration en attente)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Modification par le responsable des informations de son point relais
-- ---------------------------------------------------------------------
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

revoke execute on function public.modifier_lot(uuid, integer, boolean) from public, anon;
revoke execute on function public.retirer_lot(uuid, text) from public, anon;
revoke execute on function public.modifier_mon_point_relais(text, text, text, text, uuid) from public, anon;
grant execute on function public.modifier_lot(uuid, integer, boolean),
  public.retirer_lot(uuid, text),
  public.modifier_mon_point_relais(text, text, text, text, uuid) to authenticated;
