-- =====================================================================
-- AgriConnect — 03_rls.sql                                      (Lot 2)
-- Row Level Security : chaque rôle ne lit et ne modifie que ce qui le
-- concerne. Toutes les tables ont RLS activé. Les tables métier n'ont
-- AUCUNE règle d'écriture : on n'y écrit que par les fonctions SQL.
-- =====================================================================

alter table public.routes        enable row level security;
alter table public.profils       enable row level security;
alter table public.points        enable row level security;
alter table public.producteurs   enable row level security;
alter table public.tarifs        enable row level security;
alter table public.parametres    enable row level security;
alter table public.lots          enable row level security;
alter table public.commandes     enable row level security;
alter table public.codes_retrait enable row level security;
alter table public.bons_achat    enable row level security;
alter table public.suivis        enable row level security;
alter table public.mouvements    enable row level security;
alter table public.incidents     enable row level security;
alter table public.notes         enable row level security;

-- ---------------------------------------------------------------- profils
drop policy if exists profils_lecture on public.profils;
create policy profils_lecture on public.profils
  for select using (id = auth.uid() or est_admin());

drop policy if exists profils_modification on public.profils;
create policy profils_modification on public.profils
  for update using (id = auth.uid()) with check (id = auth.uid());

-- RLS autorise une ligne entière : on limite en plus les colonnes
-- modifiables, sinon un utilisateur pourrait changer son rôle ou son statut.
revoke all on public.profils from anon;
revoke insert, update, delete on public.profils from authenticated;
grant select on public.profils to authenticated;
grant update (nom, prenom, telephone, type_client, capacite_kg, route_id, photo_profil) on public.profils to authenticated;

-- ------------------------------------- routes, points, tarifs, parametres
drop policy if exists routes_lecture on public.routes;
create policy routes_lecture on public.routes for select using (true);
drop policy if exists routes_admin on public.routes;
create policy routes_admin   on public.routes for all using (est_admin()) with check (est_admin());

drop policy if exists points_lecture on public.points;
create policy points_lecture on public.points for select using (true);
drop policy if exists points_admin on public.points;
create policy points_admin   on public.points for all using (est_admin()) with check (est_admin());

drop policy if exists tarifs_lecture on public.tarifs;
create policy tarifs_lecture on public.tarifs for select using (true);
drop policy if exists tarifs_admin on public.tarifs;
create policy tarifs_admin   on public.tarifs for all using (est_admin()) with check (est_admin());

drop policy if exists parametres_lecture on public.parametres;
create policy parametres_lecture on public.parametres for select using (auth.uid() is not null);
drop policy if exists parametres_admin on public.parametres;
create policy parametres_admin   on public.parametres for all using (est_admin()) with check (est_admin());

grant select on public.routes, public.points, public.tarifs to anon, authenticated;
grant insert, update, delete on public.routes, public.points, public.tarifs to authenticated;
revoke all on public.parametres from anon;
grant select, insert, update, delete on public.parametres to authenticated;

-- ----------------------------------------------------------- producteurs
-- Le téléphone d'un producteur n'est visible que par son point relais,
-- par lui-même et par l'administrateur (exigences §9).
drop policy if exists producteurs_lecture on public.producteurs;
create policy producteurs_lecture on public.producteurs
  for select using (
    est_admin()
    or profil_id = auth.uid()
    or point_relais_id = mon_point_relais()
  );

-- Un point relais ajoute un producteur sans smartphone sur son point,
-- avec son consentement. Il ne peut pas le qualifier lui-même.
drop policy if exists producteurs_ajout_relais on public.producteurs;
create policy producteurs_ajout_relais on public.producteurs
  for insert with check (
    mon_role() = 'point_relais'
    and point_relais_id = mon_point_relais()
    and profil_id is null
  );

drop policy if exists producteurs_modif_relais on public.producteurs;
create policy producteurs_modif_relais on public.producteurs
  for update using (point_relais_id = mon_point_relais())
  with check (point_relais_id = mon_point_relais());

revoke all on public.producteurs from anon;
revoke insert, update, delete on public.producteurs from authenticated;
grant select on public.producteurs to authenticated;
grant insert (nom, prenom, telephone, village, commune, point_relais_id, consentement_le)
  on public.producteurs to authenticated;
