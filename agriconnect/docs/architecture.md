# AgriConnect — Architecture technique et répartition en 6 lots

Ce document complète le cahier des charges recadré du 12/12/2026 (désigné ci-dessous par « CDC »). Il fixe qui possède chaque fichier, chaque table, chaque fonction SQL et chaque changement de statut, pour que les 6 membres avancent en parallèle sans se bloquer ni se marcher dessus.

Les écarts avec le CDC sont signalés par **[Ajustement]** et récapitulés en section 12. Ils sont à valider au prochain point d'équipe.

À placer dans le dépôt sous `docs/architecture.md` : GitHub affiche les schémas Mermaid directement.

---

## Sommaire

1. Principes d'architecture
2. Vue d'ensemble
3. Arborescence du dépôt et propriétaires
4. Les 6 lots en un coup d'œil
5. Fiches lot par lot
6. Fonctions SQL : inventaire et propriétaires
7. Qui fait changer chaque statut
8. Tables : qui écrit, qui lit, règles RLS
9. Le parcours de démo, lot par lot
10. Contrats d'interface et calendrier de livraison entre lots
11. Conventions de code et pièges de sécurité
12. Ajustements proposés au CDC
13. Checklist de la semaine 1 par membre

---

## 1. Principes d'architecture

1. **Aucun serveur à nous.** Vercel sert des fichiers statiques (HTML, CSS, JS) ; le navigateur parle directement à Supabase avec la bibliothèque supabase-js.
2. **Le navigateur affiche, la base décide.** Tout calcul de prix, tout changement de statut et tout paiement simulé passe par une fonction SQL appelée avec `supabase.rpc()`. Le JavaScript n'écrit jamais `update ... set statut = ...`.
3. **RLS partout.** La clé publique est visible dans le code : la seule vraie protection, ce sont les règles RLS et les fonctions SQL.
4. **Découpage vertical.** Chaque lot possède ses pages, son dossier JS, sa feuille CSS et son fichier SQL. Un membre travaille dans ses dossiers à lui, ce qui évite presque tous les conflits Git.
5. **Contrats figés en semaine 1.** Noms des tables et colonnes (CDC §7), statuts (`js/commun/statuts.js`), fonctions partagées (section 10). Toute modification passe par le point d'équipe.

---

## 2. Vue d'ensemble

```mermaid
flowchart TB
  subgraph U["Téléphone ou PC (Chrome, Edge)"]
    NAV["Navigateur"]
  end
  subgraph V["Vercel — site statique (offre Hobby)"]
    HTML["20 pages HTML"]
    CSS["css/ : charte + 1 feuille par lot"]
    JS["js/ : commun + 1 dossier par lot"]
  end
  subgraph S["Supabase (offre gratuite)"]
    AUTH["Auth : comptes et sessions"]
    API["API REST et rpc()"]
    ST["Storage : photos"]
    subgraph DB["PostgreSQL"]
      RLS["Règles RLS"]
      FN["Fonctions SQL métier"]
      TABLES["14 tables + 3 vues"]
    end
  end
  U -->|"adresse Vercel ou QR code"| V
  JS -->|"connexion"| AUTH
  JS -->|"select / rpc"| API
  JS -->|"envoi des photos compressées"| ST
  API --> RLS --> TABLES
  API --> FN --> TABLES
```

| Couche | Contenu | Lot propriétaire |
|---|---|---|
| Maquettes et charte | Figma, logo, couleurs, composants | 1 |
| Pages | 20 fichiers `.html` | 2 crée les pages vides, chaque lot remplit les siennes |
| Styles | `charte.css`, `commun.css`, 1 feuille par lot | 1 (charte, composants) [Ajustement], puis chaque lot |
| JavaScript commun | connexion, rôle, mise en page, formats, messages | 2 |
| JavaScript métier | 1 dossier par lot | 3, 4, 5, 6 |
| Schéma, RLS, fonctions communes | 14 tables, règles, fonctions d'aide | 2 |
| Fonctions métier | 1 fichier SQL par lot | 3, 4, 5, 6 |
| Photos | buckets et règles d'accès, compression | 3 |
| Données de démo et paramètres | `06_parametres.sql`, `90_demo.sql` | 6 |

### Les quatre façons de parler à Supabase

| Besoin | Appel | Exemple |
|---|---|---|
| Lire une liste | `supabase.from('table').select()`, filtré par RLS | mes commandes, mes lots |
| Lire le catalogue public | `supabase.from('v_catalogue').select()` | accueil, catalogue, fiche lot |
| Faire une action métier | `supabase.rpc('nom_fonction', { ... })` | payer, vérifier un lot, livrer |
| Envoyer une photo | `envoyerPhoto(fichier, dossier)` de `js/relais/photos.js` | vérification, enlèvement, livraison |

L'écriture directe dans une table (sans fonction) n'est permise que pour : son propre profil (nom, prénom, téléphone), l'ajout d'un producteur par son point relais, et les tables de réglage (routes, points, tarifs, paramètres) par l'administrateur.

---

## 3. Arborescence du dépôt et propriétaires

