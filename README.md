# Mada Match Arena

Crée une application mobile-first en français avec une barre de navigation en bas à 5 onglets :



1. Jeux : grille de cartes (Ludo, Échecs, Maths, + autres). Chaque carte ouvre le jeu dans un iframe plein écran. Prévoir une table "games" (nom, icône, url_html, actif) pour ajouter des jeux sans toucher au code.

2. Portefeuille : solde, bouton Dépôt (Mvola / Orange Money / Airtel Money, saisie du montant + numéro + référence de transaction), bouton Retrait, historique des transactions avec statut (en attente / validé / refusé).

3. Profil : avatar, pseudo, numéro, statistiques (parties jouées, victoires), paramètres, déconnexion.

4. Classement : top joueurs par jeu, filtres jour / semaine / tout temps, ma position mise en évidence.



Backend Supabase : auth (téléphone ou email), tables profiles, games, matches, transactions, leaderboard. RLS activé : chaque utilisateur ne voit que ses transactions. Panneau admin séparé pour valider dépôts et retraits.

Les jeux envoient leur score à l'app via window.postMessage ; l'app l'enregistre côté serveur (jamais de score calculé côté client seul).Multijoueur 1 contre 1 pour les jeux Ludo, Échecs et Dune Rush.



Architecture :

- Tables : games, rooms (game_id, statut: attente/en_cours/terminée, joueur1, joueur2, tour_actuel, état_json), moves (room_id, joueur, coup_json, numéro).

- Salon : un joueur crée ou rejoint une partie (matchmaking automatique ou code d'invitation). Le jeu démarre quand 2 comptes DIFFÉRENTS sont présents. Un même compte ne peut pas occuper les deux places.

- Synchronisation en temps réel avec Supabase Realtime : chaque coup est envoyé à une Edge Function, qui VALIDE le coup selon les règles, met à jour état_json, puis diffuse aux deux joueurs.

- Règles dans des modules serveur séparés : échecs (bibliothèque chess.js), Ludo (dé tiré côté serveur, sorties, captures, cases sûres, victoire à 4 pions arrivés), Dune Rush (règles à définir, voir ci-dessous).

- Le client HTML n'envoie que des intentions (ex: "déplacer pion 2", "e2-e4") via postMessage ; il reçoit l'état et l'affiche. Il ne décide jamais du résultat.

- Gestion : tour par tour, chronomètre par coup, abandon, déconnexion (30 s puis défaite), égalité, fin de partie qui met à jour le classement.

- Machine chou reny : jeu solo, résultat tiré côté serveur.

Utiliser ce skill's pour le crée https://github.com/emilkowalski/skills/blob/main/skills/apple-design/SKILL.md

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://mada-match-arena.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/c485ea16-2d21-495b-94e2-75e964edbd76).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
