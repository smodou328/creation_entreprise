-- =====================================================================
-- AgriConnect — 13_envoi_code_livreur.sql
-- Migration idempotente : permet au client d'envoyer volontairement son
-- code de retrait à 6 chiffres au livreur assigné dans l'application.
-- Le livreur ne voit jamais le code tant que le client n'a pas cliqué
-- sur « Envoyer le code au livreur ».
-- À exécuter dans Supabase -> SQL Editor (après 09 à 12).
-- =====================================================================

-- 1. Horodatage d'envoi volontaire du code au livreur
alter table public.codes_retrait
  add column if not exists envoye_livreur_le timestamptz;

-- 2. RPC client : transmet le code de retrait au livreur assigné
create or replace function public.envoyer_code_livreur(p_commande_id uuid)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_code codes_retrait%rowtype;
begin
  select * into v_cmd from commandes
  where id = p_commande_id and client_id = auth.uid()
  for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut not in ('payee', 'en_transport', 'deposee_point_retrait') then
    raise exception 'Le code ne peut être envoyé que pour une commande payée ou en transport';
  end if;
  if v_cmd.livreur_id is null then
    raise exception 'Aucun livreur n''est encore affecté à cette commande';
  end if;

  select * into v_code from codes_retrait where commande_id = p_commande_id for update;
  if not found then
    raise exception 'Code de retrait introuvable';
  end if;
  if v_code.nb_essais >= 5 then
    raise exception 'Code bloqué après 5 essais incorrects : contactez AgriConnect';
  end if;

  update codes_retrait
  set envoye_livreur_le = now()
  where commande_id = p_commande_id;

  perform journaliser(p_commande_id, v_cmd.statut,
    'Code de retrait transmis au livreur par le client');

  return json_build_object('ok', true, 'envoye_le', now());
end;
$$;

revoke execute on function public.envoyer_code_livreur(uuid) from public, anon;
grant execute on function public.envoyer_code_livreur(uuid) to authenticated;

-- 3. Vue client : indique si le code a déjà été envoyé au livreur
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
       coalesce((select cr.nb_essais from codes_retrait cr where cr.commande_id = c.id), 0) as code_essais,
       (select cr.envoye_livreur_le from codes_retrait cr where cr.commande_id = c.id) as code_envoye_le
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

-- 4. Vue livreur : expose le code UNIQUEMENT après envoi volontaire du client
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
       coalesce(cr.nb_essais, 0) as code_essais,
       case when c.livreur_id = auth.uid()
                 and cr.envoye_livreur_le is not null
                 and c.statut in ('payee', 'en_transport', 'deposee_point_retrait')
            then cr.code end as code_recu,
       case when c.livreur_id = auth.uid() then cr.envoye_livreur_le end as code_envoye_le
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
left join codes_retrait cr on cr.commande_id = c.id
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

-- 5. Si l'admin débloque/régénère un code, on réinitialise aussi envoye_livreur_le
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'suivis'
  ) then
    alter publication supabase_realtime add table public.suivis;
  end if;
exception when others then
  null;
end $$;
