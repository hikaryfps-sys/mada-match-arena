# Roadmap — Bride vola

## Matchmaking et adversaires automatisés
- [x] Rejoindre les salons publics en attente de même jeu et même mise, reprendre sa place, réessayer les conflits
- [x] Retirer le texte Bot à côté des noms tout en conservant une identification distincte
- [ ] Compléter les salons avec des bots nommés et faire évoluer leurs scores selon les parties — mises et gains en Ar confirmés ; attend le choix de financement (réserve ou compte admin) avant de débiter ou financer des places automatisées

- [x] Activer Lovable Cloud et l'authentification email
- [x] Appliquer la migration base de données (profiles, user_roles, games, rooms, moves, matches, leaderboard, transactions, solo_sessions + RLS + Realtime)
- [x] Créer le système de design Apple (src/styles.css, typographie, matériaux translucides, ressorts)
- [x] Implémenter les moteurs de règles serveur séparés (Échecs avec chess.js, Ludo, Dune Rush, Maths Sprint, Machine Chou Reny) + tests unitaires
- [x] Implémenter les server functions sécurisées (salons 1v1, coups temps réel, chronomètre/abandon/déconnexion/égalité, scores postMessage, portefeuille, admin)
- [x] Créer les clients HTML autonomes des 5 jeux dans public/games/ (communiquant uniquement par postMessage)
- [x] Construire l'interface mobile-first 5 onglets (Jeux + iframe plein écran, Salons 1v1, Portefeuille, Classement, Profil) + Auth + Admin
- [x] Vérifier le build, les tests et le parcours complet dans le navigateur mobile (390x844)

## Règles financières et classement
- [x] Vérifier les minima dépôt 1 000 Ar et retrait 2 000 Ar
- [x] Sécuriser les mises et gains, les salons Ludo à quatre joueurs et les bonus Dune Rush (Dune Rush temporairement désactivé)
- [x] Identifier les 30 bots du classement et vérifier les filtres
- [x] Tester les parcours avec des comptes de test
- [x] Gains confirmés : Ludo 3× la mise, Échecs 2× ; Dune Rush pièces et pot

## Nouveaux fichiers fournis
- [x] Intégrer le Ludo fourni en priorité avec quatre comptes distincts et validation serveur
- [x] Appliquer le thème et les effets de Jeux_Liquide_1.html à l’accueil

## Administration et disponibilité
- [x] Validation/refus des dépôts et retraits admin avec crédit atomique
- [x] Configurer les deux emails admin et confirmer les droits de minexediii@gmail.com et entrejfk@gmail.com après vérification de leurs emails
- [x] Jeux temporaires indisponibles sauf Ludo et Échecs
- [x] Suppression du chronomètre et des défaites automatiques liées au temps
- [x] Vérification de la distribution des gains : Ludo 1 500 Ar et Échecs 2 000 Ar, un seul crédit par partie, portefeuille et historique admin vérifiés
