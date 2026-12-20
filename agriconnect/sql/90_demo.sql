-- =====================================================================
-- AgriConnect — 90_demo.sql                                     (Lot 6)
-- Remet la base de démonstration à neuf EN UNE SEULE EXÉCUTION.
-- À relancer la veille de chaque répétition et de la soutenance.
--
-- Données créées (toutes fictives, aucun vrai numéro de téléphone) :
--   1 route (Niayes → Dakar), 2 points relais, 1 point de retrait,
--   8 producteurs (au moins 2 par produit), 3 livreurs, 5 clients,
--   20 lots vérifiés, 13 commandes à différents statuts (dont un devis
--   expiré, un producteur à remplacer et des incidents à traiter).
--
-- Comptes de démo (mot de passe commun : AgriDemo2026)
--   admin@demo.agriconnect.sn    administrateur
--   modou@demo.agriconnect.sn    point relais de Mboro (Modou)
--   astou@demo.agriconnect.sn    point relais de Notto (Astou)
--   awa@demo.agriconnect.sn      productrice avec smartphone (Awa)
--   cheikh@demo.agriconnect.sn   livreur (Cheikh)
--   fatou@demo.agriconnect.sn    cliente banabana (Fatou)
--   + pape, aliou (livreurs), mamediarra, babacar, rokhaya, serigne (clients)
--
-- Le producteur Ibrahima (sans smartphone) n'a pas de compte : son point
-- relais déclare pour lui. Son lot d'oignons se déclare EN DIRECT pendant
-- la démo (scénario, étape 2).
--
-- Attention : ce script efface toutes les données métier (lots, commandes,
-- producteurs, points, routes) et les comptes @demo.agriconnect.sn.
-- Les comptes personnels de test sont conservés.
-- =====================================================================

-- ------------------------------------------------------------ 1. Remise à zéro
delete from public.notes;
delete from public.incidents;
delete from public.mouvements;
delete from public.suivis;
delete from public.codes_retrait;
delete from public.bons_achat;
delete from public.commandes;
delete from public.lots;
delete from public.producteurs;
delete from public.tarifs;
delete from auth.users where email like '%@demo.agriconnect.sn';
delete from public.points;
delete from public.routes;
alter sequence public.commande_seq restart with 1;
update public.profils set nb_incidents = 0, note_moyenne = 0, nb_notes = 0;

-- ------------------------------------------------------------ 2. Outils du script
-- Fonctions temporaires : elles disparaissent à la fin de la session.

-- Crée un compte Supabase Auth (le déclencheur crée le profil)
create or replace function pg_temp.compte(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
          extensions.crypt('AgriDemo2026', extensions.gen_salt('bf')), now(),
          '{"provider": "email", "providers": ["email"]}'::jsonb,
          p_meta || '{"contrat_version": "2026-12"}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', p_email, 'email_verified', true),
          'email', now(), now(), now());
  return v_id;
end $$;

-- Exécute la suite « au nom de » un compte (comme si cette personne était connectée)
create or replace function pg_temp.agir_en(p_id uuid)
returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- Critères vérifiés par défaut selon le produit
create or replace function pg_temp.criteres(p_produit text)
returns text[] language sql as $$
  select case
    when p_produit = 'oignon' then array['Bulbes fermes', 'Sans germination', 'Secs, sans pourriture', 'Sacs propres et fermés']
    when p_produit = 'pomme_de_terre' then array['Tubercules fermes', 'Sans germes', 'Sans verdissement', 'Sacs propres et fermés']
    when p_produit in ('tomate', 'concombre', 'carotte', 'chou', 'poivron', 'salade')
      then array['Produits frais et fermes', 'Sans taches ni pourriture', 'Calibre homogène', 'Caisses ou sacs propres']
    else array['Grains secs', 'Sans insectes', 'Sans cailloux ni impuretés', 'Sacs propres et fermés']
  end
$$;

-- Le point relais déclare puis vérifie un lot
create or replace function pg_temp.lot(p_relais uuid, p_producteur uuid, p_produit text, p_unite text,
                                       p_poids numeric, p_qte integer, p_prix integer)
returns uuid language plpgsql as $$
declare
  v_id uuid;