```
agriconnect/
├── index.html                  L4  Accueil (/)
├── catalogue.html              L4  /catalogue
├── lot.html                    L4  /lot?id=...
├── commander.html              L4  /commander?lot=...
├── commandes.html              L5  /commandes
├── paiement.html               L5  /paiement?commande=...
├── livreur.html                L5  /livreur
├── producteur.html             L3  /producteur
├── relais.html                 L3  /relais
├── relais/
│   ├── verifier.html           L3  /relais/verifier?id=...
│   └── producteurs.html        L3  /relais/producteurs
├── admin.html                  L6  /admin
├── admin/
│   ├── partenaires.html        L6
│   ├── commandes.html          L6
│   ├── incidents.html          L6
│   └── parametres.html         L6
├── inscription.html            L2
├── connexion.html              L2
├── profil.html                 L2
├── 404.html                    L2
│
├── css/
│   ├── charte.css              L1  variables :root (CDC §5)            [Ajustement]
│   ├── commun.css              L1  boutons, champs, cartes, badges,    [Ajustement]
│   │                               en-tête, navigation du bas
│   ├── relais.css              L3
│   ├── catalogue.css           L4
│   ├── livraison.css           L5
│   └── admin.css               L6
│
├── js/
│   ├── commun/                 L2
│   │   ├── config.js               adresse du projet, clé publique, client supabase
│   │   ├── auth.js                 exigerRole(), getProfil(), deconnecter()
│   │   ├── layout.js               en-tête, navigation selon le rôle, pied de page
│   │   ├── format.js               formatFCFA(), formatDate(), formatQuantite()
│   │   ├── statuts.js              libellés et couleurs de tous les statuts
│   │   └── ui.js                   messages, chargement, état vide, confirmation
│   ├── comptes/                L2  inscription.js, connexion.js, profil.js
│   ├── relais/                 L3  photos.js, relais.js, verifier.js,
│   │                               producteurs.js, producteur.js
│   ├── catalogue/              L4  carte-lot.js, accueil.js, catalogue.js,
│   │                               fiche-lot.js, commander.js, notation.js
│   ├── livraison/              L5  livreur.js, commandes.js, paiement.js,
│   │                               compte-a-rebours.js
│   └── admin/                  L6  tableau-de-bord.js, partenaires.js,
│                                   commandes.js, incidents.js, parametres.js
│
├── img/                        L1  logo.svg, logo-carre-vert.png,
│                                   logo-carre-blanc.png, favicon.png, icones/
│
├── sql/
│   ├── 01_schema.sql           L2  14 tables, clés étrangères, CHECK
│   ├── 02_fonctions_communes.sql L2  fonctions d'aide + vue v_profils_publics
│   ├── 03_rls.sql              L2  RLS activé partout, règles par rôle
│   ├── 04_storage.sql          L3  buckets photos et leurs règles          [Ajustement]
│   ├── 05_trigger_inscription.sql L2  création de la ligne profils
│   ├── 06_parametres.sql       L6  valeurs de démonstration                [Ajustement]
│   ├── 07_ ... 19_             L2  évolutions du schéma (ex. 07_ajout_creneau.sql)
│   ├── 30_relais.sql           L3
│   ├── 40_catalogue_commande.sql L4
│   ├── 50_livraison.sql        L5
│   ├── 60_admin.sql            L6
│   └── 90_demo.sql             L6  remise à zéro + données de démo
│
├── docs/
│   ├── architecture.md         L1  ce document
│   └── scenario-demo.md        L1
├── vercel.json                 L2  { "cleanUrls": true }
└── README.md                   L2
```

**Règles d'exécution des scripts SQL**

- Scripts `01` à `19` (schéma, RLS, stockage, déclencheur, paramètres) : exécutés **uniquement par le lot 2**, même quand un autre lot les a écrits, dans l'ordre des numéros.
- Scripts `30` à `60` (fonctions métier) : écrits avec `create or replace`, donc réexécutables sans risque. **Chaque auteur exécute son propre fichier** pour tester, puis le pousse sur sa branche.
- Script `90_demo.sql` : exécuté par le lot 6, la veille des répétitions et de la soutenance.
- Ordre complet sur une base neuve : `01 → 06`, puis `07–19`, puis `30, 40, 50, 60`, puis `90`.

---

## 4. Les 6 lots en un coup d'œil

```mermaid
flowchart LR
  L1["Lot 1 — Design et démo"] -->|"charte, logo, maquettes"| L2["Lot 2 — Socle"]
  L2 -->|"schéma, js/commun, comptes"| L3["Lot 3 — Relais et lots"]
  L2 --> L4["Lot 4 — Catalogue et commande"]
  L2 --> L5["Lot 5 — Devis, paiement, livraison"]
  L2 --> L6["Lot 6 — Admin et mise en ligne"]
  L3 -->|"lots disponibles"| L4
  L4 -->|"commande réservée"| L5
  L5 -->|"bon d'achat émis"| L3
  L3 -->|"enlèvement contrôlé"| L5
  L5 -->|"incidents, notes"| L6
  L6 -->|"tarifs, paramètres, données de démo"| L4
  L6 -->|"tarifs, remplacement producteur"| L5
```

