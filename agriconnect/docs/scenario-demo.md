# Scénario de démonstration (10 minutes)

**Lien en ligne (HTTPS)** : https://creationentreprise-agriconnect.vercel.app/

**La veille** :
- Exécuter dans **Supabase → SQL Editor** les migrations `09` à `12` si ce n’est pas encore fait, puis relancer `sql/90_demo.sql` pour repartir sur des données propres.
- Vérifier que **Site URL** et **Redirect URLs** dans *Supabase → Authentication → URL Configuration* pointent vers `https://creationentreprise-agriconnect.vercel.app`.
- Ouvrir le site sur **deux téléphones** (grâce au QR code) et tester le partage de connexion.
- Mot de passe commun des comptes de démonstration : `AgriDemo2026` *(connexion en 1 clic dans l’accordéon « Comptes de démonstration » sur la page Connexion)*.

| # | Compte | Action | Ce que le jury voit |
|---|---|---|---|
| 1 | Visiteur | Scanner le QR code, ouvrir l’accueil ; tester le bouton **WO / FR**, scroller | Compteurs en direct animés, 4 étapes côté client, FAQ accordéon, bascule **Français / Wolof**, alerte d’installation **PWA** au scroll, flèche « Retour en haut » |
| 2 | **Modou** (point relais) | Onglet *Déclarer un lot* : producteur **Ibrahima Diop** (sans smartphone), oignon, 10 sacs, **photo** → *Enregistrer et vérifier* ; pesée 500 kg, prix producteur **20 000**, critères cochés → *Valider le lot* | Prix de vente calculé par la base : 22 000 FCFA ; chrono < 3 min ; photo conservée ; le lot apparaît immédiatement au catalogue |
| 3 | **Fatou** (cliente) | Catalogue → ajouter en **Favori (♥)** → ouvrir le lot d’Ibrahima (montrer **Partager sur WhatsApp** et zoom Lightbox photo) → *Commander* 2 sacs, choix **Point de retrait de Thiaroye** ou **À domicile (Position GPS + vérification tarifaire)** | Quantité réservée ; commande « Recherche d’un livreur » ; barre de progression en **5 étapes** |
| 4 | **Cheikh** (livreur) | **Cloche de notifications** → Missions disponibles → *J’accepte la mission* | Mise à jour **en temps réel** (pastille *En direct*) sans recharger la page côté Fatou ; tarif de la grille 3 000 FCFA, part livreur 2 700 FCFA |
| 5 | **Fatou** | *Mes commandes* → devis avec compte à rebours → *Payer 47 000 FCFA* → **Wave** (QR + PIN `1234`) ou **Orange Money** (`#144#` + OTP) → cliquer **Voir le reçu** | 44 000 + 3 000 = **47 000 FCFA livrés** ; parcours opérateur réaliste ; **reçu détaillé en modale** (imprimable PDF) ; **code de retrait à 6 chiffres** affiché et copiable |
| 6 | **Modou** | Cloche de notifications → *À faire* → *Bons d’achat à confirmer* → *Confirmer* (après l’appel à Ibrahima) → *Contrôler l’enlèvement* : poids, conforme, photo | Bon d’achat imprimable ; Ibrahima crédité de 40 000 FCFA ; commande « En transport » |
| 7 | **Cheikh** | *En cours* → *Itinéraire GPS* (si domicile) → *Confirmer la livraison* : code donné par Fatou + photo | Un mauvais code est refusé (bloqué après 5 essais) ; le bon code confirme la livraison et crédite Cheikh |
| 8 | **Fatou** | *Mes commandes* → suivi en 5 étapes + reçu consultable en modale → *Noter le service* | Commande clôturée, notes producteur / point relais / livreur recalculées automatiquement |
| 9 | **Fatou** | Onglet *Terminées* : commande AC-2026-0012 | Devis expiré : la base l’a annulée et a restitué la quantité au lot ; paiement impossible sur `/paiement?commande=…` |
| 10 | **Admin** | *Commandes* → AC-2026-0011 → *Remplacer le producteur* ; *Incidents* → traiter la contestation de Mame Diarra ; *Tableau de bord* | **4 graphiques visuels en direct** (revenus 14 j, statuts, ventes par produit, Wave vs Orange Money), journal des transactions avec **export CSV / PDF**, gestion des administrateurs et fonds de réserve |

**Plan B** sans internet : vidéo de secours enregistrée la veille, puis présentation des écrans / architecture.