begin
  perform pg_temp.agir_en(p_relais);
  v_id := public.declarer_lot(p_producteur, p_produit, p_unite, p_poids, p_qte);
  perform public.verifier_lot(v_id, true, p_qte,
                              round(p_qte * (case when p_unite = 'kg' then 1 else p_poids end) * 0.995, 1),
                              p_prix, pg_temp.criteres(p_produit),
                              array['/img/produits/' || p_produit || '.jpg']);
  return v_id;
end $$;

-- Fait avancer une commande jusqu'à l'étape voulue, puis la date de « p_jours » jours
-- Étapes : 1 attente, 2 devis, 3 payée, 4 bon confirmé, 5 en transport, 6 livrée, 7 clôturée
create or replace function pg_temp.commande(p_client uuid, p_lot uuid, p_qte integer, p_livreur uuid,
                                            p_etape integer, p_jours numeric, p_moyen text default 'wave')
returns uuid language plpgsql as $$
declare
  v_id     uuid;
  v_bon    uuid;
  v_relais uuid;
  v_code   text;
  v_retrait uuid;
  v_poids  numeric;
  v_decal  interval := make_interval(secs => p_jours * 86400);
begin
  select id into v_retrait from public.points where type = 'retrait' order by created_at limit 1;
  perform pg_temp.agir_en(p_client);
  v_id := public.creer_commande(p_lot, p_qte, 'point_retrait', v_retrait, null, null,
            to_char(now() - v_decal + interval '1 day', 'DD/MM/YYYY') || ', matin (8 h – 12 h)');

  if p_etape >= 2 then
    perform pg_temp.agir_en(p_livreur);
    perform public.accepter_mission(v_id);
  end if;
  if p_etape >= 3 then
    perform pg_temp.agir_en(p_client);
    perform public.payer_commande(v_id, p_moyen, '700000000');
  end if;
  if p_etape >= 4 then
    select b.id, p.responsable_id, b.quantite * l.poids_unitaire_kg into v_bon, v_relais, v_poids
    from public.bons_achat b join public.lots l on l.id = b.lot_id join public.points p on p.id = l.point_relais_id
    where b.commande_id = v_id;
    perform pg_temp.agir_en(v_relais);
    perform public.repondre_bon(v_bon, true);
  end if;
  if p_etape >= 5 then
    perform public.controler_enlevement(v_bon, true, v_poids, array['/img/produits/controle.jpg']);
  end if;
  if p_etape >= 6 then
    select code into v_code from public.codes_retrait where commande_id = v_id;
    perform pg_temp.agir_en(p_livreur);
    perform public.confirmer_livraison(v_id, v_code, array['/img/produits/livraison.jpg']);
  end if;
  if p_etape >= 7 then
    perform pg_temp.agir_en(p_client);
    perform public.noter_commande(v_id, 5, 4 + (random() > 0.5)::int, 5, 'Livraison soignée, merci.');
  end if;

  -- Antidate la commande et son historique (pour le tableau de bord)
  if p_jours > 0 then
    update public.commandes set created_at = created_at - v_decal, paye_le = paye_le - v_decal
    where id = v_id;
    update public.suivis set created_at = created_at - v_decal where commande_id = v_id;
    update public.mouvements set created_at = created_at - v_decal where commande_id = v_id;
    update public.bons_achat set created_at = created_at - v_decal, confirme_le = confirme_le - v_decal
    where commande_id = v_id;
    update public.notes set created_at = created_at - v_decal where commande_id = v_id;
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------------ 3. Données
do $$
declare
  v_route uuid; v_retrait uuid; v_mboro uuid; v_notto uuid;
  v_admin uuid; v_modou uuid; v_astou uuid; v_awa uuid;
  v_cheikh uuid; v_pape uuid; v_aliou uuid;
  v_fatou uuid; v_mame uuid; v_babacar uuid; v_rokhaya uuid; v_serigne uuid;
  p_ibrahima uuid; p_awa uuid; p_moussa uuid; p_seynabou uuid;
  p_ousmane uuid; p_khady uuid; p_mamadou uuid; p_jappoo uuid;
  l uuid[] := '{}';
  c uuid;
  v_bon uuid;
