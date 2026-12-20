-- =====================================================================
-- AgriConnect — 14_produits_personnalises.sql
-- Migration idempotente : autorise la déclaration de produits hors liste
-- standard (« Autre produit » avec saisie libre du nom par le producteur
-- ou le point relais).
-- À exécuter dans Supabase -> SQL Editor.
-- =====================================================================

-- 1. Autoriser tout nom de produit valide (2 à 60 caractères) sur lots
alter table public.lots drop constraint if exists lots_produit_check;
alter table public.lots
  add constraint lots_produit_check
  check (length(trim(produit)) between 2 and 60);

-- 2. Ajouter la catégorie « autres » pour les produits hors liste standard
alter table public.lots drop constraint if exists lots_categorie_check;
alter table public.lots
  add constraint lots_categorie_check
  check (categorie in ('legumes', 'cereales', 'legumineuses', 'autres'));

-- 3. Catégorie automatique (renvoie 'autres' pour tout produit personnalisé)
create or replace function public.categorie_produit(p_produit text)
returns text
language sql immutable
as $$
  select case lower(trim(coalesce(p_produit, '')))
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
    else case when length(trim(coalesce(p_produit, ''))) between 2 and 60 then 'autres' else null end
  end;
$$;

-- 4. Déclaration d'un lot : accepte les produits standards ou personnalisés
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
  v_role    text := mon_role();
  v_prod    producteurs%rowtype;
  v_produit text := trim(regexp_replace(coalesce(p_produit, ''), '\s+', ' ', 'g'));
  v_cat     text;
  v_id      uuid;
begin
  if v_role = 'producteur' then
    select * into v_prod from producteurs where profil_id = auth.uid();
  elsif v_role = 'point_relais' then
    select * into v_prod from producteurs
    where id = p_producteur_id and point_relais_id = mon_point_relais();
  else
    raise exception 'Action réservée aux producteurs et points relais';
  end if;

  if not found then
    raise exception 'Producteur introuvable';
  end if;
  if not v_prod.qualifie or v_prod.statut <> 'actif' then
    raise exception 'Ce producteur doit être qualifié et actif avant de déclarer un lot';
  end if;
  if length(v_produit) < 2 or length(v_produit) > 60 then
    raise exception 'Précisez un nom de produit valide (2 à 60 caractères)';
  end if;

  v_cat := categorie_produit(v_produit);
  if v_cat is null then
    raise exception 'Produit invalide : %', v_produit;
  end if;

  if exists (
    select 1 from lots
    where producteur_id = v_prod.id
      and lower(produit) = lower(v_produit)
      and statut in ('declare', 'disponible')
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
  values (v_prod.id, v_prod.point_relais_id, v_produit, v_cat, p_unite,
          p_poids_unitaire_kg, p_quantite, 'declare')
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.declarer_lot(uuid, text, text, numeric, integer) from public, anon;
grant execute on function public.declarer_lot(uuid, text, text, numeric, integer) to authenticated;
