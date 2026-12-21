-- =====================================================================
-- AgriConnect — 16_photo_profil.sql
-- Migration idempotente : photo de profil pour tous les rôles
-- (client, producteur, point relais, livreur, admin).
-- À exécuter dans Supabase -> SQL Editor.
-- =====================================================================

-- 1. Colonne photo_profil sur public.profils
alter table public.profils
  add column if not exists photo_profil text;

grant update (photo_profil) on public.profils to authenticated;

-- 2. Bucket public « avatars » dans Supabase Storage
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

-- 3. Règles d'accès Storage : lecture publique, écriture/suppression
--    strictement limitées au dossier de l'utilisateur connecté (<uid>/...)
drop policy if exists avatars_lecture on storage.objects;
create policy avatars_lecture on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists avatars_envoi on storage.objects;
create policy avatars_envoi on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_modif on storage.objects;
create policy avatars_modif on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_suppression on storage.objects;
create policy avatars_suppression on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 4. RPC sécurisée pour enregistrer ou retirer sa propre photo de profil
create or replace function public.definir_photo_profil(p_chemin text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_chemin text := nullif(trim(coalesce(p_chemin, '')), '');
begin
  if v_uid is null then
    raise exception 'Connexion requise';
  end if;

  if v_chemin is not null then
    if position('..' in v_chemin) > 0
       or left(v_chemin, length(v_uid::text) + 1) <> v_uid::text || '/'
       or v_chemin !~* '\.(jpg|jpeg|png|webp)$' then
      raise exception 'Chemin de photo de profil invalide';
    end if;
  end if;

  update public.profils
  set photo_profil = v_chemin
  where id = v_uid;
end;
$$;

revoke execute on function public.definir_photo_profil(text) from public, anon;
grant execute on function public.definir_photo_profil(text) to authenticated;
