-- =====================================================================
-- AgriConnect — 12_temps_reel_pwa_accueil.sql
-- Migration à exécuter dans l'éditeur SQL de Supabase pour activer :
--  1. Compteurs publics en direct sur la page d'accueil : stats_accueil()
--  2. Upload de photos à la déclaration d'un lot (producteur et point relais) :
--     règle Storage photos_verif_envoi + enregistrer_photos_declaration()
--  3. Publication Supabase Realtime sur commandes, bons_achat, suivis et lots
--     (mise à jour instantanée sur deux téléphones pendant la démo)
-- Script idempotent : peut être relancé sans risque.
-- =====================================================================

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

grant execute on function public.stats_accueil() to anon, authenticated;

-- Autoriser aussi le producteur du lot à envoyer sa photo de déclaration dans verifications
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

revoke execute on function public.enregistrer_photos_declaration(uuid, text[]) from public, anon;
grant execute on function public.enregistrer_photos_declaration(uuid, text[]) to authenticated;

-- Active Supabase Realtime sur les tables métier suivies en direct
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['commandes', 'bons_achat', 'suivis', 'lots'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
      ) then
        begin
          execute format('alter publication supabase_realtime add table public.%I', v_table);
        exception when others then
          raise notice 'Realtime non activé automatiquement sur % : %', v_table, sqlerrm;
        end;
      end if;
    end loop;
  end if;
end $$;
