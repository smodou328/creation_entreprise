-- =====================================================================
-- AgriConnect — 09_commandes_litiges.sql
-- Complète les parcours Commandes, livraisons et litiges :
--   1. Incident créé dès le refus d'un bon d'achat + remboursement direct
--   2. Déblocage / régénération des codes de retrait bloqués (5 essais)
--   3. Enregistrement du retrait effectif après « Client absent »
--   4. Imputation exacte des contestations (producteur / relais / livreur)
--   5. Annulation + remboursement client après paiement (avant enlèvement)
--   6. Vue client synchronisée avec le bon d'achat de remplacement
-- Réexécutable sans perte de données.
-- =====================================================================

-- 1. Nouveau statut 'annule' sur bons_achat
alter table public.bons_achat drop constraint if exists bons_achat_statut_check;
alter table public.bons_achat add constraint bons_achat_statut_check
  check (statut in ('emis', 'confirme', 'refuse', 'enleve', 'non_conforme', 'annule'));

-- 2. repondre_bon : crée un incident quand le producteur refuse le bon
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

-- 3. annuler_commande : gère aussi les commandes payées avant enlèvement (remboursement)
create or replace function public.annuler_commande(p_commande_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;

  if v_cmd.statut in ('en_attente_livreur', 'devis_envoye') then
    perform liberer_reservation(p_commande_id, 'Commande annulée par le client avant le paiement');
    return;
  end if;

  if v_cmd.statut = 'payee' then
    if exists (select 1 from bons_achat where commande_id = p_commande_id and statut = 'enleve') then
      raise exception 'Impossible d''annuler : la marchandise a déjà été enlevée';
    end if;

    for v_bon in
      select * from bons_achat where commande_id = p_commande_id and statut in ('emis', 'confirme') for update
    loop
      update lots set
        quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                                   then quantite_disponible + v_bon.quantite else quantite_disponible end,
        statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                                   then 'disponible' else statut end
      where id = v_bon.lot_id;
      update bons_achat set statut = 'annule', motif = 'Commande annulée par le client'
      where id = v_bon.id;
    end loop;

    update incidents set
      statut = 'traite',
      decision = 'Commande annulée et remboursée au client',
      traite_le = now()
    where commande_id = p_commande_id and statut = 'ouvert' and partenaire_type = 'producteur';

    update commandes set statut = 'remboursee' where id = p_commande_id;
    perform enregistrer_mouvement('remboursement', p_commande_id, null, 'client', auth.uid(),
                                  v_cmd.total_livre, coalesce(v_cmd.moyen_paiement, 'wave'));
    perform journaliser(p_commande_id, 'remboursee',
      'Commande annulée par le client avant enlèvement : remboursement effectué (simulé)');
    return;
  end if;

  raise exception 'Cette commande ne peut plus être annulée';
end;
$$;

-- 4. Vues mises à jour (code_essais et suivi du bon actif côté client)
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
       coalesce((select cr.nb_essais from codes_retrait cr where cr.commande_id = c.id), 0) as code_essais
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
       coalesce((select cr.nb_essais from codes_retrait cr where cr.commande_id = c.id), 0) as code_essais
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

create or replace view public.v_codes_admin as
select cr.commande_id, cr.nb_essais
from codes_retrait cr
where est_admin();

revoke all on public.v_codes_admin from public, anon, authenticated;
grant select on public.v_codes_admin to authenticated;

-- 5. Retrait client et contestation imputée au bon partenaire
create or replace function public.confirmer_reception_retrait(p_commande_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut <> 'deposee_point_retrait' then
    raise exception 'Cette commande n''est pas en attente de retrait';
  end if;

  update commandes set statut = 'cloturee' where id = p_commande_id;
  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'client'),
    decision = 'Réception au point de retrait confirmée par le client',
    traite_le = now()
  where commande_id = p_commande_id and type = 'client_absent' and statut = 'ouvert';

  perform journaliser(p_commande_id, 'cloturee', 'Marchandise récupérée par le client au point de retrait');
end;
$$;

drop function if exists public.contester_commande(uuid, text, text, text[]);
create or replace function public.contester_commande(
  p_commande_id uuid, p_type text, p_description text, p_photos text[] default '{}',
  p_partenaire_type text default null)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd      commandes%rowtype;
  v_bon      bons_achat%rowtype;
  v_lot      lots%rowtype;
  v_relais   uuid;
  v_cible    text;
  v_cible_id uuid;
  v_id       uuid;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid();
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut not in ('payee', 'en_transport', 'livree', 'deposee_point_retrait') then
    raise exception 'Cette commande ne peut pas être contestée';
  end if;
  if p_type not in ('retard', 'perte', 'non_conforme', 'autre') then
    raise exception 'Type de contestation inconnu';
  end if;
  if p_partenaire_type is not null and p_partenaire_type not in ('producteur', 'point_relais', 'livreur') then
    raise exception 'Type de partenaire inconnu';
  end if;
  if coalesce(trim(p_description), '') = '' then
    raise exception 'Décrivez le problème';
  end if;
  if exists (select 1 from incidents where commande_id = p_commande_id and statut = 'ouvert'
             and ouvert_par = auth.uid()) then
    raise exception 'Une contestation est déjà en cours pour cette commande';
  end if;

  select * into v_bon from bons_achat
  where commande_id = p_commande_id and statut in ('enleve', 'confirme', 'emis')
  order by created_at desc limit 1;
  select * into v_lot from lots where id = coalesce(v_bon.lot_id, v_cmd.lot_id);
  select responsable_id into v_relais from points where id = v_lot.point_relais_id;

  v_cible := coalesce(nullif(trim(p_partenaire_type), ''), case
    when p_type = 'non_conforme' then 'producteur'
    when p_type in ('retard', 'perte') then
      case when v_cmd.livreur_id is not null and v_cmd.statut in ('en_transport', 'livree', 'deposee_point_retrait')
           then 'livreur' else 'point_relais' end
    else null
  end);

  if v_cible = 'livreur' then
    v_cible_id := v_cmd.livreur_id;
  elsif v_cible = 'producteur' then
    v_cible_id := coalesce(v_bon.producteur_id, v_lot.producteur_id);
  elsif v_cible = 'point_relais' then
    v_cible_id := v_relais;
  end if;
  if v_cible_id is null then
    v_cible := null;
  end if;

  insert into incidents (commande_id, type, partenaire_type, partenaire_id, description, photos, ouvert_par)
  values (p_commande_id, p_type, v_cible, v_cible_id, left(trim(p_description), 1000),
          array(select case when x ~ '^(/|http)' then x else 'incidents:' || x end
                from unnest(coalesce(p_photos, '{}')) x),
          auth.uid())
  returning id into v_id;

  perform journaliser(p_commande_id, v_cmd.statut, 'Contestation ouverte par le client');
  return v_id;
end;
$$;

revoke execute on function public.confirmer_reception_retrait(uuid) from public, anon;
revoke execute on function public.contester_commande(uuid, text, text, text[], text) from public, anon;
grant execute on function public.confirmer_reception_retrait(uuid),
  public.contester_commande(uuid, text, text, text[], text) to authenticated;

-- 6. Fonctions admin : remplacement, remboursement direct, déblocage code, retrait, traitement incident
create or replace function public.remplacer_producteur(p_bon_id uuid, p_lot_reserve_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_bon     bons_achat%rowtype;
  v_cmd     commandes%rowtype;
  v_ancien  lots%rowtype;
  v_reserve lots%rowtype;
  v_qte integer;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;

  select * into v_bon from bons_achat where id = p_bon_id for update;
  if not found or v_bon.statut not in ('refuse', 'non_conforme') then
    raise exception 'Seul un bon refusé ou non conforme peut être remplacé';
  end if;
  select * into v_cmd from commandes where id = v_bon.commande_id for update;
  if v_cmd.statut <> 'payee' then
    raise exception 'La commande n''attend plus de producteur';
  end if;
  if exists (select 1 from bons_achat where commande_id = v_cmd.id and statut in ('emis', 'confirme', 'enleve')) then
    raise exception 'Cette commande a déjà un bon d''achat en cours';
  end if;

  select * into v_ancien from lots where id = v_bon.lot_id;
  select * into v_reserve from lots where id = p_lot_reserve_id for update;
  if not found or v_reserve.statut <> 'disponible' or v_reserve.valide_jusqu_au <= now() then
    raise exception 'Le lot de réserve n''est pas disponible';
  end if;
  if v_reserve.produit <> v_ancien.produit then
    raise exception 'Le lot de réserve doit être du même produit';
  end if;
  if v_reserve.producteur_id = v_bon.producteur_id then
    raise exception 'Choisissez un autre producteur';
  end if;
  if v_reserve.quantite_disponible * v_reserve.poids_unitaire_kg < v_bon.quantite * v_ancien.poids_unitaire_kg then
    raise exception 'Quantité insuffisante dans le lot de réserve';
  end if;
  if not exists (select 1 from producteurs where id = v_reserve.producteur_id and qualifie and statut = 'actif') then
    raise exception 'Le producteur de réserve doit être qualifié et actif';
  end if;
  if (select route_id from points where id = v_reserve.point_relais_id)
     is distinct from (select route_id from points where id = v_ancien.point_relais_id) then
    raise exception 'Le lot de réserve doit être sur la même route';
  end if;

  v_qte := ceil(v_bon.quantite * v_ancien.poids_unitaire_kg / v_reserve.poids_unitaire_kg)::integer;
  update lots set
    quantite_disponible = quantite_disponible - v_qte,
    statut = case when quantite_disponible - v_qte = 0 then 'epuise' else statut end
  where id = p_lot_reserve_id;

  insert into bons_achat (commande_id, lot_id, producteur_id, quantite, montant, statut)
  values (v_cmd.id, p_lot_reserve_id, v_reserve.producteur_id, v_qte,
          v_qte * v_reserve.prix_achat_unitaire, 'emis');

  update commandes set
    montant_producteur = v_qte * v_reserve.prix_achat_unitaire,
    marge = prix_produits - v_qte * v_reserve.prix_achat_unitaire
  where id = v_cmd.id;

  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'partenaire'),
    decision = 'Producteur remplacé par un lot de réserve',
    traite_le = now()
  where commande_id = v_cmd.id
    and statut = 'ouvert'
    and partenaire_type = 'producteur'
    and (description like 'Refus du producteur : %' or description like 'Refus à l''enlèvement%');

  perform journaliser(v_cmd.id, 'payee', 'Producteur remplacé : nouveau bon d''achat sur un lot de réserve');
end;
$$;

create or replace function public.rembourser_commande(
  p_commande_id uuid, p_decision text default 'Aucun lot de réserve disponible')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.paye_le is null or v_cmd.statut <> 'payee' then
    raise exception 'Cette commande ne peut pas être remboursée ici';
  end if;
  if exists (select 1 from bons_achat where commande_id = p_commande_id and statut = 'enleve') then
    raise exception 'La marchandise a déjà été enlevée';
  end if;

  for v_bon in
    select * from bons_achat where commande_id = p_commande_id and statut in ('emis', 'confirme') for update
  loop
    update lots set
      quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                                 then quantite_disponible + v_bon.quantite else quantite_disponible end,
      statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                                 then 'disponible' else statut end
    where id = v_bon.lot_id;
    update bons_achat set statut = 'annule', motif = left(trim(p_decision), 200) where id = v_bon.id;
  end loop;

  update commandes set statut = 'remboursee' where id = p_commande_id;
  perform enregistrer_mouvement('remboursement', p_commande_id, null, 'client', v_cmd.client_id,
                                v_cmd.total_livre, coalesce(v_cmd.moyen_paiement, 'wave'));

  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'partenaire'),
    decision = coalesce(nullif(trim(p_decision), ''), 'Client remboursé faute de producteur de réserve'),
    traite_le = now()
  where commande_id = p_commande_id and statut = 'ouvert' and partenaire_type = 'producteur';

  perform journaliser(p_commande_id, 'remboursee',
    'Client remboursé (simulé) : ' || coalesce(nullif(trim(p_decision), ''), 'Aucun lot de réserve disponible'));
