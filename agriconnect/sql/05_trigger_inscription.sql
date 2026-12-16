-- =====================================================================
-- AgriConnect — 05_trigger_inscription.sql                      (Lot 2)
-- À chaque inscription (Supabase Auth), crée la ligne profils et, selon
-- le rôle, la fiche producteur ou le point relais.
-- Le rôle « admin » n'est JAMAIS accepté à l'inscription : le compte
-- administrateur est désigné à la main (voir README).
-- =====================================================================

create or replace function public.creer_profil()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  m        jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role   text  := coalesce(m ->> 'role', 'client');
  v_tel    text  := nullif(regexp_replace(coalesce(m ->> 'telephone', ''), '[^0-9]', '', 'g'), '');
  v_route  uuid;
  v_point  uuid;
begin
  if v_role not in ('client', 'producteur', 'point_relais', 'livreur') then
    v_role := 'client';
  end if;

  -- Téléphone au format 221XXXXXXXXX (sinon il est laissé vide)
  if v_tel is not null and length(v_tel) = 9 then
    v_tel := '221' || v_tel;
  end if;
  if v_tel is not null and v_tel !~ '^221[0-9]{9}$' then
    v_tel := null;
  end if;

  select id into v_route from routes where active order by created_at limit 1;
  if m ? 'route_id' and (m ->> 'route_id') ~ '^[0-9a-f-]{36}$' then
    select id into v_route from routes where id = (m ->> 'route_id')::uuid;
  end if;

  insert into profils (id, nom, prenom, telephone, role, type_client, route_id, capacite_kg,
                       contrat_version, contrat_accepte_le)
  values (
    new.id,
    left(coalesce(m ->> 'nom', ''), 80),
    left(coalesce(m ->> 'prenom', ''), 80),
    v_tel,
    v_role,
    case when v_role = 'client' then
      case when m ->> 'type_client' = 'grossiste' then 'grossiste' else 'banabana' end
    end,
    case when v_role = 'livreur' then v_route end,
    case when v_role = 'livreur' and (m ->> 'capacite_kg') ~ '^[0-9]{1,6}$'
         then nullif((m ->> 'capacite_kg')::int, 0) end,
    m ->> 'contrat_version',
    case when m ? 'contrat_version' then now() end
  );

  if v_role = 'producteur' then
    if (m ->> 'point_relais_id') ~ '^[0-9a-f-]{36}$' then
      select id into v_point from points
      where id = (m ->> 'point_relais_id')::uuid and type = 'relais';
    end if;
    if v_point is null then
      select id into v_point from points where type = 'relais' order by created_at limit 1;
    end if;
    if v_point is not null then
      insert into producteurs (profil_id, nom, prenom, telephone, village, commune,
                               point_relais_id, consentement_le, qualifie)
      values (new.id, left(coalesce(m ->> 'nom', ''), 80), left(coalesce(m ->> 'prenom', ''), 80),
              v_tel, left(coalesce(m ->> 'village', ''), 80), left(coalesce(m ->> 'commune', ''), 80),
              v_point, now(), false);
    end if;

  elsif v_role = 'point_relais' then
    insert into points (type, nom, commune, region, route_id, responsable_id, horaires)
    values ('relais',
            left(coalesce(nullif(m ->> 'point_nom', ''), 'Point relais de ' || coalesce(m ->> 'prenom', '')), 80),
            left(coalesce(m ->> 'commune', ''), 80),
            left(coalesce(m ->> 'region', ''), 80),
            v_route, new.id,
            left(coalesce(m ->> 'horaires', ''), 120));
  end if;

  return new;
end;
$$;

revoke execute on function public.creer_profil() from public, anon, authenticated;

drop trigger if exists apres_inscription on auth.users;
create trigger apres_inscription
  after insert on auth.users
  for each row execute function public.creer_profil();
