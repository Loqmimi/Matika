# Matika

Mini-jeu web de révision des tables de multiplication, conçu pour mobile, tablette et ordinateur.

## Jouer

Le jeu entraîne automatiquement toutes les tables de 2 à 9, sans proposer la table de 1 ni demander de sélection. Le round 1 utilise les multiplicateurs de 2 à 9; après l’avoir gagné, le round 2 commence avec les multiplicateurs 10, 11 et 12, puis mélange les multiplicateurs de 2 à 12. Après la victoire du round 2, une carte Bonus clignotante permet de lancer un niveau spécial contre le Golem du Néant. Ce boss possède 600 PV et les questions utilisent les multiplicateurs de 13 à 20. Le défi chrono laisse 7 secondes par question, double les points et ajoute un bonus proportionnel à la rapidité. Les points gagnés augmentent avec la difficulté de la multiplication. Après une erreur, la question revient après deux bonnes réponses; si elle est réussie, les rappels suivants sont espacés d’environ 5 puis 10 questions. Ces réponses immédiates après correction ne comptent pas comme maîtrise. Les erreurs sont enregistrées dans `localStorage` et reproposées dans les parties suivantes. Les réussites autonomes réduisent la difficulté et augmentent progressivement l’intervalle de révision, jusqu’à un rappel occasionnel des faits maîtrisés. La carte statistique affiche le classement cumulatif des tables avec erreurs sur toutes les parties jouées dans le même navigateur et sur la même adresse du site. Chaque round normal demande 12 bonnes réponses; Tessnym peut encaisser jusqu’à 8 erreurs par round. Le meilleur score est conservé localement et peut être réinitialisé depuis l’écran d’accueil.

L’intro démarre sur l’accueil après un compte à rebours de 3 secondes. « Peaceful Village » accompagne le combat; « Victory! » puis « Improvement » sont joués lors d’une victoire. Le bouton Son permet de couper ou réactiver l’audio. Si le navigateur bloque la lecture automatique, clique sur « Activer le son ».

## Démarrer en local

```sh
npm install
npm run dev
```

Vite affiche une URL locale dans le terminal. Pour vérifier la version de production :

```sh
npm run build
npm run preview
```

## Structure

```text
public/
└── assets/
    ├── backgrounds/  # Décors de jeu
    ├── effects/      # Effets d’attaque et de réaction
    └── sprites/      # Tessnym et les monstres
src/
├── game/             # Questions, règles du combat, minuteur et répétition
├── storage/          # Meilleur score et questions à revoir
├── styles/           # Styles globaux et styles d’écran
├── ui/               # Écrans et composants d’interface
└── main.ts           # Point d’entrée de l’application
```

Les images générées seront placées dans `public/assets/`. Le projet utilise Vite et TypeScript sans framework ni serveur applicatif.
