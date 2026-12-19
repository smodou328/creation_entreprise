-- =====================================================================
-- AgriConnect — 40_catalogue_commande.sql                       (Lot 4)
-- Catalogue public, commande avec réservation, expirations, notes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Catalogue public : lots vérifiés, disponibles et non expirés.
-- Colonnes publiques seulement : jamais le téléphone du producteur.
-- ---------------------------------------------------------------------
create or replace view public.v_catalogue as
select l.id, l.produit, l.categorie, l.unite, l.poids_unitaire_kg, l.poids_pese_kg,
       l.criteres, l.photos, l.prix_vente_unitaire, l.quantite_disponible,
       l.valide_jusqu_au, l.verifie_le,
       p.id as point_relais_id, p.nom as point_relais_nom, p.commune as point_relais_commune,
       p.region, p.route_id,
       pr.prenom as producteur_prenom, pr.village as producteur_village,
       pr.note_moyenne as producteur_note, pr.nb_notes as producteur_nb_notes,
       rp.note_moyenne as point_relais_note, rp.nb_notes as point_relais_nb_notes
from lots l
join points p on p.id = l.point_relais_id
join producteurs pr on pr.id = l.producteur_id
left join profils rp on rp.id = p.responsable_id
where l.statut = 'disponible'
  and l.valide_jusqu_au > now()
  and l.quantite_disponible > 0
  and pr.statut = 'actif'
  and pr.qualifie
  and coalesce(rp.statut, 'actif') = 'actif';

revoke all on public.v_catalogue from public, anon, authenticated;
grant select on public.v_catalogue to anon, authenticated;

-- ---------------------------------------------------------------------
-- Tarif de la grille pour une route, une destination et un poids
-- ---------------------------------------------------------------------
create or replace function public.trouver_tarif(
  p_route_id uuid, p_poids_kg numeric, p_point_retrait_id uuid, p_zone text)
returns tarifs
language sql stable security definer
set search_path = public
as $$
  select t.* from tarifs t
  where t.route_id = p_route_id
    and p_poids_kg > t.poids_min_kg and p_poids_kg <= t.poids_max_kg
    and ((p_point_retrait_id is not null and t.destination = 'point_retrait'
          and t.point_retrait_id = p_point_retrait_id)
      or (p_point_retrait_id is null and t.destination = 'domicile' and t.zone = p_zone))
  order by t.prix
  limit 1
$$;

-- Estimation indicative du transport (le prix définitif vient du devis)
create or replace function public.estimer_transport(
  p_lot_id uuid, p_quantite integer, p_point_retrait_id uuid default null, p_zone text default null)
returns integer
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_lot lots%rowtype;
  v_route uuid;
  v_tarif tarifs%rowtype;
begin
  select * into v_lot from lots where id = p_lot_id;
  if not found then
    return null;
  end if;
  select route_id into v_route from points where id = v_lot.point_relais_id;
  v_tarif := trouver_tarif(v_route, p_quantite * v_lot.poids_unitaire_kg, p_point_retrait_id, p_zone);
  return v_tarif.prix;
end;
$$;