grant update (nom, prenom, telephone, village, commune) on public.producteurs to authenticated;

-- ------------------------------------------------------------------ lots
-- Le catalogue public passe par la vue v_catalogue (script 40).
drop policy if exists lots_lecture on public.lots;
create policy lots_lecture on public.lots
  for select using (
    est_admin()
    or point_relais_id = mon_point_relais()
    or producteur_id = mon_producteur_id()
  );

-- ------------------------------------------------------------- commandes
-- Le point relais passe par la vue v_enlevements, le livreur voit les
-- missions en attente par la vue v_missions.
drop policy if exists commandes_lecture on public.commandes;
create policy commandes_lecture on public.commandes
  for select using (client_id = auth.uid() or livreur_id = auth.uid() or est_admin());

-- La marge, la commission et les montants versés aux partenaires ne sont
-- pas lisibles directement : le tableau de bord passe par stats_tableau_bord()
-- et le livreur voit sa part dans v_missions. Le site doit donc lister ses
-- colonnes (pas de select('*') sur commandes).
revoke select on public.commandes from anon, authenticated;
grant select (id, reference, client_id, lot_id, quantite, mode_reception, point_retrait_id, zone,
              adresse, tarif_id, creneau, livreur_id, prix_produits, prix_transport, total_livre,
              reservation_expire_le, devis_expire_le, moyen_paiement, paye_le, photos_livraison,
              statut, created_at)
  on public.commandes to authenticated;

-- --------------------------------------------------------- codes_retrait
-- Le code n'est lisible que par le client de la commande.
drop policy if exists codes_lecture on public.codes_retrait;
create policy codes_lecture on public.codes_retrait
  for select using (
    exists (select 1 from public.commandes c
            where c.id = commande_id and c.client_id = auth.uid())
  );

-- ------------------------------------------------------------ bons_achat
drop policy if exists bons_lecture on public.bons_achat;
create policy bons_lecture on public.bons_achat
  for select using (
    est_admin()
    or producteur_id = mon_producteur_id()
    or exists (select 1 from public.lots l
               where l.id = lot_id and l.point_relais_id = mon_point_relais())
  );

-- ---------------------------------------------------------------- suivis
drop policy if exists suivis_lecture on public.suivis;
create policy suivis_lecture on public.suivis
  for select using (peut_voir_commande(commande_id));

-- ------------------------------------------------------------ mouvements
drop policy if exists mouvements_lecture on public.mouvements;
create policy mouvements_lecture on public.mouvements
  for select using (
    est_admin()
    or (beneficiaire_type in ('client', 'livreur', 'point_relais') and beneficiaire_id = auth.uid())
    or (beneficiaire_type = 'producteur' and beneficiaire_id = mon_producteur_id())
    or (beneficiaire_type = 'producteur' and exists (
          select 1 from public.producteurs p
          where p.id = beneficiaire_id and p.point_relais_id = mon_point_relais()))
  );

-- ------------------------------------------------------------- incidents
drop policy if exists incidents_lecture on public.incidents;
create policy incidents_lecture on public.incidents
  for select using (
    est_admin()
    or ouvert_par = auth.uid()
    or partenaire_id = auth.uid()
    or exists (select 1 from public.commandes c
               where c.id = commande_id and c.client_id = auth.uid())
  );

-- ----------------------------------------------------------------- notes
drop policy if exists notes_lecture on public.notes;
create policy notes_lecture on public.notes
  for select using (auth.uid() is not null);

-- Tables métier : lecture filtrée par RLS, aucune écriture directe depuis le site
revoke all on public.lots, public.codes_retrait, public.bons_achat,
  public.suivis, public.mouvements, public.incidents, public.notes from anon;
grant select on public.lots, public.codes_retrait, public.bons_achat,
  public.suivis, public.mouvements, public.incidents, public.notes to authenticated;
revoke insert, update, delete on public.lots, public.commandes, public.codes_retrait,
  public.bons_achat, public.suivis, public.mouvements, public.incidents, public.notes
  from anon, authenticated;
