// =====================================================================
// AgriConnect — config.js                                       (Lot 2)
// Adresse du projet Supabase et clé PUBLIQUE uniquement.
// À remplir avec les valeurs de : Supabase > Project Settings > API Keys
//   - Project URL           → SUPABASE_URL
//   - Publishable key       → SUPABASE_CLE_PUBLIQUE (commence par sb_publishable_)
//     (ou l'ancienne clé « anon public », qui fonctionne aussi)
// La clé secrète (sb_secret_ / service_role) ne doit JAMAIS figurer ici :
// le dépôt est public.
// =====================================================================

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const SUPABASE_URL = 'https://culhvvfiohhrfpzddjle.supabase.co';
export const SUPABASE_CLE_PUBLIQUE = 'sb_publishable_N04TiX6jUyYmcDXGS0aZVg_0PpRJVss';

export const CONFIG_OK = !SUPABASE_URL.includes('VOTRE-PROJET') && !SUPABASE_CLE_PUBLIQUE.startsWith('VOTRE');

export const supabase = createClient(
  CONFIG_OK ? SUPABASE_URL : 'https://exemple.supabase.co',
  CONFIG_OK ? SUPABASE_CLE_PUBLIQUE : 'cle-manquante'
);