begin
  -- Route et point de retrait
  insert into public.routes (nom, region_depart, ville_arrivee)
  values ('Niayes → Dakar', 'Thiès (Niayes)', 'Dakar') returning id into v_route;

  insert into public.points (type, nom, commune, region, route_id, horaires)
  values ('retrait', 'Point de retrait de Thiaroye', 'Pikine', 'Dakar', v_route, 'Lun–Sam, 7 h – 19 h')
  returning id into v_retrait;

  -- Grille de tarifs de démonstration (valeurs à fixer après l'enquête)
  insert into public.tarifs (route_id, destination, point_retrait_id, zone, poids_min_kg, poids_max_kg, prix) values
    (v_route, 'point_retrait', v_retrait, null, 0, 100, 3000),
    (v_route, 'point_retrait', v_retrait, null, 100, 300, 6000),
    (v_route, 'point_retrait', v_retrait, null, 300, 1000, 12000),
    (v_route, 'point_retrait', v_retrait, null, 1000, 3000, 25000),
    (v_route, 'domicile', null, 'Dakar Plateau', 0, 100, 4500),
    (v_route, 'domicile', null, 'Dakar Plateau', 100, 300, 8000),
    (v_route, 'domicile', null, 'Dakar Plateau', 300, 1000, 15000),
    (v_route, 'domicile', null, 'Pikine', 0, 100, 4000),
    (v_route, 'domicile', null, 'Pikine', 100, 300, 7000),
    (v_route, 'domicile', null, 'Pikine', 300, 1000, 14000),
    (v_route, 'domicile', null, 'Parcelles Assainies', 0, 100, 4500),
    (v_route, 'domicile', null, 'Parcelles Assainies', 100, 300, 8000),
    (v_route, 'domicile', null, 'Parcelles Assainies', 300, 1000, 15000);

  -- Comptes (le déclencheur crée les profils, les points relais et la fiche d'Awa)
  v_admin := pg_temp.compte('admin@demo.agriconnect.sn',
    '{"prenom": "Équipe", "nom": "AgriConnect", "role": "client", "telephone": "700000001"}');
  update public.profils set role = 'admin', type_client = null where id = v_admin;

  v_modou := pg_temp.compte('modou@demo.agriconnect.sn',
    '{"prenom": "Modou", "nom": "Diagne", "role": "point_relais", "telephone": "700000002",
      "point_nom": "Boutique Modou – Mboro", "commune": "Mboro", "region": "Thiès", "horaires": "Tous les jours, 8 h – 20 h"}');
  v_astou := pg_temp.compte('astou@demo.agriconnect.sn',
    '{"prenom": "Astou", "nom": "Mbaye", "role": "point_relais", "telephone": "700000003",
      "point_nom": "Relais Astou – Notto Gouye Diama", "commune": "Notto Gouye Diama", "region": "Thiès", "horaires": "Lun–Sam, 9 h – 19 h"}');
  select id into v_mboro from public.points where responsable_id = v_modou;
  select id into v_notto from public.points where responsable_id = v_astou;

  v_awa := pg_temp.compte('awa@demo.agriconnect.sn',
    jsonb_build_object('prenom', 'Awa', 'nom', 'Ndiaye', 'role', 'producteur', 'telephone', '700000004',
                       'village', 'Darou Alpha', 'commune', 'Mboro', 'point_relais_id', v_mboro));

  v_cheikh := pg_temp.compte('cheikh@demo.agriconnect.sn',
    '{"prenom": "Cheikh", "nom": "Gueye", "role": "livreur", "telephone": "700000005", "capacite_kg": "2000"}');
  v_pape := pg_temp.compte('pape@demo.agriconnect.sn',
    '{"prenom": "Pape", "nom": "Diouf", "role": "livreur", "telephone": "700000006", "capacite_kg": "1500"}');
  v_aliou := pg_temp.compte('aliou@demo.agriconnect.sn',
    '{"prenom": "Aliou", "nom": "Kane", "role": "livreur", "telephone": "700000007", "capacite_kg": "3000"}');

  v_fatou := pg_temp.compte('fatou@demo.agriconnect.sn',
    '{"prenom": "Fatou", "nom": "Sall", "role": "client", "type_client": "banabana", "telephone": "700000008"}');
  v_mame := pg_temp.compte('mamediarra@demo.agriconnect.sn',
    '{"prenom": "Mame Diarra", "nom": "Thiam", "role": "client", "type_client": "grossiste", "telephone": "700000009"}');
  v_babacar := pg_temp.compte('babacar@demo.agriconnect.sn',
    '{"prenom": "Babacar", "nom": "Ndour", "role": "client", "type_client": "banabana", "telephone": "700000010"}');
  v_rokhaya := pg_temp.compte('rokhaya@demo.agriconnect.sn',
    '{"prenom": "Rokhaya", "nom": "Diallo", "role": "client", "type_client": "grossiste", "telephone": "700000011"}');
  v_serigne := pg_temp.compte('serigne@demo.agriconnect.sn',
    '{"prenom": "Serigne", "nom": "Cissé", "role": "client", "type_client": "banabana", "telephone": "700000012"}');

  -- Producteurs qualifiés (au moins 2 par produit)
  select id into p_awa from public.producteurs where profil_id = v_awa;
  update public.producteurs set qualifie = true where id = p_awa;

  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Diop', 'Ibrahima', '221700000101', 'Fass Boye', 'Mboro', v_mboro, true) returning id into p_ibrahima;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Ba', 'Ousmane', '221700000102', 'Mboro', 'Mboro', v_mboro, true) returning id into p_ousmane;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Sow', 'Mamadou', '221700000103', 'Diogo', 'Mboro', v_mboro, true) returning id into p_mamadou;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Fall', 'Moussa', '221700000104', 'Notto', 'Notto Gouye Diama', v_notto, true) returning id into p_moussa;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Sarr', 'Seynabou', '221700000105', 'Gouye Diama', 'Notto Gouye Diama', v_notto, true) returning id into p_seynabou;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Faye', 'Khady', '221700000106', 'Ndiassane', 'Notto Gouye Diama', v_notto, true) returning id into p_khady;
  insert into public.producteurs (nom, prenom, telephone, village, commune, point_relais_id, qualifie)
  values ('Coopérative Jappoo', '', '221700000107', 'Notto', 'Notto Gouye Diama', v_notto, true) returning id into p_jappoo;

  -- 20 lots vérifiés (sacs de 50 kg ; niébé vendu au kg). Prix producteur de démonstration.
  l := l || pg_temp.lot(v_modou, p_ibrahima, 'pomme_de_terre', 'sac', 50, 15, 22500);  -- 1
  l := l || pg_temp.lot(v_modou, p_awa,      'oignon',         'sac', 50, 20, 20000);  -- 2
  l := l || pg_temp.lot(v_modou, p_awa,      'niebe',          'kg',   1, 400, 650);   -- 3
  l := l || pg_temp.lot(v_modou, p_ousmane,  'riz_local',      'sac', 50, 30, 21000);  -- 4
  l := l || pg_temp.lot(v_modou, p_ousmane,  'mais',           'sac', 50, 25, 15000);  -- 5
  l := l || pg_temp.lot(v_modou, p_mamadou,  'riz_local',      'sac', 50, 12, 20500);  -- 6
  l := l || pg_temp.lot(v_modou, p_mamadou,  'arachide',       'sac', 50, 18, 25000);  -- 7
  l := l || pg_temp.lot(v_modou, p_mamadou,  'oignon',         'sac', 50, 8,  19500);  -- 8
  l := l || pg_temp.lot(v_astou, p_moussa,   'pomme_de_terre', 'sac', 50, 20, 22000);  -- 9
  l := l || pg_temp.lot(v_astou, p_moussa,   'mais',           'sac', 50, 15, 15500);  -- 10
  l := l || pg_temp.lot(v_astou, p_seynabou, 'mil',            'sac', 50, 25, 17500);  -- 11
  l := l || pg_temp.lot(v_astou, p_seynabou, 'arachide',       'sac', 50, 30, 24500);  -- 12
  l := l || pg_temp.lot(v_astou, p_khady,    'mil',            'sac', 50, 10, 18000);  -- 13
  l := l || pg_temp.lot(v_astou, p_khady,    'niebe',          'kg',   1, 300, 640);   -- 14
  l := l || pg_temp.lot(v_astou, p_jappoo,   'oignon',         'sac', 50, 40, 19000);  -- 15
  l := l || pg_temp.lot(v_astou, p_jappoo,   'arachide',       'sac', 50, 22, 24000);  -- 16
  l := l || pg_temp.lot(v_astou, p_moussa,   'oignon',         'sac', 50, 12, 20500);  -- 17
  l := l || pg_temp.lot(v_astou, p_seynabou, 'niebe',          'kg',   1, 200, 660);   -- 18
  l := l || pg_temp.lot(v_astou, p_jappoo,   'mais',           'sac', 50, 30, 15000);  -- 19
  l := l || pg_temp.lot(v_modou, p_awa,      'pomme_de_terre', 'sac', 50, 10, 23000);  -- 20

  -- Produits frais des Niayes (vendus au kg)
  l := l || pg_temp.lot(v_modou, p_ibrahima, 'tomate',    'kg', 1, 250, 450); -- 21
  l := l || pg_temp.lot(v_modou, p_ousmane,  'concombre', 'kg', 1, 180, 400); -- 22
  l := l || pg_temp.lot(v_modou, p_mamadou,  'carotte',   'kg', 1, 300, 350); -- 23
  l := l || pg_temp.lot(v_astou, p_moussa,   'chou',      'kg', 1, 220, 300); -- 24
  l := l || pg_temp.lot(v_astou, p_seynabou, 'poivron',   'kg', 1, 150, 750); -- 25
  l := l || pg_temp.lot(v_astou, p_khady,    'salade',    'kg', 1, 120, 500); -- 26

  -- Commandes à différents statuts (client, lot, quantité, livreur, étape, jours passés)
  perform pg_temp.commande(v_mame,    l[15], 4, v_pape,   7, 9);   -- clôturée
  perform pg_temp.commande(v_babacar, l[4],  3, v_cheikh, 7, 7, 'orange_money');
  perform pg_temp.commande(v_fatou,   l[17], 3, v_aliou,  7, 6);   -- historique de Fatou
  perform pg_temp.commande(v_fatou,   l[21], 20, v_cheikh, 6, 1);  -- livrée, prête à noter par Fatou (démo avis)
  perform pg_temp.commande(v_rokhaya, l[11], 2, v_aliou,  7, 5);
  perform pg_temp.commande(v_serigne, l[3], 100, v_cheikh, 6, 3);  -- livrée, pas encore notée
  perform pg_temp.commande(v_mame,    l[12], 5, v_pape,   5, 1);   -- en transport

  -- Remboursement : perte prouvée, faute d'AgriConnect
  c := pg_temp.commande(v_babacar, l[7], 1, v_cheikh, 6, 4);
  perform pg_temp.agir_en(v_babacar);
  perform public.contester_commande(c, 'perte', 'Il manquait le sac commandé à la livraison.', '{}');
  perform pg_temp.agir_en(v_admin);
  perform public.traiter_incident((select id from public.incidents where commande_id = c),
    'agriconnect', 'Perte confirmée par les photos de livraison : client remboursé.', true);
  update public.incidents set created_at = created_at - interval '4 days', traite_le = traite_le - interval '3 days'
  where commande_id = c;

  -- Client absent : déposée au point de retrait, incident à traiter
  c := pg_temp.commande(v_serigne, l[9], 2, v_pape, 5, 2);
  perform pg_temp.agir_en(v_pape);
  perform public.declarer_client_absent(c, array['/img/produits/livraison.jpg']);

  -- Contestation « non conforme » à traiter (scénario, étape 10)
  c := pg_temp.commande(v_mame, l[6], 2, v_aliou, 6, 2);
  perform pg_temp.agir_en(v_mame);
  perform public.contester_commande(c, 'non_conforme',
    'Deux sacs de riz sont arrivés humides. Photos à l''appui.', array['/img/produits/riz_local.jpg']);

  -- Payée, bon d'achat en attente de confirmation par le producteur
  perform pg_temp.commande(v_babacar, l[5], 2, v_cheikh, 3, 0);

  -- Producteur défaillant : Awa refuse le bon → l'admin doit le remplacer (étape 10)
  c := pg_temp.commande(v_rokhaya, l[2], 3, v_aliou, 3, 0, 'orange_money');
  select id into v_bon from public.bons_achat where commande_id = c;
  perform pg_temp.agir_en(v_awa);
  perform public.repondre_bon(v_bon, false, 'Récolte déjà vendue au marché de Mboro');

  -- Devis expiré (étape 9) : il ne peut plus être payé
  c := pg_temp.commande(v_fatou, l[13], 2, v_cheikh, 2, 0);
  update public.commandes set devis_expire_le = now() - interval '30 minutes' where id = c;

  -- Commande en attente de livreur (mission visible par les livreurs)
  perform pg_temp.commande(v_rokhaya, l[20], 2, null, 1, 0);

  perform set_config('request.jwt.claims', '', true);
end $$;

select 'Base de démo prête : ' || (select count(*) from public.lots where statut = 'disponible') || ' lots disponibles, '
       || (select count(*) from public.commandes) || ' commandes.' as resultat;
