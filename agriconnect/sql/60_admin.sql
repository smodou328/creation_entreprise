-- =====================================================================
-- AgriConnect — 60_admin.sql                                    (Lot 6)
-- Remplacement d'un producteur, incidents et remboursements,
-- qualification et suspension des partenaires, tableau de bord.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Règle 7 : remplacer un producteur défaillant par un lot de réserve
-- du même produit. Le prix payé par le client ne change pas.
-- ---------------------------------------------------------------------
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

  -- Même poids que la commande, au prix producteur du lot de réserve
  v_qte := ceil(v_bon.quantite * v_ancien.poids_unitaire_kg / v_reserve.poids_unitaire_kg)::integer;
  update lots set
    quantite_disponible = quantite_disponible - v_qte,
    statut = case when quantite_disponible - v_qte = 0 then 'epuise' else statut end
  where id = p_lot_reserve_id;

  insert into bons_achat (commande_id, lot_id, producteur_id, quantite, montant, statut)
  values (v_cmd.id, p_lot_reserve_id, v_reserve.producteur_id, v_qte,
          v_qte * v_reserve.prix_achat_unitaire, 'emis');

  -- AgriConnect absorbe l'écart de prix : la marge est recalculée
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

-- Remboursement direct par l'admin si aucun producteur de réserve n'est disponible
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

-- Débloque un code de retrait bloqué après 5 essais (avec régénération optionnelle)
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

-- Enregistre la remise effective au client d'une commande déposée au point de retrait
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

-- ---------------------------------------------------------------------
-- Règle 10 : décision sur un incident. Remboursement simulé seulement si
-- l'échec vient d'AgriConnect ou d'un partenaire (jamais si client absent).
-- ---------------------------------------------------------------------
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

  -- Fiabilité des partenaires : un incident de plus quand ils sont responsables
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