end;
$$;

create or replace function public.debloquer_code_retrait(
  p_commande_id uuid, p_regenerer boolean default false)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_code codes_retrait%rowtype;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.statut not in ('payee', 'en_transport', 'deposee_point_retrait') then
    raise exception 'Commande introuvable ou non éligible au déblocage';
  end if;
  select * into v_code from codes_retrait where commande_id = p_commande_id for update;
  if not found then
    raise exception 'Aucun code de retrait pour cette commande';
  end if;

  update codes_retrait set
    nb_essais = 0,
    code = case when coalesce(p_regenerer, false)
                then lpad((floor(random() * 1000000))::int::text, 6, '0')
                else code end
  where commande_id = p_commande_id;

  perform journaliser(p_commande_id, v_cmd.statut,
    case when coalesce(p_regenerer, false)
         then 'Code de retrait régénéré et débloqué par AgriConnect'
         else 'Essais du code de retrait réinitialisés par AgriConnect' end);

  return json_build_object('ok', true, 'regenere', coalesce(p_regenerer, false));
end;
$$;

create or replace function public.confirmer_retrait_client(
  p_commande_id uuid, p_code text default null, p_sans_code boolean default false)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_code codes_retrait%rowtype;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.statut <> 'deposee_point_retrait' then
    raise exception 'Cette commande n''est pas en attente au point de retrait';
  end if;

  if not coalesce(p_sans_code, false) then
    select * into v_code from codes_retrait where commande_id = p_commande_id for update;
    if not found or trim(coalesce(p_code, '')) <> v_code.code then
      return json_build_object('ok', false, 'message', 'Code de retrait incorrect.');
    end if;
  end if;

  update commandes set statut = 'cloturee' where id = p_commande_id;
  update incidents set
    statut = 'traite',
    responsabilite = coalesce(responsabilite, 'client'),
    decision = case when coalesce(p_sans_code, false)
                    then 'Marchandise remise au point de retrait (identité vérifiée)'
                    else 'Marchandise retirée au point de retrait avec code' end,
    traite_le = now()
  where commande_id = p_commande_id and type = 'client_absent' and statut = 'ouvert';

  perform journaliser(p_commande_id, 'cloturee',
    'Marchandise remise au client au point de retrait');
  return json_build_object('ok', true, 'message', 'Retrait enregistré : commande clôturée.');
