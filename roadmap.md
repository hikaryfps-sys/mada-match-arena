# Roadmap — Bride vola

- [x] Activer Lovable Cloud et l'authentification email
- [x] Appliquer la migration base de données (profiles, user_roles, games, rooms, moves, matches, leaderboard, transactions, solo_sessions + RLS + Realtime)
- [x] Créer le système de design Apple (src/styles.css, typographie, matériaux translucides, ressorts)
- [x] Implémenter les moteurs de règles serveur séparés (Échecs avec chess.js, Ludo, Dune Rush, Maths Sprint, Machine Chou Reny) + tests unitaires
- [x] Implémenter les server functions sécurisées (salons 1v1, coups temps réel, chronomètre/abandon/déconnexion/égalité, scores postMessage, portefeuille, admin)
- [x] Créer les clients HTML autonomes des 5 jeux dans public/games/ (communiquant uniquement par postMessage)
- [x] Construire l'interface mobile-first 5 onglets (Jeux + iframe plein écran, Salons 1v1, Portefeuille, Classement, Profil) + Auth + Admin
- [x] Vérifier le build, les tests et le parcours complet dans le navigateur mobile (390x844)

## Règles financières et classement
- [ ] Vérifier les minima dépôt 1 000 Ar et retrait 2 000 Ar
- [ ] Sécuriser les mises et gains, les salons Ludo à quatre joueurs et les bonus Dune Rush
- [ ] Identifier les 30 bots du classement et vérifier les filtres
- [ ] Tester les parcours avec des comptes de test
- [x] Gains confirmés : Ludo 3× la mise, Échecs 2× ; Dune Rush pièces et pot

## Nouveaux fichiers fournis
- [ ] Intégrer le Ludo fourni en priorité avec quatre comptes distincts et validation serveur
- [ ] Appliquer le thème et les effets de Jeux_Liquide_1.html à l’accueil

## Administration et disponibilité
- [ ] Validation/refus des dépôts et retraits admin avec crédit atomique
- [ ] Attribution du rôle admin à entrejfk@gmail.com et minexediii@gmail.com
- [ ] Jeux temporaires indisponibles sauf Ludo et Échecs
- [ ] Suppression du chronomètre et des défaites automatiques liées au temps
- [ ] Vérification de la distribution des gains
