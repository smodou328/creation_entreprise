-- =====================================================================
-- AgriConnect — 50_livraison.sql                                (Lot 5)
-- Missions des livreurs, devis, paiement simulé, code de retrait,
-- bon d'achat, suivi, livraison, client absent, contestation.
-- =====================================================================

-- Règle 1 : aucun bon d'achat sans commande payée (contrôlé par la base)
create or replace function public.verifier_bon_paye()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (select 1 from commandes where id = new.commande_id and paye_le is not null) then
    raise exception 'Aucun bon d''achat sans paiement du client';
  end if;
  return new;
end;
$$;

drop trigger if exists bon_seulement_si_paye on public.bons_achat;
create trigger bon_seulement_si_paye
  before insert on public.bons_achat
  for each row execute function public.verifier_bon_paye();

-- ---------------------------------------------------------------------
-- Missions visibles par le livreur connecté : celles qui attendent un
-- livreur sur sa route (dans sa capacité) et celles qu'il a acceptées.
-- Le point d'enlèvement suit le bon d'achat en cours (remplacement).
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Commandes du client connecté, avec le produit, le point de retrait et
-- le prénom du livreur (sans prix d'achat ni marge).
-- Suit le bon d'achat actif en cas de remplacement de producteur.
-- ---------------------------------------------------------------------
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

-- Vue admin du nombre d'essais sur les codes de retrait (sans jamais exposer le code secret)
create or replace view public.v_codes_admin as
select cr.commande_id, cr.nb_essais
from codes_retrait cr
where est_admin();

revoke all on public.v_codes_admin from public, anon, authenticated;
grant select on public.v_codes_admin to authenticated;

-- ---------------------------------------------------------------------
-- Étapes 4 et 5 : le premier livreur qui accepte est retenu ; le prix du
-- transport vient de la grille ; la base calcule le devis (prix livré).
-- ---------------------------------------------------------------------
create or replace function public.accepter_mission(p_commande_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd    commandes%rowtype;
  v_lot    lots%rowtype;
  v_tarif  tarifs%rowtype;
  v_moi    profils%rowtype;
  v_route  uuid;
  v_comm   integer;
  v_pp     integer;
  v_mp     integer;
begin
  if mon_role() is distinct from 'livreur' then
    raise exception 'Action réservée aux livreurs partenaires';
  end if;
  select * into v_moi from profils where id = auth.uid();

  -- Verrou : si deux livreurs acceptent en même temps, un seul est retenu
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found then
    raise exception 'Mission introuvable';
  end if;
  if v_cmd.statut <> 'en_attente_livreur' then
    raise exception 'Cette mission a déjà été acceptée par un autre livreur ou annulée';
  end if;
  if v_cmd.reservation_expire_le <= now() then
    raise exception 'La recherche de livreur pour cette commande est terminée';
  end if;

  select * into v_lot from lots where id = v_cmd.lot_id;
  select route_id into v_route from points where id = v_lot.point_relais_id;
  if v_moi.route_id is distinct from v_route then
    raise exception 'Cette mission n''est pas sur votre route';
  end if;
  if v_moi.capacite_kg is not null and v_moi.capacite_kg < v_cmd.quantite * v_lot.poids_unitaire_kg then
    raise exception 'Cette mission dépasse votre capacité de transport';
  end if;

  select * into v_tarif from tarifs where id = v_cmd.tarif_id;
  if not found then
    raise exception 'Tarif de transport introuvable : contactez AgriConnect';
  end if;

  v_comm := round(v_tarif.prix * parametre('taux_commission_transport'))::integer;
  v_pp   := v_cmd.quantite * v_lot.prix_vente_unitaire;
  v_mp   := v_cmd.quantite * v_lot.prix_achat_unitaire;

  update commandes set
    livreur_id           = auth.uid(),
    prix_produits        = v_pp,
    montant_producteur   = v_mp,
    marge                = v_pp - v_mp,
    prix_transport       = v_tarif.prix,
    commission_transport = v_comm,
    montant_livreur      = v_tarif.prix - v_comm,
    total_livre          = v_pp + v_tarif.prix,
    devis_expire_le      = now() + make_interval(hours => parametre('duree_devis_heures')::int),
    statut               = 'devis_envoye'
  where id = p_commande_id;

  perform journaliser(p_commande_id, 'devis_envoye',
    'Livreur trouvé : devis envoyé au client (' || (v_pp + v_tarif.prix) || ' FCFA livrés)');
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 6 : paiement simulé (Wave ou Orange Money), avant tout achat.
-- Renvoie {ok, message, reference, code}.
-- ---------------------------------------------------------------------
create or replace function public.payer_commande(p_commande_id uuid, p_moyen text, p_telephone text)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_lot  lots%rowtype;
  v_tel  text := regexp_replace(coalesce(p_telephone, ''), '[^0-9]', '', 'g');
  v_code text;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut <> 'devis_envoye' then
    raise exception 'Cette commande n''attend pas de paiement';
  end if;

  -- Règle 4 : un devis expiré ne peut plus être payé ; la quantité revient au lot
  if v_cmd.devis_expire_le <= now() then
    perform liberer_reservation(p_commande_id, 'Devis expiré : paiement refusé, quantité libérée');
    return json_build_object('ok', false,
      'message', 'Le devis a expiré : le paiement est refusé et la commande est annulée. Vous pouvez commander à nouveau.');
  end if;

  if p_moyen not in ('wave', 'orange_money') then
    raise exception 'Choisissez Wave ou Orange Money';
  end if;
  if length(v_tel) = 12 and left(v_tel, 3) = '221' then
    v_tel := substr(v_tel, 4);
  end if;
  if v_tel !~ '^7[0-9]{8}$' then
    raise exception 'Numéro de téléphone invalide (9 chiffres, ex. 77 123 45 67)';
  end if;

  update commandes set statut = 'payee', paye_le = now(), moyen_paiement = p_moyen
  where id = p_commande_id;

  -- La quantité réservée est maintenant vendue
  update lots set quantite_reservee = greatest(quantite_reservee - v_cmd.quantite, 0)
  where id = v_cmd.lot_id
  returning * into v_lot;

  perform enregistrer_mouvement('paiement_client', p_commande_id, v_cmd.lot_id, 'agriconnect', null,
                                v_cmd.total_livre, p_moyen);

  -- Code de retrait à 6 chiffres, remis au client seulement
  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into codes_retrait (commande_id, code) values (p_commande_id, v_code);

  -- Étape 7 : AgriConnect achète au producteur, seulement maintenant
  insert into bons_achat (commande_id, lot_id, producteur_id, quantite, montant, statut)
  values (p_commande_id, v_cmd.lot_id, v_lot.producteur_id, v_cmd.quantite, v_cmd.montant_producteur, 'emis');

  perform journaliser(p_commande_id, 'payee',
    'Paiement reçu (simulé, ' || case p_moyen when 'wave' then 'Wave' else 'Orange Money' end
    || ') : bon d''achat envoyé au producteur');

  return json_build_object('ok', true, 'reference', v_cmd.reference, 'code', v_code,
                           'message', 'Paiement reçu');
end;
$$;

-- Le livreur ajoute une étape de suivi pendant le transport
create or replace function public.ajouter_suivi(p_commande_id uuid, p_etape text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not exists (select 1 from commandes where id = p_commande_id and livreur_id = auth.uid()
                 and statut = 'en_transport') then
    raise exception 'Cette commande n''est pas en transport avec vous';
  end if;
  if coalesce(trim(p_etape), '') = '' then
    raise exception 'Indiquez l''étape';
  end if;
  perform journaliser(p_commande_id, 'en_transport', left(trim(p_etape), 200));
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 9 : livraison confirmée par le code du client et des photos.
-- Renvoie {ok, message} ; 5 essais au plus.
-- ---------------------------------------------------------------------
create or replace function public.confirmer_livraison(p_commande_id uuid, p_code text, p_photos text[])
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd  commandes%rowtype;
  v_code codes_retrait%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.livreur_id is distinct from auth.uid() or mon_role() is distinct from 'livreur' then
    raise exception 'Cette livraison ne vous est pas attribuée';
  end if;
  if v_cmd.statut <> 'en_transport' then
    raise exception 'Cette commande n''est pas en transport';
  end if;
  if coalesce(cardinality(p_photos), 0) = 0 then
    raise exception 'Ajoutez au moins une photo de la livraison';
  end if;

  select * into v_code from codes_retrait where commande_id = p_commande_id for update;
  if v_code.nb_essais >= 5 then
    return json_build_object('ok', false,
      'message', 'Trop d''essais : contactez AgriConnect pour débloquer la livraison');
  end if;
  if trim(coalesce(p_code, '')) <> v_code.code then
    update codes_retrait set nb_essais = nb_essais + 1 where commande_id = p_commande_id;
    return json_build_object('ok', false,
      'message', 'Code incorrect. Essais restants : ' || (4 - v_code.nb_essais));
  end if;

  update commandes set statut = 'livree', photos_livraison = p_photos where id = p_commande_id;
  perform enregistrer_mouvement('paiement_livreur', p_commande_id, null, 'livreur', auth.uid(),
                                v_cmd.montant_livreur, 'wave');
  perform journaliser(p_commande_id, 'livree', 'Livraison confirmée par le code du client');
  return json_build_object('ok', true, 'message', 'Livraison confirmée');
end;
$$;

-- Client absent : dépôt au point de retrait, sans remboursement (règle 10)
create or replace function public.declarer_client_absent(p_commande_id uuid, p_photos text[])
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd   commandes%rowtype;
  v_point uuid;
begin
  select * into v_cmd from commandes where id = p_commande_id for update;
  if not found or v_cmd.livreur_id is distinct from auth.uid() or mon_role() is distinct from 'livreur' then
    raise exception 'Cette livraison ne vous est pas attribuée';
  end if;
  if v_cmd.statut <> 'en_transport' then
    raise exception 'Cette commande n''est pas en transport';
  end if;
  if coalesce(cardinality(p_photos), 0) = 0 then
    raise exception 'Ajoutez une photo du dépôt';
  end if;

  v_point := v_cmd.point_retrait_id;
  if v_point is null then
    select p.id into v_point from points p
    join lots l on l.id = v_cmd.lot_id
    join points pr on pr.id = l.point_relais_id
    where p.type = 'retrait' and p.route_id = pr.route_id
    order by p.created_at limit 1;
  end if;

  update commandes set statut = 'deposee_point_retrait', point_retrait_id = v_point,
                       photos_livraison = p_photos
  where id = p_commande_id;

  -- Le livreur a fait sa part : il est payé
  perform enregistrer_mouvement('paiement_livreur', p_commande_id, null, 'livreur', auth.uid(),
                                v_cmd.montant_livreur, 'wave');

  insert into incidents (commande_id, type, partenaire_type, partenaire_id, description, photos,
                         responsabilite, ouvert_par)
  values (p_commande_id, 'client_absent', 'livreur', auth.uid(),
          'Client absent à la livraison : marchandise déposée au point de retrait',
          array(select case when x ~ '^(/|http)' then x else 'livraisons:' || x end from unnest(p_photos) x),
          'client', auth.uid());

  perform journaliser(p_commande_id, 'deposee_point_retrait',
    'Client absent : marchandise déposée au point de retrait, sans remboursement');
end;
$$;

-- Le client confirme avoir récupéré sa marchandise déposée au point de retrait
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

-- Contestation par le client, avec photos : ouvre un incident imputé au bon partenaire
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

revoke execute on function public.verifier_bon_paye() from public, anon, authenticated;
revoke execute on function public.accepter_mission(uuid) from public, anon;
revoke execute on function public.payer_commande(uuid, text, text) from public, anon;
revoke execute on function public.ajouter_suivi(uuid, text) from public, anon;
revoke execute on function public.confirmer_livraison(uuid, text, text[]) from public, anon;
revoke execute on function public.declarer_client_absent(uuid, text[]) from public, anon;
revoke execute on function public.confirmer_reception_retrait(uuid) from public, anon;
revoke execute on function public.contester_commande(uuid, text, text, text[], text) from public, anon;
grant execute on function public.accepter_mission(uuid), public.payer_commande(uuid, text, text),
  public.ajouter_suivi(uuid, text), public.confirmer_livraison(uuid, text, text[]),
  public.declarer_client_absent(uuid, text[]), public.confirmer_reception_retrait(uuid),
  public.contester_commande(uuid, text, text, text[], text)
  to authenticated;
