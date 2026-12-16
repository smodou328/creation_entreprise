# Scénario de démonstration (10 minutes)

**La veille** : relancer `sql/90_demo.sql`, ouvrir le site sur deux téléphones (QR code), tester le partage de connexion.
Mot de passe de tous les comptes : `AgriDemo2026`. Sur la page Connexion, les boutons « Comptes de démonstration » remplissent l'e-mail.

| # | Compte | Action | Ce que le jury voit |
|---|---|---|---|
| 1 | Visiteur | Scanner le QR code, ouvrir l'accueil | « Comment ça marche » en 4 étapes, produits du moment |
| 2 | **Modou** (point relais) | Onglet *Déclarer un lot* : producteur **Ibrahima Diop** (sans smartphone), oignon, 10 sacs → *Enregistrer et vérifier* ; pesée 500 kg, prix producteur **20 000**, critères cochés, photo → *Valider le lot* | Prix de vente calculé par la base : 22 000 FCFA ; chrono < 3 min ; le lot apparaît au catalogue |
| 3 | **Fatou** (cliente) | Catalogue → chercher « oignon » → lot d'Ibrahima → *Commander* 2 sacs, point de retrait de Thiaroye | Quantité réservée ; commande « Recherche d'un livreur » |
| 4 | **Cheikh** (livreur) | Missions disponibles → *J'accepte la mission* | Tarif de la grille 3 000 FCFA, part du livreur 2 700 FCFA |
| 5 | **Fatou** | Mes commandes → devis avec compte à rebours → *Payer 47 000 FCFA* → Wave | 44 000 + 3 000 = **47 000 FCFA livrés** ; écran « Paiement en cours » ; **code de retrait** affiché |
| 6 | **Modou** | À faire → *Bons d'achat à confirmer* → *Confirmer* (après l'appel à Ibrahima) → *Contrôler l'enlèvement* : poids, conforme, photo | Ibrahima payé 40 000 FCFA (simulé) ; commande « En transport » |
| 7 | **Cheikh** | En cours → *Confirmer la livraison* : code donné par Fatou + photo | Un mauvais code est refusé ; le bon code confirme et paie Cheikh |
| 8 | **Fatou** | Mes commandes → suivi étape par étape → *Noter le service* | Commande clôturée, notes recalculées |
| 9 | **Fatou** | Onglet *Terminées* : commande AC-2026-0012 | Son devis avait expiré : la base l'a annulée et a rendu la quantité au lot. Ouvrir `/paiement?commande=…` : paiement impossible |
| 10 | **Admin** | *Commandes* → AC-2026-0011 → *Remplacer le producteur* (Awa a refusé) ; *Incidents* → traiter la contestation de Mame Diarra ; *Tableau de bord* | Nouveau bon d'achat au producteur de réserve ; remboursement si faute d'AgriConnect ; marges, commissions, fonds de réserve |

**Plan B** sans internet : vidéo de secours enregistrée la veille, puis prototype Figma.
