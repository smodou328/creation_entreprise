# AgriConnect — prototype

**Du champ à votre table, en toute confiance.**
Application web de démonstration (projet d'école) : un point relais vérifie les produits des producteurs, le client paie avant tout achat, AgriConnect achète alors au producteur sous contrat, et un livreur partenaire assure le transport avec un suivi.

Site statique HTML/CSS/JavaScript (sans framework) publié sur Vercel ; Supabase fournit la base PostgreSQL, les comptes et les photos. Coût : 0 FCFA (offres gratuites). Paiements **simulés** : aucune API Wave ou Orange Money n'est appelée.

---

## 1. Créer la base Supabase (lot 2, environ 10 minutes)

1. Créer un projet sur [supabase.com](https://supabase.com) (offre gratuite). Inviter les membres avec le rôle **Developer**.
2. **Authentication > Sign In / Providers > Email** : désactiver **Confirm email** (sinon l'inscription bloque pendant la démo).
3. **SQL Editor** : exécuter les scripts du dossier `sql/` **dans cet ordre**, un par un (copier-coller puis *Run*) :

   | Ordre | Script | Contenu |
   |---|---|---|
   | 1 | `01_schema.sql` | 14 tables, contraintes |
   | 2 | `02_fonctions_communes.sql` | fonctions d'aide, vue des profils publics |
   | 3 | `03_rls.sql` | sécurité RLS sur toutes les tables |
   | 4 | `04_storage.sql` | dossiers de photos et leurs règles |
   | 5 | `05_trigger_inscription.sql` | création du profil à l'inscription |
   | 6 | `06_parametres.sql` | taux et durées de démonstration |
   | 7 | `30_relais.sql` | lot 3 : déclaration, vérification, enlèvement |
   | 8 | `40_catalogue_commande.sql` | lot 4 : catalogue, commande, notes |
   | 9 | `50_livraison.sql` | lot 5 : devis, paiement simulé, livraison |
   | 10 | `60_admin.sql` | lot 6 : remplacement, incidents, tableau de bord |
   | 11 | `90_demo.sql` | données de démonstration (à relancer avant chaque répétition) |

   `01_schema.sql` ne s'exécute qu'une fois. Les scripts 02 à 90 peuvent être relancés sans risque.

4. **Project Settings > API Keys** : copier l'adresse du projet (*Project URL*) et la **clé publique** (*Publishable key*, ou l'ancienne clé *anon*), puis les coller dans `js/commun/config.js`.
   ⚠️ Ne jamais mettre la clé secrète (*secret* / *service_role*) dans le code : le dépôt est public.

5. **Authentication > URL Configuration** : mettre l'adresse Vercel du site dans *Site URL* (pour le lien « mot de passe oublié »).

## 2. Lancer en local

Ouvrir le dossier du projet dans VS Code, puis **Go Live** (extension Live Server). Ouvrir la **racine** du dépôt, sinon les chemins `/css/...` et `/js/...` ne sont pas trouvés.

## 3. Publier sur Vercel

Dépôt GitHub **public** → Vercel > *Add New Project* → importer le dépôt, préréglage **Other**, sans commande de build. Chaque push sur `main` met le site à jour. `vercel.json` active les adresses propres (`/catalogue` sert `catalogue.html`).

Pour la démo sur téléphone : générer un QR code vers l'adresse Vercel.

## 4. Comptes de démonstration

Créés par `sql/90_demo.sql`, mot de passe commun **`AgriDemo2026`** (boutons de remplissage sur la page Connexion ; les masquer avec `AFFICHER_COMPTES_DEMO = false` dans `js/comptes/connexion.js`).

| Compte | Rôle |
|---|---|
| fatou@demo.agriconnect.sn | Cliente banabana |
| modou@demo.agriconnect.sn | Point relais de Mboro |
| astou@demo.agriconnect.sn | Point relais de Notto |
| awa@demo.agriconnect.sn | Productrice (avec smartphone) |
| cheikh@demo.agriconnect.sn | Livreur |
| admin@demo.agriconnect.sn | Administrateur |

Autres comptes : pape, aliou (livreurs) ; mamediarra, babacar, rokhaya, serigne (clients).
Le scénario de la soutenance est dans `docs/scenario-demo.md`.

**Créer un administrateur réel** : depuis l’interface admin (**Partenaires > Administrateurs**), ou en SQL :
`update profils set role = 'admin', type_client = null where id = (select id from auth.users where email = 'votre@email');`

## 5. Arborescence

```
*.html, relais/, admin/   20 pages (une par écran)
css/charte.css            couleurs et polices (seul endroit où elles sont écrites)
css/commun.css            mise en page et composants partagés
css/<lot>.css             styles de chaque lot
js/commun/                connexion Supabase, rôle, mise en page, formats, statuts, messages
js/comptes/               inscription, connexion, profil          (lot 2)
js/relais/                photos, point relais, producteurs        (lot 3)
js/catalogue/             accueil, catalogue, fiche lot, commande  (lot 4)
js/livraison/             commandes, paiement, livreur             (lot 5)
js/admin/                 tableau de bord, partenaires, etc.       (lot 6)
sql/                      scripts numérotés de la base
img/                      logo, icônes, illustrations de démonstration
docs/                     architecture, scénario de démo
```

## 6. Règles de sécurité appliquées

- RLS activé sur les 14 tables ; les tables métier n'ont **aucune** règle d'écriture : tout passe par des fonctions SQL (`supabase.rpc`).
- Prix, marges, statuts, codes de retrait et paiements sont calculés **dans la base**, jamais dans le navigateur.
- Le rôle « admin » est refusé à l'inscription ; un utilisateur ne peut modifier que son nom, son prénom, son téléphone (et son type d'acheteur ou sa capacité).
- Marge, commission et montants des partenaires ne sont pas lisibles par les clients.
- Le téléphone d'un producteur n'est visible que par son point relais et par l'administrateur.
- Photos réduites à 1 200 px et moins de 300 Ko dans le navigateur avant l'envoi.

## 7. Points d'attention

- Un projet Supabase gratuit se met **en pause après une semaine sans activité** : l'ouvrir chaque semaine et le vérifier la veille de la soutenance.
- Le conseiller de sécurité de Supabase signale les vues (`v_catalogue`, `v_missions`…) comme « security definer » : c'est voulu, elles filtrent elles-mêmes les lignes et n'exposent aucun téléphone ni montant interne.
- **Temps réel & PWA** : le script `sql/12_temps_reel_pwa_accueil.sql` active les compteurs publics de l’accueil (`stats_accueil()`) et Supabase Realtime sur `commandes`, `bons_achat`, `suivis` et `lots`. `sw.js` + `manifest.webmanifest` permettent d’installer AgriConnect sur mobile.
- **Expirations automatiques côté serveur** : le script `sql/11_comptes_administration.sql` active `pg_cron` (si disponible) pour lancer `liberer_expires()` toutes les 15 minutes en plus de l’exécution à l’ouverture du catalogue.
- **Feuille de route post-soutenance (lancement commercial réel)** :
  1. Intégration des vraies API **Wave Business** et **Orange Money** (après obtention du NINEA, RCCM et agrément marchand).
  2. Notifications **SMS / WhatsApp** automatisées (producteurs sans smartphone et envoi du code de retrait).
  3. **Relecture juridique officielle** des contrats (`v2026-12-v2`, COCC/OHADA) par un avocat sénégalais et déclaration formelle à la **CDP** (loi n° 2008-12).
  4. **Interface en wolof** (texte et guidage vocal) et **suivi GPS** en temps réel des livreurs.
