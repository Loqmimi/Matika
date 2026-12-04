# Matika

Mini-jeu web de révision des tables de multiplication, conçu pour mobile, tablette et ordinateur.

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
    └── sprites/      # Héroïne et monstres
src/
├── game/             # Questions, règles du combat, minuteur et répétition
├── storage/          # Sauvegarde locale de la progression
├── styles/           # Styles globaux et styles d’écran
├── ui/               # Écrans et composants d’interface
└── main.ts           # Point d’entrée de l’application
```

Les images générées seront placées dans `public/assets/`. Le projet utilise Vite et TypeScript sans framework ni serveur applicatif.