-- ---------------------------------------------------------------------
-- Qualifier, suspendre ou réactiver un partenaire.
-- p_type : 'producteur' (id de la fiche producteur) ou 'profil' (compte)
-- Un partenaire suspendu ne reçoit plus de commande ni de mission,
-- et ses lots disparaissent du catalogue.
-- ---------------------------------------------------------------------
create or replace function public.changer_statut_partenaire(p_type text, p_id uuid, p_action text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_profil uuid;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;
  if p_action not in ('qualifier', 'suspendre', 'reactiver') then
    raise exception 'Action inconnue';
  end if;

  if p_type = 'producteur' then
    select profil_id into v_profil from producteurs where id = p_id;
    if not found then
      raise exception 'Producteur introuvable';
    end if;
    if p_action = 'qualifier' then
      update producteurs set qualifie = true, statut = 'actif' where id = p_id;
    elsif p_action = 'suspendre' then
      update producteurs set statut = 'suspendu' where id = p_id;
      update lots set statut = 'retire' where producteur_id = p_id and statut in ('declare', 'disponible', 'epuise');
      if v_profil is not null then
        update profils set statut = 'suspendu' where id = v_profil;
      end if;
    else
      update producteurs set statut = 'actif' where id = p_id;
      if v_profil is not null then
        update profils set statut = 'actif' where id = v_profil;
      end if;
    end if;

  elsif p_type = 'profil' then
    if p_id = auth.uid() then
      raise exception 'Vous ne pouvez pas changer votre propre statut';
    end if;
    if (select role from profils where id = p_id) = 'admin' then
      raise exception 'Le statut d''un administrateur ne se change pas ici';
    end if;
    if p_action = 'suspendre' then
      update profils set statut = 'suspendu' where id = p_id;
      -- Point relais suspendu : ses lots sortent du catalogue
      update lots set statut = 'retire'
      where point_relais_id in (select id from points where responsable_id = p_id)
        and statut in ('declare', 'disponible', 'epuise');
      update producteurs set statut = 'suspendu' where profil_id = p_id;
    else
      update profils set statut = 'actif' where id = p_id;
      update producteurs set statut = 'actif' where profil_id = p_id;
    end if;
  else
    raise exception 'Type de partenaire inconnu';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Chiffres du tableau de bord, calculés dans la base
-- ---------------------------------------------------------------------
create or replace function public.stats_tableau_bord()
returns json
language plpgsql stable security definer
set search_path = public
as $$
declare
  v json;
begin
  if not est_admin() then
    raise exception 'Action réservée à l''administrateur';
  end if;

  with payees as (
    select * from commandes
    where paye_le is not null and statut <> 'remboursee'
  ),
  mv as (
    select type, sum(montant)::bigint as total from mouvements group by type
  )
  select json_build_object(
    'commandes_par_statut', (select coalesce(json_object_agg(statut, n), '{}'::json)
                             from (select statut, count(*) as n from commandes group by statut) s),
    'nb_commandes',         (select count(*) from commandes),
    'nb_commandes_payees',  (select count(*) from payees),
    'total_livre',          (select coalesce(sum(total_livre), 0) from payees),
    'marges',               (select coalesce(sum(marge), 0) from payees),
    'commissions_transport',(select coalesce(sum(commission_transport), 0) from payees),
    'paiements_producteurs',coalesce((select total from mv where type = 'paiement_producteur'), 0),
    'paiements_livreurs',   coalesce((select total from mv where type = 'paiement_livreur'), 0),
    'remunerations_relais', coalesce((select total from mv where type = 'remuneration_point_relais'), 0),
    'remboursements',       coalesce((select total from mv where type = 'remboursement'), 0),
    'fonds_reserve_initial', parametre('fonds_reserve_initial'),
    'fonds_reserve',        parametre('fonds_reserve_initial')
                            - coalesce((select total from mv where type = 'remboursement'), 0),
    'lots_disponibles',     (select count(*) from v_catalogue),
    'incidents_ouverts',    (select count(*) from incidents where statut = 'ouvert'),
    'partenaires_en_alerte',(select count(*) from producteurs where nb_incidents >= parametre('seuil_incidents'))
                          + (select count(*) from profils where nb_incidents >= parametre('seuil_incidents')),
    'revenus_par_jour',     (select coalesce(json_agg(j order by j.jour), '[]'::json) from (
                               select to_char(d::date, 'YYYY-MM-DD') as jour,
                                      coalesce(sum(p.marge), 0) as marges,
                                      coalesce(sum(p.commission_transport), 0) as commissions
                               from generate_series(current_date - 13, current_date, interval '1 day') d
                               left join payees p on p.paye_le::date = d::date
                               group by d) j)
  ) into v;
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Fermeture / anonymisation volontaire de son compte par l'utilisateur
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
-- Suppression contrôlée d'un point ou d'une route (admin)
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
-- Liste des comptes avec e-mail et gestion du rôle administrateur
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

revoke execute on function public.remplacer_producteur(uuid, uuid) from public, anon;
revoke execute on function public.rembourser_commande(uuid, text) from public, anon;
revoke execute on function public.debloquer_code_retrait(uuid, boolean) from public, anon;
revoke execute on function public.confirmer_retrait_client(uuid, text, boolean) from public, anon;
revoke execute on function public.traiter_incident(uuid, text, text, boolean, text, uuid) from public, anon;
revoke execute on function public.changer_statut_partenaire(text, uuid, text) from public, anon;
revoke execute on function public.stats_tableau_bord() from public, anon;
revoke execute on function public.fermer_mon_compte(text) from public, anon;
revoke execute on function public.supprimer_point(uuid) from public, anon;
revoke execute on function public.supprimer_route(uuid) from public, anon;
revoke execute on function public.lister_comptes_admin() from public, anon;
revoke execute on function public.definir_role_admin(uuid, boolean, text) from public, anon;
grant execute on function public.remplacer_producteur(uuid, uuid),
  public.rembourser_commande(uuid, text),
  public.debloquer_code_retrait(uuid, boolean),
  public.confirmer_retrait_client(uuid, text, boolean),
  public.traiter_incident(uuid, text, text, boolean, text, uuid),
  public.changer_statut_partenaire(text, uuid, text),
  public.stats_tableau_bord(),
  public.fermer_mon_compte(text),
  public.supprimer_point(uuid),
  public.supprimer_route(uuid),
  public.lister_comptes_admin(),
  public.definir_role_admin(uuid, boolean, text) to authenticated;