| Lot | Responsable | Profil conseillé | Pages | Modules JS | Fonctions SQL | Binôme de secours |
|---|---|---|---|---|---|---|
| 1 — Coordination, design et démo | Membre 1 (à compléter) | Organisé, à l'aise sur Figma et en CSS, bon à l'oral | 0 (20 maquettes) | 0 | 0 | Lot 5 |
| 2 — Socle, Supabase et comptes | Membre 2 (à compléter) | Le plus solide en SQL et en sécurité | 4 + les 20 pages vides | 9 | 6 + 1 vue | Lot 6 |
| 3 — Points relais et lots | Membre 3 (à compléter) | À l'aise en JS (formulaires, photos) et en SQL | 4 | 5 | 4 + stockage | Lot 4 |
| 4 — Catalogue, commande et notes | Membre 4 (à compléter) | À l'aise en JS d'interface (filtres, cartes) | 4 | 6 | 4 + 1 vue | Lot 3 |
| 5 — Devis, paiement et livraison | Membre 5 (à compléter) | Solide en JS et en SQL (la logique la plus dense) | 3 | 4 | 6 + 1 vue | Lot 1 |
| 6 — Administration et mise en ligne | Membre 6 (à compléter) | Rigoureux, aime tester, à l'aise avec les graphiques | 5 | 5 | 4 + données de démo | Lot 2 |

Le lot 2 est le plus chargé en semaine 1 et le plus léger ensuite : à partir de la semaine 2, il aide les lots 3 à 5 et relit leurs fonctions SQL et leurs règles RLS.

---

## 5. Fiches lot par lot

Les tâches détaillées et les critères de validation restent ceux du CDC §10. Les fiches ci-dessous ajoutent ce que chaque lot **possède**, ce qu'il **fournit aux autres** et ce qu'il **utilise**.

### Lot 1 — Coordination, design UX/UI et démo

- **Possède :** Figma (composants et 20 maquettes mobiles), `img/`, `css/charte.css` et `css/commun.css` [Ajustement], `docs/`, Trello, slides Canva, scénario de démo.
- **Fournit :** couleurs validées (contrastes vérifiés) et logo exporté au lot 2 dès le 2e jour ; feuilles `charte.css` et `commun.css` avec les classes des composants (`.btn`, `.btn-accent`, `.carte`, `.badge`, `.champ`, `.nav-bas`) avant la fin de la semaine 1 ; maquettes validées en fin de semaine 1.
- **Utilise :** rien pour démarrer ; le site en ligne pour les slides et les répétitions.

### Lot 2 — Socle technique, Supabase et comptes

- **Possède :** projet Supabase, liaison GitHub–Vercel, `vercel.json`, `README.md`, `sql/01`, `02`, `03`, `05` et `07–19`, `js/commun/`, `js/comptes/`, pages inscription, connexion, profil et 404, les 20 pages vides.
- **Fournit :**
  - le client `supabase` et les fonctions JS communes (section 10) ;
  - les fonctions SQL d'aide utilisées par tous les autres lots : `mon_role()`, `est_admin()`, `parametre(cle)`, `journaliser(...)`, `enregistrer_mouvement(...)` ;
  - la vue `v_profils_publics` (id, prénom, rôle, note moyenne, nombre de notes : jamais le téléphone).
- **Utilise :** la charte et les composants du lot 1.

### Lot 3 — Points relais, vérification des lots et producteurs

- **Possède :** pages `/relais`, `/relais/verifier`, `/relais/producteurs`, `/producteur` ; `js/relais/` ; `css/relais.css` ; `sql/04_storage.sql` [Ajustement] et `sql/30_relais.sql`.
- **Fournit :** `compresserPhoto()` et `envoyerPhoto()` (réutilisées par les lots 5 et 6) ; des lots au statut « disponible » avec prix de vente calculé ; la confirmation des bons d'achat et le contrôle à l'enlèvement, qui fait passer la commande « en transport ».
- **Utilise :** socle du lot 2 ; bons d'achat émis par le lot 5 ; marge et durée de validité dans `parametres` (lot 6).

### Lot 4 — Catalogue, fiche lot, commande et notes

- **Possède :** pages `/`, `/catalogue`, `/lot`, `/commander` ; `js/catalogue/` ; `css/catalogue.css` ; `sql/40_catalogue_commande.sql` avec la vue `v_catalogue`.
- **Fournit :** le composant `renderCarteLot(lot)` ; la commande réservée « en attente de livreur » ; le composant de notation `ouvrirNotation(commande)` que le lot 5 insère dans `/commandes` [Ajustement] ; le nettoyage des lots et devis expirés (`liberer_expires`).
- **Utilise :** lots disponibles du lot 3 ; grille de tarifs et zones du lot 6 (estimation indicative du transport).

### Lot 5 — Livreurs, devis, paiement simulé et livraison

