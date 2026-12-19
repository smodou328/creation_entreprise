-- =====================================================================
-- AgriConnect — 07_droits_tables.sql
-- Correctif des droits SQL (GRANT) sur les tables publiques.
-- À exécuter dans le SQL Editor de Supabase si les tables ont été créées
-- sans les privilèges SELECT par défaut pour anon / authenticated
-- (erreur 403 : "permission denied for table profils").
-- =====================================================================

-- profils : lecture de son propre profil (ou admin via RLS), modification limitée
revoke all on public.profils from anon;
revoke insert, update, delete on public.profils from authenticated;
grant select on public.profils to authenticated;
grant update (nom, prenom, telephone, type_client, capacite_kg, route_id) on public.profils to authenticated;

-- routes, points, tarifs : lecture publique (inscription, catalogue), écriture admin (via RLS)
grant select on public.routes, public.points, public.tarifs to anon, authenticated;
grant insert, update, delete on public.routes, public.points, public.tarifs to authenticated;

-- parametres : lecture par les comptes connectés, écriture admin (via RLS)
revoke all on public.parametres from anon;
grant select, insert, update, delete on public.parametres to authenticated;

-- producteurs : lecture filtrée par RLS, ajout/modif partielle par point relais
revoke all on public.producteurs from anon;
revoke insert, update, delete on public.producteurs from authenticated;
grant select on public.producteurs to authenticated;
grant insert (nom, prenom, telephone, village, commune, point_relais_id, consentement_le)
  on public.producteurs to authenticated;
grant update (nom, prenom, telephone, village, commune) on public.producteurs to authenticated;

-- tables métier : lecture filtrée par RLS, aucune écriture directe (fonctions SQL uniquement)
revoke all on public.lots, public.codes_retrait, public.bons_achat,
  public.suivis, public.mouvements, public.incidents, public.notes from anon;
grant select on public.lots, public.codes_retrait, public.bons_achat,
  public.suivis, public.mouvements, public.incidents, public.notes to authenticated;
revoke insert, update, delete on public.lots, public.commandes, public.codes_retrait,
  public.bons_achat, public.suivis, public.mouvements, public.incidents, public.notes
  from anon, authenticated;
