-- =====================================================================
-- AgriConnect — 08_produits_frais.sql
-- Ajoute les produits frais (tomate, concombre, carotte, chou, poivron,
-- salade), empêche la duplication d'un lot actif par producteur et
-- produit, et ajoute 1 lot de démonstration par nouveau produit.
-- Réexécutable sans perte de données.
-- =====================================================================

alter table public.lots drop constraint if exists lots_produit_check;
alter table public.lots add constraint lots_produit_check
  check (produit in (
    'oignon', 'pomme_de_terre', 'tomate', 'concombre',
    'carotte', 'chou', 'poivron', 'salade',
    'mil', 'mais', 'riz_local', 'niebe', 'arachide'
  ));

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

-- Met à jour les anciens chemins .svg vers .jpg si besoin
update public.lots
set photos = array(
  select regexp_replace(x, '^/img/produits/(oignon|pomme_de_terre|tomate|concombre|carotte|chou|poivron|salade|mil|mais|riz_local|niebe|arachide)\.svg$', '/img/produits/\1.jpg')
  from unnest(photos) x
)
where exists (
  select 1 from unnest(photos) x where x ~ '^/img/produits/(oignon|pomme_de_terre|tomate|concombre|carotte|chou|poivron|salade|mil|mais|riz_local|niebe|arachide)\.svg$'
);

-- Ajoute 1 lot disponible par nouveau produit frais si aucun n'existe encore
do $$
declare
  v_marge numeric := public.parametre('taux_marge');
  v_jours integer := public.parametre('validite_lot_jours')::integer;
  v_items jsonb := '[
    {"produit":"tomate",    "qte":250, "prix":450},
    {"produit":"concombre", "qte":180, "prix":400},
    {"produit":"carotte",   "qte":300, "prix":350},
    {"produit":"chou",      "qte":220, "prix":300},
    {"produit":"poivron",   "qte":150, "prix":750},
    {"produit":"salade",    "qte":120, "prix":500}
  ]'::jsonb;
  v_item  jsonb;
  v_prod  record;
  v_idx   integer := 0;
begin
  for v_item in select * from jsonb_array_elements(v_items) loop
    if not exists (
      select 1 from public.lots
      where produit = v_item ->> 'produit' and statut = 'disponible'
    ) then
      select pr.id as producteur_id, pr.point_relais_id, pt.responsable_id
      into v_prod
      from public.producteurs pr
      join public.points pt on pt.id = pr.point_relais_id
      where pr.qualifie and pr.statut = 'actif'
      order by pr.created_at, pr.id
      offset (v_idx % greatest((select count(*) from public.producteurs where qualifie and statut = 'actif'), 1))
      limit 1;

      if found then
        insert into public.lots (
          producteur_id, point_relais_id, produit, categorie, unite, poids_unitaire_kg,
          quantite_declaree, poids_pese_kg, criteres, photos,
          prix_achat_unitaire, prix_vente_unitaire, quantite_disponible, quantite_reservee,
          verifie_par, verifie_le, valide_jusqu_au, statut
        ) values (
          v_prod.producteur_id,
          v_prod.point_relais_id,
          v_item ->> 'produit',
          'legumes',
          'kg',
          1,
          (v_item ->> 'qte')::integer,
          (v_item ->> 'qte')::integer,
          array['Produits frais et fermes', 'Sans taches ni pourriture', 'Calibre homogène', 'Caisses ou sacs propres'],
          array['/img/produits/' || (v_item ->> 'produit') || '.jpg'],
          (v_item ->> 'prix')::integer,
          round((v_item ->> 'prix')::numeric * (1 + v_marge))::integer,
          (v_item ->> 'qte')::integer,
          0,
          v_prod.responsable_id,
          now(),
          now() + make_interval(days => v_jours),
          'disponible'
        );
      end if;
    end if;
    v_idx := v_idx + 1;
  end loop;
end $$;