end;
$$;

drop function if exists public.traiter_incident(uuid, text, text, boolean);
create or replace function public.traiter_incident(
  p_incident_id uuid, p_responsabilite text, p_decision text, p_rembourser boolean default false,
  p_partenaire_type text default null, p_partenaire_id uuid default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_inc incidents%rowtype;
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
  v_cible_type text;
  v_cible_id   uuid;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  select * into v_inc from incidents where id = p_incident_id for update;
  if not found or v_inc.statut <> 'ouvert' then
    raise exception 'Incident introuvable ou déjà traité';
  end if;
  if p_responsabilite not in ('agriconnect', 'partenaire', 'client') then
    raise exception 'Responsabilité inconnue';
  end if;
  if p_partenaire_type is not null and p_partenaire_type not in ('producteur', 'point_relais', 'livreur') then
    raise exception 'Type de partenaire inconnu';
  end if;
  if coalesce(trim(p_decision), '') = '' then
    raise exception 'Écrivez la décision';
  end if;
  if p_rembourser and p_responsabilite = 'client' then
    raise exception 'Pas de remboursement quand la responsabilité est celle du client';
  end if;

  v_cible_type := coalesce(nullif(trim(p_partenaire_type), ''), v_inc.partenaire_type);
  v_cible_id   := coalesce(p_partenaire_id, v_inc.partenaire_id);
  if p_responsabilite = 'partenaire' and (v_cible_type is null or v_cible_id is null) then
    raise exception 'Choisissez le partenaire responsable';
  end if;

  select * into v_cmd from commandes where id = v_inc.commande_id for update;

  if p_rembourser then
    if v_cmd.paye_le is null or v_cmd.statut = 'remboursee' then
      raise exception 'Cette commande n''a pas de paiement à rembourser';
    end if;
    for v_bon in
      select * from bons_achat where commande_id = v_cmd.id and statut in ('emis', 'confirme') for update
    loop
      update lots set
        quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                                   then quantite_disponible + v_bon.quantite else quantite_disponible end,
        statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                                   then 'disponible' else statut end
      where id = v_bon.lot_id;
      update bons_achat set statut = 'annule', motif = 'Commande remboursée' where id = v_bon.id;
    end loop;
    update commandes set statut = 'remboursee' where id = v_cmd.id;
    perform enregistrer_mouvement('remboursement', v_cmd.id, null, 'client', v_cmd.client_id,
                                  v_cmd.total_livre, coalesce(v_cmd.moyen_paiement, 'wave'));
    perform journaliser(v_cmd.id, 'remboursee', 'Client remboursé (simulé) : ' || trim(p_decision));
  elsif v_cmd.statut = 'deposee_point_retrait' then
    update commandes set statut = 'cloturee' where id = v_cmd.id;
    perform journaliser(v_cmd.id, 'cloturee', 'Incident traité : ' || trim(p_decision));
  elsif v_cmd.id is not null then
    perform journaliser(v_cmd.id, v_cmd.statut, 'Incident traité : ' || trim(p_decision));
  end if;

  if p_responsabilite = 'partenaire' and v_cible_id is not null
     and not (v_inc.type = 'non_conforme' and v_cible_type = 'producteur'
              and v_inc.description like 'Refus à l''enlèvement%')
     and not (v_inc.type = 'autre' and v_cible_type = 'producteur'
              and v_inc.description like 'Refus du producteur : %') then
    if v_cible_type = 'producteur' then
      update producteurs set nb_incidents = nb_incidents + 1 where id = v_cible_id;
    else
      update profils set nb_incidents = nb_incidents + 1 where id = v_cible_id;
    end if;
  end if;

  update incidents set statut = 'traite', responsabilite = p_responsabilite,
                       partenaire_type = v_cible_type, partenaire_id = v_cible_id,
                       decision = trim(p_decision), traite_le = now()
  where id = p_incident_id;
end;
$$;

revoke execute on function public.remplacer_producteur(uuid, uuid) from public, anon;
revoke execute on function public.rembourser_commande(uuid, text) from public, anon;
revoke execute on function public.debloquer_code_retrait(uuid, boolean) from public, anon;
revoke execute on function public.confirmer_retrait_client(uuid, text, boolean) from public, anon;
revoke execute on function public.traiter_incident(uuid, text, text, boolean, text, uuid) from public, anon;
grant execute on function public.remplacer_producteur(uuid, uuid),
  public.rembourser_commande(uuid, text),
  public.debloquer_code_retrait(uuid, boolean),
  public.confirmer_retrait_client(uuid, text, boolean),
  public.traiter_incident(uuid, text, text, boolean, text, uuid) to authenticated;

-- 7. Rattrapage : ouvre un incident pour toute commande payée dont le bon a été refusé sans incident ouvert
insert into public.incidents (commande_id, type, partenaire_type, partenaire_id, description, responsabilite, ouvert_par)
select b.commande_id, 'autre', 'producteur', b.producteur_id,
       'Refus du producteur : ' || coalesce(nullif(trim(b.motif), ''), 'Producteur indisponible'),
       'partenaire', null
from public.bons_achat b
join public.commandes c on c.id = b.commande_id
where c.statut = 'payee'
  and b.statut = 'refuse'
  and not exists (select 1 from public.bons_achat a where a.commande_id = c.id and a.statut in ('emis', 'confirme', 'enleve'))
  and not exists (select 1 from public.incidents i where i.commande_id = c.id and i.statut = 'ouvert');
