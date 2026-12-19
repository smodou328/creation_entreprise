-- =====================================================================
-- AgriConnect — 11_comptes_administration.sql
-- Migration à exécuter dans l'éditeur SQL de Supabase pour activer :
--  1. Fermeture / anonymisation volontaire du compte : fermer_mon_compte
--  2. Suppression contrôlée des points et routes : supprimer_point, supprimer_route
--  3. Gestion des administrateurs dans l'UI : lister_comptes_admin, definir_role_admin
--  4. Remplacement des références controle.svg -> controle.jpg dans les données
--  5. Planification automatique de liberer_expires() toutes les 15 min via pg_cron
--     (si l'extension pg_cron est activée dans Database > Extensions > pg_cron)
-- Script idempotent : peut être relancé sans risque.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Fermeture / anonymisation volontaire de son compte par l'utilisateur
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
-- 2. Suppression contrôlée d'un point ou d'une route (admin)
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
-- 3. Liste des comptes avec e-mail et gestion du rôle administrateur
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

revoke execute on function public.fermer_mon_compte(text) from public, anon;
revoke execute on function public.supprimer_point(uuid) from public, anon;
revoke execute on function public.supprimer_route(uuid) from public, anon;
revoke execute on function public.lister_comptes_admin() from public, anon;
revoke execute on function public.definir_role_admin(uuid, boolean, text) from public, anon;
grant execute on function public.fermer_mon_compte(text),
  public.supprimer_point(uuid),
  public.supprimer_route(uuid),
  public.lister_comptes_admin(),
  public.definir_role_admin(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Remplacer l'ancien SVG de démo par la photo réelle controle.jpg
-- ---------------------------------------------------------------------
update public.bons_achat
set photos_enlevement = array_replace(photos_enlevement, '/img/produits/controle.svg', '/img/produits/controle.jpg')
where '/img/produits/controle.svg' = any(photos_enlevement);

update public.incidents
set photos = array_replace(photos, '/img/produits/controle.svg', '/img/produits/controle.jpg')
where '/img/produits/controle.svg' = any(photos);

-- ---------------------------------------------------------------------
-- 5. Expirations automatiques côté serveur via pg_cron (toutes les 15 min)
-- Si pg_cron n'est pas encore activé sur le projet Supabase :
--   Dashboard > Database > Extensions > activer "pg_cron"
--   puis relancer ce script.
-- ---------------------------------------------------------------------
do $$
declare
  v_job_id bigint;
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron non activé automatiquement (%) : activez-le dans Database > Extensions puis relancez ce bloc.', sqlerrm;
  end;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    select jobid into v_job_id from cron.job where jobname = 'agriconnect_liberer_expires';
    if v_job_id is not null then
      perform cron.unschedule(v_job_id);
    end if;
    perform cron.schedule('agriconnect_liberer_expires', '*/15 * * * *', 'select public.liberer_expires();');
    raise notice 'Tâche pg_cron "agriconnect_liberer_expires" planifiée (toutes les 15 minutes).';
  end if;
end $$;
