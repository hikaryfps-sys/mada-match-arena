# Roadmap — Bride vola

- [x] Activer Lovable Cloud et l'authentification email
- [x] Appliquer la migration base de données (profiles, user_roles, games, rooms, moves, matches, leaderboard, transactions, solo_sessions + RLS + Realtime)
- [x] Créer le système de design Apple (src/styles.css, typographie, matériaux translucides, ressorts)
- [x] Implémenter les moteurs de règles serveur séparés (Échecs avec chess.js, Ludo, Dune Rush, Maths Sprint, Machine Chou Reny) + tests unitaires
- [x] Implémenter les server functions sécurisées (salons 1v1, coups temps réel, chronomètre/abandon/déconnexion/égalité, scores postMessage, portefeuille, admin)
- [x] Créer les clients HTML autonomes des 5 jeux dans public/games/ (communiquant uniquement par postMessage)
- [x] Construire l'interface mobile-first 5 onglets (Jeux + iframe plein écran, Salons 1v1, Portefeuille, Classement, Profil) + Auth + Admin
- [x] Vérifier le build, les tests et le parcours complet dans le navigateur mobile (390x844)
