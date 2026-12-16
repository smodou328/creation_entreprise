-- =====================================================================
-- AgriConnect — 02_fonctions_communes.sql                       (Lot 2)
-- Fonctions d'aide utilisées par les règles RLS et par les fonctions
-- métier des lots 3 à 6, et vue publique des profils.
-- =====================================================================

-- Rôle du compte connecté (null si non connecté ou suspendu).
-- security definer : lit profils sans repasser par RLS (évite la récursion).
create or replace function public.mon_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select role from profils where id = auth.uid() and statut = 'actif'
$$;

create or replace function public.est_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(mon_role() = 'admin', false)
$$;

-- Point relais dont le compte connecté est responsable
create or replace function public.mon_point_relais()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select id from points
  where responsable_id = auth.uid() and type = 'relais'
  order by created_at
  limit 1
$$;

-- Fiche producteur liée au compte connecté
create or replace function public.mon_producteur_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select id from producteurs where profil_id = auth.uid()
$$;

-- Lecture d'un paramètre réglable (table parametres)
create or replace function public.parametre(p_cle text)
returns numeric
language plpgsql stable security definer
set search_path = public
as $$
declare
  v numeric;
begin
  select valeur into v from parametres where cle = p_cle;
  if v is null then
    raise exception 'Paramètre manquant : %', p_cle;
  end if;
  return v;
end;
$$;

-- Vrai si le compte connecté peut voir la commande
-- (client, livreur, point relais d'un lot de la commande, admin)
create or replace function public.peut_voir_commande(p_commande_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select est_admin()
      or exists (select 1 from commandes c
                 where c.id = p_commande_id
                   and (c.client_id = auth.uid() or c.livreur_id = auth.uid()))
      or exists (select 1 from bons_achat b join lots l on l.id = b.lot_id
                 where b.commande_id = p_commande_id
                   and l.point_relais_id = mon_point_relais())
$$;

-- Ajoute une étape dans le suivi d'une commande (traçabilité)
create or replace function public.journaliser(p_commande_id uuid, p_statut text, p_commentaire text)
returns void
language sql security definer
set search_path = public
as $$
  insert into suivis (commande_id, statut, commentaire, auteur_id)
  values (p_commande_id, p_statut, coalesce(p_commentaire, ''),
          (select id from profils where id = auth.uid()));
$$;

-- Enregistre un paiement simulé
create or replace function public.enregistrer_mouvement(
  p_type text, p_commande_id uuid, p_lot_id uuid,
  p_beneficiaire_type text, p_beneficiaire_id uuid, p_montant integer, p_moyen text default 'wave')
returns void
language sql security definer
set search_path = public
as $$
  insert into mouvements (type, commande_id, lot_id, beneficiaire_type, beneficiaire_id, montant, moyen, reference)
  values (p_type, p_commande_id, p_lot_id, p_beneficiaire_type, p_beneficiaire_id, p_montant,
          coalesce(p_moyen, 'wave'),
          'SIM-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)));
$$;

-- Droits : les fonctions de lecture du rôle servent aux règles RLS ;
-- les fonctions d'écriture internes ne sont jamais appelables depuis le site.
revoke execute on function public.journaliser(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.enregistrer_mouvement(text, uuid, uuid, text, uuid, integer, text)
  from public, anon, authenticated;
revoke execute on function public.parametre(text) from public, anon, authenticated;
grant execute on function public.mon_role(), public.est_admin(), public.mon_point_relais(),
  public.mon_producteur_id(), public.peut_voir_commande(uuid) to anon, authenticated;

-- Vue publique des profils : jamais de téléphone ni d'e-mail
create or replace view public.v_profils_publics as
select id, prenom,
       case when nom <> '' then left(nom, 1) || '.' else '' end as initiale_nom,
       role, statut, note_moyenne, nb_notes
from profils;

-- Important : une vue simple sur une seule table accepte les UPDATE.
-- Comme Supabase donne par défaut tous les droits aux rôles anon et
-- authenticated, on retire tout puis on n'accorde que la lecture.
revoke all on public.v_profils_publics from public, anon, authenticated;
grant select on public.v_profils_publics to anon, authenticated;