- **Possède :** pages `/livreur`, `/commandes`, `/paiement` ; `js/livraison/` ; `css/livraison.css` ; `sql/50_livraison.sql` avec la vue `v_missions`.
- **Fournit :** le devis (prix livré), le paiement simulé, le code de retrait, le bon d'achat émis, le suivi, la livraison confirmée par code, les incidents ouverts (contestation, client absent).
- **Utilise :** commandes du lot 4 ; contrôle à l'enlèvement du lot 3 ; grille de tarifs du lot 6 ; `photos.js` du lot 3 ; notation du lot 4.

### Lot 6 — Administration, incidents, données de démo et mise en ligne

- **Possède :** page `/admin` et ses 4 sous-pages ; `js/admin/` ; `css/admin.css` ; `sql/06_parametres.sql` [Ajustement], `sql/60_admin.sql`, `sql/90_demo.sql` ; QR code, vidéo de secours, tests croisés.
- **Fournit :** les données de démo **dès la fin de la semaine 1** (tout le monde teste alors sur de vraies lignes) ; grille de tarifs, routes, points et paramètres ; suspension des partenaires ; remplacement d'un producteur ; décisions sur les incidents et remboursements ; chiffres du tableau de bord.
- **Utilise :** tout ce que produisent les lots 2 à 5, en lecture.

---

## 6. Fonctions SQL : inventaire et propriétaires

Toutes les fonctions qui modifient des données sont `security definer`, avec `set search_path = public`, vérifient le rôle de l'appelant en première ligne et appellent `journaliser()` à chaque changement de statut d'une commande. Les fonctions marquées [Ajout] ne figurent pas dans la liste du CDC §7 ; elles sont nécessaires pour respecter sa règle « calculs et changements de statut uniquement dans la base ».

| Fonction ou vue | Lot | Appelée depuis | Rôle autorisé | Ce qu'elle fait |
|---|---|---|---|---|
| `mon_role()` | 2 | règles RLS, toutes les fonctions | tous | Renvoie le rôle du compte connecté (security definer pour éviter la récursion RLS sur `profils`) |
| `est_admin()` | 2 | règles RLS, fonctions | tous | Vrai si le compte est administrateur et actif |
| `parametre(cle)` | 2 | toutes les fonctions | tous | Lit une valeur de `parametres` (taux, durées, seuils) |
| `journaliser(commande, statut, commentaire)` | 2 | toutes les fonctions | interne | Ajoute une ligne dans `suivis` avec l'auteur et l'heure |
| `enregistrer_mouvement(...)` | 2 | fonctions des lots 3, 5, 6 | interne | Ajoute un paiement simulé dans `mouvements` |
| `creer_profil()` (déclencheur) | 2 | inscription | — | Crée la ligne `profils` ; **refuse le rôle admin** |
| `v_profils_publics` (vue) | 2 | toutes les pages | tous | Prénom, rôle, note moyenne, sans téléphone |
| `declarer_lot` [Ajout] | 3 | `/relais`, `/producteur` | point_relais, producteur | Crée le lot « déclaré » ; vérifie le consentement du producteur |
| `verifier_lot` [Ajout] | 3 | `/relais/verifier` | point_relais | Exige photo, poids, critères ; calcule le prix de vente et la date de fin de validité ; passe le lot « disponible » ou « refusé » ; rémunère le point relais (simulé) |
| `repondre_bon` | 3 | `/producteur`, `/relais` | producteur, point_relais | Confirme ou refuse un bon d'achat |
| `controler_enlevement` | 3 | `/relais` | point_relais | Poids, conformité, photos ; paie le producteur (simulé) ; commande « en transport » |
| `v_catalogue` (vue) [Ajout] | 4 | `/`, `/catalogue`, `/lot` | tous, même visiteur | Lots disponibles et non expirés, colonnes publiques seulement |
| `creer_commande` | 4 | `/commander` | client | Vérifie stock et zone ; réserve la quantité ; commande « en attente de livreur » |
| `liberer_expires` | 4 | ouverture du catalogue et des commandes | tous | Expire les lots dépassés ; annule les commandes sans livreur ou au devis expiré ; rend la quantité réservée |
| `estimer_transport` [Ajout] | 4 | `/commander` | client | Prix indicatif d'après la grille (lecture seule) |
| `noter_commande` [Ajout] | 4 | `/commandes` (composant du lot 4) | client | Enregistre les notes ; recalcule les moyennes ; commande « clôturée » |
| `v_missions` (vue) [Ajout] | 5 | `/livreur` | livreur | Missions de la route du livreur : point d'enlèvement, destination, poids, créneau |
| `accepter_mission` | 5 | `/livreur` | livreur | Premier livreur retenu (verrou `for update`) ; prix du transport selon la grille ; calcule le prix livré ; devis « envoyé » |
| `payer_commande` | 5 | `/paiement` | client | Refuse un devis expiré ; enregistre le paiement simulé ; génère la référence et le code de retrait ; émet le bon d'achat |
| `ajouter_suivi` [Ajout] | 5 | `/livreur` | livreur | Étape de suivi pendant le transport (« chargé », « en route »…) |
| `confirmer_livraison` | 5 | `/livreur` | livreur | Compare le code ; photos ; paie le livreur (simulé) ; commande « livrée » |
| `declarer_client_absent` | 5 | `/livreur` | livreur | Dépôt au point de retrait avec photos ; ouvre un incident « client absent » |
| `contester_commande` [Ajout] | 5 | `/commandes` | client | Ouvre un incident avec photos |
| `remplacer_producteur` | 6 | `/admin/commandes` | admin | Émet un nouveau bon sur un lot de réserve du même produit |
| `traiter_incident` | 6 | `/admin/incidents` | admin | Décide la responsabilité ; rembourse (simulé) si la faute vient d'AgriConnect ; clôture |
| `changer_statut_partenaire` [Ajout] | 6 | `/admin/partenaires` | admin | Qualifie ou suspend ; retire du catalogue les lots d'un producteur suspendu |
| `stats_tableau_bord` [Ajout] | 6 | `/admin` | admin | Renvoie en JSON les totaux (commandes par statut, marges, commissions, rémunérations, remboursements, fonds de réserve) |

