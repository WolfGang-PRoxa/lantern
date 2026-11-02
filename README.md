# Lantern

Lantern transforme un roman en pré-production de film : on lit le texte, on le découpe en scènes et en plans, on construit la bible des personnages, puis on trie les images générées pour chaque plan. Plus tard, les plans s'exporteront vers un modèle vidéo.

Le premier livre travaillé est *Livre*, le roman de Romain.

## Lancer Lantern sur ton PC (Windows)

Une seule fois : installer [Node.js](https://nodejs.org) (version LTS).

Ensuite, deux façons de lancer :

- **Dans ton navigateur** : double-clic sur `Lantern.bat`. Lantern s'ouvre sur http://localhost:4317. Laisse la fenêtre noire ouverte tant que tu travailles.
- **Comme une application** : double-clic sur `Lantern (application).bat`. Lantern s'ouvre dans sa propre fenêtre.

Le premier lancement installe ce qu'il faut (une à deux minutes).

En ligne de commande, ou sur Mac et Linux : `npm install` une fois, puis `npm start` (navigateur) ou `npm run desktop` (application).

## Ce que fait la version actuelle (0.1)

| Vue | Ce que tu peux faire |
| --- | --- |
| Lecture | Lire le roman chapitre par chapitre, voir les scènes et les plans à côté du texte, **modifier le texte** et l'enregistrer |
| Storyboard | Voir tous les plans, copier leur prompt complet, déposer les images générées, les marquer favorite, gardée ou rejetée, noter la réalisation |
| Bible | Lire les fiches personnages, créatures et le style visuel, copier les prompts des planches de référence |

La génération d'images directement depuis Lantern viendra quand le service en ligne sera choisi. En attendant : copie le prompt, génère l'image dans ton service, puis glisse-la sur le plan.

## Règles du projet

- **Le texte du roman n'est modifié que par son auteur**, dans la vue Lecture. Lantern ne réécrit jamais le roman de lui-même.
- Les images déposées restent sur ton PC (`books/<livre>/images/`) et ne sont pas envoyées sur GitHub.

## Organisation du dépôt

| Dossier | Contenu |
| --- | --- |
| `books/livre/` | Le roman (`livre.txt`), sa bible (`bible/`) et son storyboard (`storyboard.json`) |
| `src/client/` | L'interface (React) |
| `src/server/` | Le serveur local qui lit et écrit les fichiers des livres |
| `src/desktop/` | La version application de bureau (Electron) |
| `docs/` | Notes de conception |

Pour ajouter un livre : créer `books/<nom>/` avec un `book.json` (titre, fichier texte) et le texte.

## Documents

- [Document de cadrage](https://claude.ai/artifact/G8AU52nRAeS1BYExwsi77h)
- [Phase 0 : test de cohérence des personnages](docs/phase-0.md)
