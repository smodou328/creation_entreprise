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

  perform journaliser(v_cmd.id, 'payee', 'Producteur remplacé : nouveau bon d''achat sur un lot de réserve');
end;
$$;

-- ---------------------------------------------------------------------
-- Règle 10 : décision sur un incident. Remboursement simulé seulement si
-- l'échec vient d'AgriConnect ou d'un partenaire (jamais si client absent).
-- ---------------------------------------------------------------------
create or replace function public.traiter_incident(
  p_incident_id uuid, p_responsabilite text, p_decision text, p_rembourser boolean default false)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_inc incidents%rowtype;
  v_cmd commandes%rowtype;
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
  if coalesce(trim(p_decision), '') = '' then
    raise exception 'Écrivez la décision';
  end if;
  if p_rembourser and p_responsabilite = 'client' then
    raise exception 'Pas de remboursement quand la responsabilité est celle du client';
  end if;

  select * into v_cmd from commandes where id = v_inc.commande_id for update;

  if p_rembourser then
    if v_cmd.paye_le is null or v_cmd.statut = 'remboursee' then
      raise exception 'Cette commande n''a pas de paiement à rembourser';
    end if;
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
  if p_responsabilite = 'partenaire' and v_inc.partenaire_id is not null
     and not (v_inc.type = 'non_conforme' and v_inc.partenaire_type = 'producteur'
              and v_inc.description like 'Refus à l''enlèvement%') then
    if v_inc.partenaire_type = 'producteur' then
      update producteurs set nb_incidents = nb_incidents + 1 where id = v_inc.partenaire_id;
    else
      update profils set nb_incidents = nb_incidents + 1 where id = v_inc.partenaire_id;
    end if;
  end if;

  update incidents set statut = 'traite', responsabilite = p_responsabilite,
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

revoke execute on function public.remplacer_producteur(uuid, uuid) from public, anon;
revoke execute on function public.traiter_incident(uuid, text, text, boolean) from public, anon;
revoke execute on function public.changer_statut_partenaire(text, uuid, text) from public, anon;
revoke execute on function public.stats_tableau_bord() from public, anon;
grant execute on function public.remplacer_producteur(uuid, uuid),
  public.traiter_incident(uuid, text, text, boolean),
  public.changer_statut_partenaire(text, uuid, text),
  public.stats_tableau_bord() to authenticated;