### Modèle commun pour écrire une fonction

```sql
create or replace function public.accepter_mission(p_commande_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commande commandes%rowtype;
begin
  -- 1. Qui appelle ?
  if mon_role() <> 'livreur' then
    raise exception 'Action réservée aux livreurs';
  end if;

  -- 2. Verrouiller la ligne, puis vérifier l'état
  select * into v_commande
  from commandes
  where id = p_commande_id
  for update;

  if v_commande.statut <> 'en_attente_livreur' then
    raise exception 'Cette mission a déjà été prise ou annulée';
  end if;

  -- 3. Contrôles métier, calculs et changement de statut
  --    (route du livreur, grille de tarifs, prix livré, devis_expire_le...)

  -- 4. Tracer
  perform journaliser(p_commande_id, 'devis_envoye', 'Mission acceptée');
end;
$$;

revoke execute on function public.accepter_mission(uuid) from public, anon;
grant execute on function public.accepter_mission(uuid) to authenticated;
```

Côté page :

```js
const { error } = await supabase.rpc('accepter_mission', { p_commande_id: id });
if (error) afficherMessage(error.message, 'erreur');
```

Les messages des `raise exception` sont rédigés en français, car ils s'affichent tels quels à l'utilisateur.

---

## 7. Qui fait changer chaque statut

### Commande

```mermaid
stateDiagram-v2
  [*] --> en_attente_livreur: creer_commande (L4)
  en_attente_livreur --> devis_envoye: accepter_mission (L5)
  en_attente_livreur --> annulee: liberer_expires (L4)
  devis_envoye --> payee: payer_commande (L5)
  devis_envoye --> annulee: liberer_expires (L4)
  payee --> en_transport: controler_enlevement (L3)
  en_transport --> livree: confirmer_livraison (L5)
  en_transport --> deposee_point_retrait: declarer_client_absent (L5)
  livree --> cloturee: noter_commande (L4)
  deposee_point_retrait --> cloturee: traiter_incident (L6)
  payee --> remboursee: traiter_incident (L6)
  en_transport --> remboursee: traiter_incident (L6)
  livree --> remboursee: traiter_incident (L6)
  cloturee --> [*]
  remboursee --> [*]
  annulee --> [*]
```

### Lot

| Passage | Fonction | Lot |
|---|---|---|
| → declare | `declarer_lot` | 3 |
| declare → disponible ou refuse | `verifier_lot` | 3 |
| disponible → epuise | `creer_commande` (quantité disponible à 0) | 4 |
| disponible → expire | `liberer_expires` | 4 |
| disponible → retire | `changer_statut_partenaire` (producteur suspendu) | 6 |

### Bon d'achat

| Passage | Fonction | Lot |
|---|---|---|
| → emis | `payer_commande` | 5 |
| emis → confirme ou refuse | `repondre_bon` | 3 |
| confirme → enleve ou non_conforme | `controler_enlevement` | 3 |
| refuse ou non_conforme → nouveau bon emis | `remplacer_producteur` | 6 |

Chaque statut est déclaré une seule fois dans `js/commun/statuts.js` (libellé affiché et couleur du badge) et dans la contrainte CHECK de sa table.

---

## 8. Tables : qui écrit, qui lit, règles RLS

« Fonction » signifie que l'écriture ne passe que par une fonction SQL : aucune règle RLS d'insertion ou de modification n'est ouverte sur la table.

