-- =====================================================================
-- AgriConnect — 06_parametres.sql                    (écrit par le Lot 6,
--                                                     exécuté par le Lot 2)
-- Valeurs de démonstration, modifiables depuis /admin/parametres.
-- Les vrais montants seront fixés après l'enquête de terrain.
-- =====================================================================

insert into public.parametres (cle, valeur, description) values
  ('taux_marge',                0.10,   'Marge sur le produit (0,10 = 10 %)'),
  ('taux_commission_transport', 0.10,   'Commission sur le transport (0,10 = 10 %)'),
  ('validite_lot_jours',        7,      'Durée de validité d''un lot vérifié, en jours'),
  ('duree_devis_heures',        2,      'Durée de validité d''un devis, en heures'),
  ('recherche_livreur_heures',  12,     'Durée de recherche d''un livreur, en heures'),
  ('remuneration_point_relais', 500,    'Rémunération du point relais par lot vérifié, en FCFA'),
  ('seuil_incidents',           3,      'Nombre d''incidents qui déclenche une alerte'),
  ('fonds_reserve_initial',     100000, 'Fonds de réserve de départ, en FCFA')
on conflict (cle) do update set valeur = excluded.valeur, description = excluded.description;
