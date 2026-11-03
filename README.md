# Lantern

Lantern transforme un roman en pré-production de film : lecture du texte, découpage en scènes et en plans, bible des personnages, puis tri des images générées pour chaque plan. À terme, les plans pourront être exportés vers un modèle de génération vidéo.

Le premier livre travaillé est *Livre*.

## Installation (Windows)

L'installeur copie Lantern dans `%LOCALAPPDATA%\Programs\Lantern`, crée les raccourcis « Lantern » sur le Bureau et dans le menu Démarrer, et propose le lancement au démarrage de Windows. Lantern apparaît ensuite dans les applications installées de Windows, d'où il se désinstalle.

1. Télécharger `Lantern-Setup-<version>.exe` depuis la page [Releases](https://github.com/WolfGang-PRoxa/lantern/releases) du dépôt (le dépôt est privé : être connecté à GitHub dans le navigateur), puis le lancer. L'exécutable n'est pas signé : si Windows affiche « Windows a protégé votre ordinateur », cliquer sur « Informations complémentaires », puis « Exécuter quand même ».
2. Pendant l'installation, une fenêtre de commande s'ouvre et installe Git et Node.js s'ils manquent (avec winget).
3. Une page GitHub s'ouvre ensuite dans le navigateur : se connecter si besoin, puis cliquer sur **Authorize** pour autoriser Git Credential Manager. L'installation continue toute seule.

Relancer l'installeur plus tard répare ou met à jour l'installation existante, sans toucher aux livres.

Sans l'exécutable, le dossier `installer/` du dépôt contient le même installeur en script : double-clic sur `Installer Lantern.bat`. Lancé depuis une ancienne copie de Lantern, ce script reprend aussi les images déposées sur les plans et signale les textes modifiés mais pas encore envoyés sur GitHub.

### Connexion à GitHub

Lantern utilise le compte GitHub connecté dans le navigateur, sans jeton à créer : Git Credential Manager (fourni avec Git pour Windows) ouvre la page d'autorisation de GitHub, puis Windows garde l'accès dans son Gestionnaire d'identifiants, jamais dans le dépôt. Cette connexion sert aux mises à jour et au bouton « Commit et push ». Elle se refait ou se change depuis Lantern, Paramètres › Compte GitHub.

### Mises à jour

À chaque lancement, Lantern récupère la dernière version publiée sur GitHub (branche `main`), réinstalle ses composants si besoin, puis s'ouvre. Hors connexion, la version installée s'ouvre directement. Les modifications de livres faites sur le PC sont conservées ; si une mise à jour touche un fichier aussi modifié sur le PC, elle attend que ce fichier soit envoyé avec « Commit et push ».

### Paramètres

Le bouton ⚙ en haut à droite ouvre les paramètres propres au PC :

| Réglage | Effet |
| --- | --- |
| Mettre à jour Lantern à chaque lancement | Active ou coupe la mise à jour automatique ; le bouton « Rechercher une mise à jour » la fait à la demande |
| Lancer Lantern au démarrage de Windows | Ouvre Lantern à l'ouverture de la session |
| Compte GitHub | Connexion par le navigateur, changement de compte, déconnexion |

Les réglages sont enregistrés dans `%APPDATA%\Lantern\settings.json`.

### Désinstallation

Depuis les applications installées de Windows (Paramètres › Applications), entrée « Lantern ». La désinstallation supprime le dossier `%LOCALAPPDATA%\Programs\Lantern`, y compris les images déposées sur les plans (`books/<livre>/images/`), ainsi que les raccourcis et le démarrage avec Windows.

## Lancement sans installation

Prérequis : [Node.js](https://nodejs.org), version LTS.

- **Navigateur** : double-clic sur `Lantern.bat`. Lantern s'ouvre sur http://localhost:4317. La fenêtre de commande doit rester ouverte pendant l'utilisation.
- **Application** : double-clic sur `Lantern (application).bat`. Lantern s'ouvre dans sa propre fenêtre.

Le premier lancement installe les dépendances (une à deux minutes).

En ligne de commande, ou sous macOS et Linux : `npm install` une fois, puis `npm start` (navigateur) ou `npm run desktop` (application).

## Fonctionnalités (version 0.0.3)

| Vue | Fonctionnalités |
| --- | --- |
| Lecture | Lecture du roman chapitre par chapitre, scènes et plans affichés à côté du texte, modification et enregistrement du texte |
| Mode lecture | Bouton « Mode lecture » en haut (ou touche L) : le livre seul, en plein écran si voulu, avec des pages à tourner (voir ci-dessous) |
| Storyboard | Liste des plans, copie du prompt complet, dépôt des images générées, classement en favorite, gardée ou rejetée, notes de réalisation |
| Bible | Fiches des personnages, des créatures et du style visuel, copie des prompts des planches de référence |
| Paramètres | Mises à jour, démarrage avec Windows, compte GitHub |
| Commit et push | Bouton en haut à droite : liste des fichiers de données modifiés (livres uniquement), choix des fichiers, message de commit, puis envoi sur GitHub |

La génération d'images depuis Lantern n'est pas encore disponible. En attendant, le prompt d'un plan se copie, l'image se génère dans un service externe, puis se dépose sur le plan.

### Mode lecture

Le mode lecture masque tout sauf le livre et reprend là où la lecture s'était arrêtée (ou au début du chapitre ouvert dans Lecture). Le bouton **Aa** règle l'affichage ; les réglages et la position de lecture sont gardés sur le PC.

| Réglage | Choix |
| --- | --- |
| Affichage | Page (une page à la fois), Double page (livre ouvert, à partir d'une fenêtre assez large), Défilement (tout le livre en continu) |
| Thème | Papier, Sépia, Nuit, Lantern |
| Texte | Taille, police (Palatino, Georgia, sans empattement), interligne, marges, justification |
| Illustrations du storyboard | Affiche l'image favorite (ou gardée) de chaque plan au début de son passage |
| Animation des pages | Glissement lors du changement de page |

Tourner les pages : flèches du clavier, Espace, Page précédente / suivante, molette, clic sur le bord gauche ou droit de la page, ou glissement du doigt sur écran tactile. Un clic au centre affiche ou masque les barres, qui s'effacent aussi seules pendant la lecture. **Sommaire** mène à un chapitre, la barre du bas à n'importe quelle page. F passe en plein écran, Échap quitte le mode lecture.

## Envoi des modifications sur GitHub

Le bouton **Commit et push** sert aux données des livres (texte, bible, storyboard, licence, dans `books/`) : le code de Lantern n'est jamais envoyé par ce bouton. Il enregistre les fichiers modifiés dans un commit, récupère les changements déjà présents sur GitHub, puis envoie le tout sur la branche courante. Le nombre affiché sur le bouton indique les fichiers modifiés depuis le dernier commit.

Prérequis :

- [Git](https://git-scm.com/download/win) installé, et le dossier Lantern obtenu par `git clone` (une copie téléchargée en ZIP ne peut pas être envoyée) ;
- un accès à GitHub déjà configuré pour Git sur le PC (le gestionnaire d'identifiants de Git pour Windows ouvre une fenêtre de connexion au premier envoi) ;
- un nom et un e-mail Git ; s'ils manquent, Lantern les demande et les enregistre dans le dépôt.

Si les changements récupérés sur GitHub touchent les mêmes lignes que les modifications locales, l'envoi est annulé : le commit reste sur le PC et la fusion se fait à la main (`git pull`). Si le code de Lantern a été mis à jour par ces changements, Lantern demande à être relancé.

## Règles

- **Chaque livre a sa licence**, choisie depuis le badge à côté du titre dans l'application. Elle est enregistrée dans `book.json` et rédigée dans le fichier `LICENSE.md` du livre. *Livre* est sous licence **tous droits réservés** ([books/livre/LICENSE.md](books/livre/LICENSE.md)).
- **Le texte du roman n'est modifié que par son auteur**, depuis la vue Lecture. Lantern ne réécrit jamais le roman de lui-même.
- Les images déposées restent en local (`books/<livre>/images/`) et ne sont pas versionnées.

## Organisation du dépôt

| Dossier | Contenu |
| --- | --- |
| `books/livre/` | Le roman (`livre.txt`), sa licence (`LICENSE.md`), sa bible (`bible/`) et son storyboard (`storyboard.json`) |
| `src/client/` | L'interface (React) |
| `src/server/` | Le serveur local : lecture et écriture des livres, commits et push, mises à jour, paramètres |
| `src/desktop/` | La version application de bureau (Electron) et son icône |
| `installer/` | L'installeur Windows : `install.ps1` (étapes), `lantern.iss` (exécutable Inno Setup), `Installer Lantern.bat` (lancement du script) |
| `docs/releases/` | Notes de version |
| `docs/` | Notes de conception |

Ajout d'un livre : créer `books/<nom>/` avec un fichier `book.json` (titre, fichier texte) et le texte, puis choisir sa licence dans l'application.

## Documents

- [Document de cadrage](https://claude.ai/artifact/G8AU52nRAeS1BYExwsi77h)
- [Phase 0 : test de cohérence des personnages](docs/phase-0.md)