| Table | Référent | Écrite par | Lecture autorisée (RLS) | Écriture directe |
|---|---|---|---|---|
| profils | 2 | 2 (déclencheur, profil), 4 (moyennes), 6 (statut) | soi-même, admin ; les autres via `v_profils_publics` | soi-même, colonnes nom, prénom, téléphone seulement |
| routes | 6 | 6 | tous | admin |
| points | 6 | 6 | tous | admin |
| producteurs | 3 | 3 (ajout, consentement), 6 (qualification, suspension) | le producteur lui-même, son point relais, admin | insertion par le point relais, sur son point |
| tarifs | 6 | 6 | utilisateurs connectés | admin |
| parametres | 6 | 6 | utilisateurs connectés | admin |
| lots | 3 | 3, 4 (réservation, expiration), 6 (retrait) | producteur (les siens), point relais (son point), admin ; public via `v_catalogue` | aucune (fonctions) |
| commandes | 4 | 4, 5, 3 (en transport), 6 (remboursement) | client (les siennes), livreur (acceptées, et missions via `v_missions`), admin | aucune (fonctions) |
| codes_retrait | 5 | 5 | le client de la commande uniquement | aucune (fonctions) |
| bons_achat | 5 | 5 (émission), 3 (réponse, contrôle), 6 (remplacement) | producteur concerné, point relais du lot, admin | aucune (fonctions) |
| suivis | 2 | toutes les fonctions, via `journaliser` | ceux qui voient la commande | aucune (fonctions) |
| mouvements | 2 | lots 3, 5, 6, via `enregistrer_mouvement` | bénéficiaire, admin | aucune (fonctions) |
| incidents | 6 | 5 (ouverture), 6 (décision) | client de la commande, partenaire concerné, admin | aucune (fonctions) |
| notes | 4 | 4 | utilisateurs connectés | aucune (fonctions) |

### Photos (Supabase Storage, lot 3)

| Bucket | Accès en lecture | Envoi autorisé à | Chemin des fichiers |
|---|---|---|---|
| `verifications` | public (photos du catalogue) | point relais | `verifications/<lot_id>/<horodatage>.jpg` |
| `enlevements` | admin, point relais, livreur de la commande | point relais | `enlevements/<commande_id>/<horodatage>.jpg` |
| `livraisons` | admin, client et livreur de la commande | livreur | `livraisons/<commande_id>/<horodatage>.jpg` |
| `incidents` | admin, client de la commande | client | `incidents/<commande_id>/<horodatage>.jpg` |

L'identifiant placé en premier dans le chemin permet aux règles de stockage de vérifier que l'utilisateur est bien lié au lot ou à la commande.

---

## 9. Le parcours de démo, lot par lot

