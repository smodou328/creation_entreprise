-- =====================================================================
-- AgriConnect — 04_storage.sql                       (écrit par le Lot 3,
--                                                     exécuté par le Lot 2)
-- Dossiers de photos (buckets) et règles d'accès.
-- Chemin des fichiers : <bucket>/<id du lot ou de la commande>/<fichier>.jpg
-- =====================================================================

insert into storage.buckets (id, name, public) values
  ('verifications', 'verifications', true),   -- photos du catalogue : publiques
  ('avatars',       'avatars',       true),   -- photos de profil : publiques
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

-- Photos de profil (avatars) : chaque utilisateur connecté gère son dossier <uid>/
drop policy if exists avatars_lecture on storage.objects;
create policy avatars_lecture on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists avatars_envoi on storage.objects;
create policy avatars_envoi on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_modif on storage.objects;
create policy avatars_modif on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_suppression on storage.objects;
create policy avatars_suppression on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