-- Libère la quantité réservée par une commande non payée
create or replace function public.liberer_reservation(p_commande_id uuid, p_motif text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
begin
  select * into v_cmd from commandes where id = p_commande_id for update;
  if v_cmd.statut not in ('en_attente_livreur', 'devis_envoye') then
    return;
  end if;
  update lots set
    quantite_reservee   = greatest(quantite_reservee - v_cmd.quantite, 0),
    quantite_disponible = case when statut in ('disponible', 'epuise') and valide_jusqu_au > now()
                               then quantite_disponible + v_cmd.quantite else quantite_disponible end,
    statut              = case when statut = 'epuise' and valide_jusqu_au > now()
                               then 'disponible' else statut end
  where id = v_cmd.lot_id;
  update commandes set statut = 'annulee' where id = p_commande_id;
  perform journaliser(p_commande_id, 'annulee', p_motif);
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 3 : le client commande ; la quantité est réservée
-- ---------------------------------------------------------------------
create or replace function public.creer_commande(
  p_lot_id uuid,
  p_quantite integer,
  p_mode_reception text,
  p_point_retrait_id uuid,
  p_zone text,
  p_adresse text,
  p_creneau text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_lot   lots%rowtype;
  v_route uuid;
  v_tarif tarifs%rowtype;
  v_poids numeric;
  v_id    uuid;
  v_ref   text;
begin
  if mon_role() is distinct from 'client' then
    raise exception 'Seuls les clients (banabanas, grossistes) peuvent commander';
  end if;

  select * into v_lot from lots where id = p_lot_id for update;
  if not found or v_lot.statut <> 'disponible' or v_lot.valide_jusqu_au <= now() then
    raise exception 'Ce lot n''est plus disponible';
  end if;
  if not exists (select 1 from v_catalogue where id = p_lot_id) then
    raise exception 'Ce lot n''est plus disponible';
  end if;
  if coalesce(p_quantite, 0) <= 0 then
    raise exception 'La quantité doit être supérieure à 0';
  end if;
  if p_quantite > v_lot.quantite_disponible then
    raise exception 'Quantité trop élevée : % disponible(s)', v_lot.quantite_disponible;
  end if;
  if coalesce(trim(p_creneau), '') = '' then
    raise exception 'Choisissez un créneau';
  end if;

  select route_id into v_route from points where id = v_lot.point_relais_id;
  v_poids := p_quantite * v_lot.poids_unitaire_kg;

  if p_mode_reception = 'point_retrait' then
    if not exists (select 1 from points where id = p_point_retrait_id and type = 'retrait'
                   and route_id = v_route) then
      raise exception 'Point de retrait inconnu sur cette route';
    end if;
    v_tarif := trouver_tarif(v_route, v_poids, p_point_retrait_id, null);
    p_zone := null;
    p_adresse := null;
  elsif p_mode_reception = 'domicile' then
    -- Règle 9 : livraison à domicile seulement dans une zone couverte,
    -- avec une adresse validée avant le paiement
    if coalesce(trim(p_adresse), '') = '' then
      raise exception 'Indiquez l''adresse de livraison';
    end if;
    if not exists (select 1 from tarifs where route_id = v_route and destination = 'domicile'
                   and zone = p_zone) then
      raise exception 'Cette zone n''est pas couverte par la livraison à domicile';
    end if;
    v_tarif := trouver_tarif(v_route, v_poids, null, p_zone);
    p_point_retrait_id := null;
  else
    raise exception 'Mode de réception inconnu';
  end if;

  if v_tarif.id is null then
    raise exception 'Aucun tarif de transport pour % kg vers cette destination', v_poids;
  end if;

  -- Réservation de la quantité
  update lots set
    quantite_disponible = quantite_disponible - p_quantite,
    quantite_reservee   = quantite_reservee + p_quantite,
    statut = case when quantite_disponible - p_quantite = 0 then 'epuise' else statut end
  where id = p_lot_id;

  v_ref := 'AC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('commande_seq')::text, 4, '0');

  insert into commandes (reference, client_id, lot_id, quantite, mode_reception, point_retrait_id,
                         zone, adresse, tarif_id, creneau, reservation_expire_le, statut)
  values (v_ref, auth.uid(), p_lot_id, p_quantite, p_mode_reception, p_point_retrait_id,
          p_zone, nullif(trim(p_adresse), ''), v_tarif.id, trim(p_creneau),
          now() + make_interval(hours => parametre('recherche_livreur_heures')::int),
          'en_attente_livreur')
  returning id into v_id;

  perform journaliser(v_id, 'en_attente_livreur', 'Commande passée : quantité réservée, recherche d''un livreur');
  return v_id;
end;
$$;

-- Annulation par le client (avant paiement, ou après paiement avant enlèvement)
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

-- ---------------------------------------------------------------------
-- Retire les lots expirés et libère les réservations et devis dépassés.
-- Appelée à l'ouverture du catalogue et des commandes (même par un visiteur).
-- ---------------------------------------------------------------------
create or replace function public.liberer_expires()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select id, statut from commandes
    where (statut = 'en_attente_livreur' and reservation_expire_le < now())
       or (statut = 'devis_envoye' and devis_expire_le < now())
    for update skip locked
  loop
    perform liberer_reservation(r.id,
      case when r.statut = 'en_attente_livreur'
           then 'Aucun livreur trouvé à temps : commande annulée, quantité libérée'
           else 'Devis expiré : commande annulée, quantité libérée' end);
  end loop;

  update lots set statut = 'expire'
  where statut in ('disponible', 'epuise') and valide_jusqu_au < now();
end;
$$;

-- ---------------------------------------------------------------------
-- Étape 9 : le client note le livreur, le producteur et le point relais
-- ---------------------------------------------------------------------
create or replace function public.recalculer_note(p_cible_type text, p_cible_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_moy numeric;
  v_nb  integer;
begin
  select round(avg(note)::numeric, 2), count(*) into v_moy, v_nb
  from notes where cible_type = p_cible_type and cible_id = p_cible_id;
  if p_cible_type = 'producteur' then
    update producteurs set note_moyenne = coalesce(v_moy, 0), nb_notes = v_nb where id = p_cible_id;
  else
    update profils set note_moyenne = coalesce(v_moy, 0), nb_notes = v_nb where id = p_cible_id;
  end if;
end;
$$;

create or replace function public.noter_commande(
  p_commande_id uuid,
  p_note_livreur integer,
  p_note_producteur integer,
  p_note_point_relais integer,
  p_commentaire text default '')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_cmd commandes%rowtype;
  v_bon bons_achat%rowtype;
  v_relais uuid;
begin
  select * into v_cmd from commandes where id = p_commande_id and client_id = auth.uid() for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_cmd.statut <> 'livree' then
    raise exception 'Vous pourrez noter le service après la livraison';
  end if;
  if exists (select 1 from notes where commande_id = p_commande_id) then
    raise exception 'Cette commande a déjà été notée';
  end if;
  if p_note_livreur not between 1 and 5 or p_note_producteur not between 1 and 5
     or p_note_point_relais not between 1 and 5 then
    raise exception 'Chaque note va de 1 à 5 étoiles';
  end if;

  select * into v_bon from bons_achat where commande_id = p_commande_id and statut = 'enleve'
  order by created_at desc limit 1;
  select p.responsable_id into v_relais from lots l join points p on p.id = l.point_relais_id
  where l.id = v_bon.lot_id;

  insert into notes (commande_id, auteur_id, cible_type, cible_id, note, commentaire) values
    (p_commande_id, auth.uid(), 'livreur', v_cmd.livreur_id, p_note_livreur, left(coalesce(p_commentaire, ''), 500)),
    (p_commande_id, auth.uid(), 'producteur', v_bon.producteur_id, p_note_producteur, ''),
    (p_commande_id, auth.uid(), 'point_relais', coalesce(v_relais, v_bon.lot_id), p_note_point_relais, '');

  perform recalculer_note('livreur', v_cmd.livreur_id);
  perform recalculer_note('producteur', v_bon.producteur_id);
  if v_relais is not null then
    perform recalculer_note('point_relais', v_relais);
  end if;

  update commandes set statut = 'cloturee' where id = p_commande_id;
  perform journaliser(p_commande_id, 'cloturee', 'Service noté par le client : commande clôturée');
end;
$$;

-- Compteurs publics de la page d'accueil (aucune donnée personnelle)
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

revoke execute on function public.trouver_tarif(uuid, numeric, uuid, text) from public, anon, authenticated;
revoke execute on function public.liberer_reservation(uuid, text) from public, anon, authenticated;
revoke execute on function public.recalculer_note(text, uuid) from public, anon, authenticated;
revoke execute on function public.creer_commande(uuid, integer, text, uuid, text, text, text) from public, anon;
revoke execute on function public.annuler_commande(uuid) from public, anon;
revoke execute on function public.noter_commande(uuid, integer, integer, integer, text) from public, anon;
grant execute on function public.creer_commande(uuid, integer, text, uuid, text, text, text),
  public.annuler_commande(uuid),
  public.noter_commande(uuid, integer, integer, integer, text) to authenticated;
grant execute on function public.estimer_transport(uuid, integer, uuid, text),
  public.liberer_expires(),
  public.stats_accueil() to anon, authenticated;
