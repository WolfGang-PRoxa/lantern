# Lantern

Lantern transforme un roman en pré-production de film : lecture du texte, découpage en scènes et en plans, bible des personnages, puis tri des images générées pour chaque plan. À terme, les plans pourront être exportés vers un modèle de génération vidéo.

Le premier livre travaillé est *Livre*.

## Lancement (Windows)

Prérequis : [Node.js](https://nodejs.org), version LTS.

Deux modes de lancement :

- **Navigateur** : double-clic sur `Lantern.bat`. Lantern s'ouvre sur http://localhost:4317. La fenêtre de commande doit rester ouverte pendant l'utilisation.
- **Application** : double-clic sur `Lantern (application).bat`. Lantern s'ouvre dans sa propre fenêtre.

Le premier lancement installe les dépendances (une à deux minutes).

En ligne de commande, ou sous macOS et Linux : `npm install` une fois, puis `npm start` (navigateur) ou `npm run desktop` (application).

## Fonctionnalités (version 0.1)

| Vue | Fonctionnalités |
| --- | --- |
| Lecture | Lecture du roman chapitre par chapitre, scènes et plans affichés à côté du texte, modification et enregistrement du texte |
| Storyboard | Liste des plans, copie du prompt complet, dépôt des images générées, classement en favorite, gardée ou rejetée, notes de réalisation |
| Bible | Fiches des personnages, des créatures et du style visuel, copie des prompts des planches de référence |

La génération d'images depuis Lantern n'est pas encore disponible. En attendant, le prompt d'un plan se copie, l'image se génère dans un service externe, puis se dépose sur le plan.

## Règles

- **Chaque livre a sa licence**, choisie depuis le badge à côté du titre dans l'application. Elle est enregistrée dans `book.json` et rédigée dans le fichier `LICENSE.md` du livre. *Livre* est sous licence **tous droits réservés** ([books/livre/LICENSE.md](books/livre/LICENSE.md)).
- **Le texte du roman n'est modifié que par son auteur**, depuis la vue Lecture. Lantern ne réécrit jamais le roman de lui-même.
- Les images déposées restent en local (`books/<livre>/images/`) et ne sont pas versionnées.

## Organisation du dépôt

| Dossier | Contenu |
| --- | --- |
| `books/livre/` | Le roman (`livre.txt`), sa licence (`LICENSE.md`), sa bible (`bible/`) et son storyboard (`storyboard.json`) |
| `src/client/` | L'interface (React) |
| `src/server/` | Le serveur local qui lit et écrit les fichiers des livres |
| `src/desktop/` | La version application de bureau (Electron) |
| `docs/` | Notes de conception |

Ajout d'un livre : créer `books/<nom>/` avec un fichier `book.json` (titre, fichier texte) et le texte, puis choisir sa licence dans l'application.

## Documents

- [Document de cadrage](https://claude.ai/artifact/G8AU52nRAeS1BYExwsi77h)
- [Phase 0 : test de cohérence des personnages](docs/phase-0.md)
