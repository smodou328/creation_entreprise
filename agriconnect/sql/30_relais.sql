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