| # | Étape (CDC §3) | Page | Fonction appelée | Lot |
|---|---|---|---|---|
| 1 | Le producteur appelle, le point relais saisit | `/relais/producteurs`, `/relais` | `declarer_lot` | 3 |
| 2 | Vérification (photo, pesée, critères) | `/relais/verifier` | `verifier_lot` | 3 |
| 3 | Le client choisit un lot et commande | `/catalogue`, `/lot`, `/commander` | `creer_commande` | 4 |
| 4 | Un livreur accepte au tarif de la grille | `/livreur` | `accepter_mission` | 5 |
| 5 | Le client reçoit le devis avec compte à rebours | `/commandes` | (calculé à l'étape 4) | 5 |
| 6 | Paiement simulé Wave ou Orange Money | `/paiement` | `payer_commande` | 5 |
| 7 | Achat au producteur sous contrat | `/relais` ou `/producteur` ; `/admin/commandes` si refus | `repondre_bon` ; `remplacer_producteur` | 3 ; 6 |
| 8 | Enlèvement contrôlé, producteur payé, transport | `/relais` puis `/livreur` | `controler_enlevement` ; `ajouter_suivi` | 3 ; 5 |
| 9 | Livraison par code, livreur payé, notes | `/livreur` puis `/commandes` | `confirmer_livraison` ; `noter_commande` | 5 ; 4 |
| — | Revenus, incidents, partenaires | `/admin` et sous-pages | `stats_tableau_bord`, `traiter_incident` | 6 |

Le parcours traverse les lots 3 → 4 → 5 → 3 → 5 → 4 → 6 : c'est pourquoi les interfaces de la section 10 doivent être tenues aux dates prévues.

---

## 10. Contrats d'interface et calendrier de livraison entre lots

### Ce que chaque lot doit livrer aux autres, et quand

| Livré par | Élément | Pour | Date limite |
|---|---|---|---|
| 1 | Couleurs validées, logo SVG et PNG, favicon | 2, tous | Semaine 1, jour 2 |
| 2 | Projet Supabase, `01_schema`, `02_fonctions_communes`, `03_rls`, `js/commun/` | tous | Semaine 1, jour 3 |
| 1 | `charte.css`, `commun.css` (composants) | tous | Semaine 1, jour 4 |
| 2 | Comptes (inscription, connexion), mise en page, 20 pages vides, Vercel | tous | Fin semaine 1 |
| 6 | `06_parametres.sql` et première version de `90_demo.sql` | tous | Fin semaine 1 |
| 1 | Maquettes validées en point d'équipe | tous | Fin semaine 1 |
| 3 | `photos.js`, `declarer_lot`, `verifier_lot` | 4, 5, 6 | Milieu semaine 2 |
| 4 | `v_catalogue`, `creer_commande`, `renderCarteLot()` | 5, 6 | Milieu semaine 2 |
| 5 | `accepter_mission`, `payer_commande` (bon d'achat émis) | 3, 6 | Fin semaine 2 (jalon CDC) |
| 3 | `repondre_bon`, `controler_enlevement` | 5 | Milieu semaine 3 |
| 5 | `confirmer_livraison`, client absent, contestation | 6 | Fin semaine 3 |
| 4 | `noter_commande`, `ouvrirNotation()` | 5 | Fin semaine 3 |
| 6 | Admin complet, `90_demo.sql` final | tous | Fin semaine 3 (gel) |

### Interface JavaScript commune (lot 2)

```js
// js/commun/config.js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const SUPABASE_URL = 'https://xxxx.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_...';   // clé publique uniquement
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// js/commun/auth.js
export async function exigerRole(rolesAutorises) {}   // renvoie le profil, ou redirige vers /connexion.html
export async function getProfil() {}
export async function deconnecter() {}

// js/commun/layout.js
export function afficherLayout(profil) {}            // en-tête, navigation du bas selon le rôle, pied de page

// js/commun/format.js
export function formatFCFA(montant) {}               // 12500 -> "12 500 FCFA"
export function formatDate(date) {}                  // -> "07/12/2026"
export function formatQuantite(quantite, unite) {}   // -> "2 sacs", "50 kg"

// js/commun/statuts.js
export const STATUTS_COMMANDE = {
  en_attente_livreur: { libelle: 'En attente de livreur', couleur: 'neutre' },
  // ...
};

// js/commun/ui.js
export function afficherMessage(texte, type) {}      // type : 'succes' | 'erreur'
export function afficherChargement(conteneur) {}
export function etatVide(conteneur, texte) {}
export function confirmer(question) {}               // Promise<boolean>, fenêtre maison (pas de confirm())
```

### Gabarit d'une page

```html
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Catalogue — AgriConnect</title>
  <link rel="icon" href="/img/favicon.png">
  <link rel="stylesheet" href="/css/charte.css">
  <link rel="stylesheet" href="/css/commun.css">
  <link rel="stylesheet" href="/css/catalogue.css">
</head>
<body>
  <header id="entete"></header>
  <main id="contenu"></main>
  <nav id="navigation"></nav>
  <script type="module" src="/js/catalogue/catalogue.js"></script>
</body>
</html>
```

```js
// js/catalogue/catalogue.js
import { supabase } from '../commun/config.js';
import { getProfil } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';

const profil = await getProfil();          // page publique : pas de exigerRole()
afficherLayout(profil);
await supabase.rpc('liberer_expires');
const { data, error } = await supabase.from('v_catalogue').select('*').range(0, 19);
```

### En attendant les autres lots : données fictives

Chaque lot qui attend une interface crée `js/<son-dossier>/fictif.js`, qui exporte des tableaux d'objets avec **exactement les noms de colonnes du CDC §7**. Le passage aux vraies données ne change alors que la ligne qui charge les données. Dès que `90_demo.sql` est en base (fin de semaine 1), chacun bascule sur les vraies lignes et supprime son fichier fictif.

---

## 11. Conventions de code et pièges de sécurité

### Conventions (en plus du CDC §11)

- **Chacun ne modifie que ses dossiers.** Les fichiers partagés (`js/commun/`, `css/charte.css`, `css/commun.css`, `sql/01` à `19`) ne sont modifiés que par leur propriétaire ; les autres lui demandent par le groupe WhatsApp ou une carte Trello.
- **Chemins absolus** pour le CSS, le JS et les images (`/css/charte.css`), sinon les pages de `relais/` et `admin/` ne les trouvent pas. Ouvrir le dossier racine du dépôt dans VS Code avant de lancer Live Server.
- **Liens entre pages écrits avec l'extension** (`href="/catalogue.html"`) : ils marchent avec Live Server, et Vercel (option cleanUrls) redirige automatiquement vers l'adresse propre `/catalogue`.
- **Relecture croisée par le binôme de secours :** 1 ↔ 5, 2 ↔ 6, 3 ↔ 4. Le lot 2 relit en plus toutes les fonctions SQL et les règles RLS.
- **Pas de `alert()` ni de `confirm()`** : utiliser `afficherMessage()` et `confirmer()` de `ui.js`.

### Pièges de sécurité à éviter (à vérifier par le lot 2)

1. **Rôle choisi à l'inscription.** Le déclencheur `creer_profil` lit le rôle envoyé par le formulaire ; il doit refuser « admin ». Le compte administrateur est créé à la main. Sinon, n'importe qui peut s'inscrire administrateur depuis la console du navigateur.
2. **Colonnes protégées de `profils`.** Une règle RLS autorise une ligne entière : il faut en plus limiter les colonnes modifiables (`revoke update on profils from authenticated; grant update (nom, prenom, telephone) on profils to authenticated;`), sinon un utilisateur peut changer son propre rôle ou son statut.
3. **Récursion RLS.** Une règle sur `profils` qui relit `profils` boucle à l'infini : passer par `mon_role()` et `est_admin()`, déclarées `security definer`.
4. **Fonctions exposées.** Après chaque fonction : `revoke execute ... from public, anon` puis `grant execute ... to authenticated` (sauf `liberer_expires`, appelée aussi par les visiteurs du catalogue).
5. **Deux utilisateurs en même temps.** `select ... for update` dans `creer_commande` (stock) et `accepter_mission` (premier livreur), pour qu'une même quantité ne soit pas réservée deux fois et qu'une mission n'ait qu'un livreur.
6. **Vues publiques.** `v_catalogue`, `v_profils_publics` et `v_missions` ne contiennent jamais de téléphone ; elles filtrent elles-mêmes les lignes visibles (lots disponibles et non expirés, missions de la route du livreur).
7. **Clé secrète.** Jamais dans le dépôt, jamais dans WhatsApp (CDC §11) ; seule la clé publique figure dans `config.js`.
8. **Test du lot 2 pour chaque rôle :** depuis la console du navigateur, tenter de lire `commandes`, `codes_retrait` et `producteurs`, et d'appeler une fonction réservée à un autre rôle. Tout doit être refusé ou vide.

---

## 12. Ajustements proposés au CDC (à valider en point d'équipe)

| # | Ajustement | Raison |
|---|---|---|
| 1 | `charte.css` et `commun.css` écrits par le lot 1 au lieu du lot 2 | Le lot 2 est surchargé en semaine 1, et le lot 1 a conçu ces composants dans Figma : il les traduit le plus fidèlement |
| 2 | `04_storage.sql` (buckets et règles des photos) écrit par le lot 3 | Il possède déjà `photos.js` ; le lot 2 l'exécute |
| 3 | `06_parametres.sql` écrit par le lot 6 | Les paramètres sont réglés dans son espace admin et liés aux données de démo |
| 4 | Fonctions SQL ajoutées : `declarer_lot`, `verifier_lot`, `estimer_transport`, `noter_commande`, `ajouter_suivi`, `contester_commande`, `changer_statut_partenaire`, `stats_tableau_bord`, plus les fonctions d'aide du lot 2 | Sans elles, le passage d'un lot à « disponible », le calcul du prix de vente, les moyennes des notes et la suspension se feraient dans le navigateur, contre la règle du CDC §3 et §9 |
| 5 | Vues ajoutées : `v_catalogue` (lot 4), `v_profils_publics` (lot 2), `v_missions` (lot 5) | RLS filtre des lignes, pas des colonnes : une vue est le moyen simple de montrer un lot ou un livreur sans exposer de téléphone |
| 6 | Notes déplacées du lot 5 vers le lot 4 | Le lot 5 porte la logique la plus dense (6 fonctions SQL et 1 vue) ; le lot 4 affiche déjà les notes sur la fiche lot et dans `v_catalogue` |
| 7 | Remplacement d'un producteur entièrement au lot 6 | Le CDC le répartissait entre les lots 5 et 6 ; le lot 5 affiche seulement le statut au client |
| 8 | Propriétaires précisés : `repondre_bon` au lot 3, `liberer_expires` au lot 4 | Non attribuées dans le CDC |
| 9 | Plages de numéros SQL par lot (30, 40, 50, 60) | Deux membres ne créent jamais un fichier du même nom |

Si l'équipe refuse un ajustement, la règle du CDC s'applique et il suffit de corriger la colonne « Lot » des sections 3 et 6.

---

## 13. Checklist de la semaine 1 par membre

**Membre 1 — Lot 1**
- [ ] Créer le Trello et le dépôt GitHub public, inviter les 5 autres
- [ ] Logo et couleurs (contrastes vérifiés), remis au lot 2 au jour 2
- [ ] Composants Figma, puis `charte.css` et `commun.css` au jour 4
- [ ] Maquettes du parcours principal : vérification, commande, devis, paiement, livraison
- [ ] Animer les deux points d'équipe ; faire valider les ajustements de la section 12

**Membre 2 — Lot 2**
- [ ] Projet Supabase (membres invités en Developer), désactiver « Confirm email »
- [ ] `01_schema`, `02_fonctions_communes`, `03_rls`, `05_trigger_inscription` exécutés au jour 3
- [ ] `js/commun/` complet au jour 3
- [ ] Dépôt relié à Vercel, `vercel.json`, 20 pages vides avec vérification du rôle
- [ ] Pages inscription, connexion, profil ; test RLS depuis la console

**Membre 3 — Lot 3**
- [ ] `photos.js` : une photo de 4 Mo enregistrée à moins de 300 Ko
- [ ] `04_storage.sql` remis au lot 2
- [ ] Pages relais avec `fictif.js`, d'après les maquettes
- [ ] Premier jet de `declarer_lot` et `verifier_lot`

**Membre 4 — Lot 4**
- [ ] `renderCarteLot()` et page catalogue avec `fictif.js`
- [ ] Filtres combinables et tri sans recharger la page
- [ ] Premier jet de `v_catalogue` et de `creer_commande`

**Membre 5 — Lot 5**
- [ ] Calcul du devis en SQL sur l'exemple du CDC §7 (47 000 FCFA livrés)
- [ ] `compte-a-rebours.js`
- [ ] Pages livreur et mes commandes avec `fictif.js`
- [ ] Premier jet de `v_missions` et `accepter_mission`

**Membre 6 — Lot 6**
- [ ] `06_parametres.sql` et première version de `90_demo.sql` (route, points, producteurs, livreurs, clients, 20 lots)
- [ ] Comptes de démo des 5 rôles, avec le lot 1
- [ ] Pages admin avec `fictif.js`
- [ ] Liste des tests croisés tirée du CDC §13, avec le testeur de chaque lot
