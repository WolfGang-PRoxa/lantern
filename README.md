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

À chaque lancement, Lantern passe à la dernière version publiée sur GitHub (page Releases, tag `vX.Y.Z`), réinstalle ses composants si besoin, puis s'ouvre. Les commits poussés sur `main` sans release ne sont jamais installés : une version n'arrive sur le PC qu'une fois publiée. Hors connexion, la version installée s'ouvre directement. Les modifications de livres faites sur le PC sont conservées, et celles déjà envoyées ne sont pas proposées de nouveau à l'envoi ; si une mise à jour touche un fichier modifié sur le PC et pas encore enregistré, elle attend que ce fichier soit envoyé avec « Commit et push ».

### Paramètres

Le bouton ⚙ en haut à droite ouvre les paramètres propres au PC :

| Réglage | Effet |
| --- | --- |
| Mettre à jour Lantern à chaque lancement | Active ou coupe la mise à jour automatique ; le bouton « Rechercher une mise à jour » la fait à la demande |
| Lancer Lantern au démarrage de Windows | Ouvre Lantern à l'ouverture de la session |
| Compte GitHub | Connexion par le navigateur, changement de compte, déconnexion |

Les réglages sont enregistrés dans `%APPDATA%\Lantern\settings.json`.

### Désinstallation

Depuis les applications installées de Windows (Paramètres › Applications), entrée « Lantern ». La désinstallation supprime le dossier `%LOCALAPPDATA%\Programs\Lantern`, y compris les images déposées sur les plans qui n'ont pas encore été envoyées sur GitHub, ainsi que les raccourcis et le démarrage avec Windows.

## Lancement sans installation

Prérequis : [Node.js](https://nodejs.org), version LTS.

- **Navigateur** : double-clic sur `Lantern.bat`. Lantern s'ouvre sur http://localhost:4317. La fenêtre de commande doit rester ouverte pendant l'utilisation.
- **Application** : double-clic sur `Lantern (application).bat`. Lantern s'ouvre dans sa propre fenêtre.

Le premier lancement installe les dépendances (une à deux minutes).

En ligne de commande, ou sous macOS et Linux : `npm install` une fois, puis `npm start` (navigateur) ou `npm run desktop` (application).

## Fonctionnalités (version 0.2.8)

| Vue | Fonctionnalités |
| --- | --- |
| Livres | Bouton **+** à côté du titre : importer un fichier (Word `.docx`, LibreOffice `.odt`, texte `.txt`, Markdown `.md`) ou commencer un nouveau livre. Le texte importé est repris mot pour mot (l'italique devient `*texte*`) et les lignes « Prologue », « Chapitre 1 »… deviennent les chapitres. Une fiche (titre, auteur, genre, public, idée en une phrase, synopsis, univers, personnages, thèmes, ton, notes) se remplit à la création ou plus tard avec le bouton à côté du titre ; aucun champ n'est obligatoire et elle s'enregistre toute seule (`details` dans `book.json`). Le menu en haut passe d'un livre à l'autre |
| Édition | Texte du roman chapitre par chapitre, toujours modifiable et enregistré automatiquement dans le fichier du livre peu après la dernière frappe (il ne reste qu'à l'envoyer avec « Commit et push »), avec les numéros de ligne, le début et l'étendue des scènes, et les plans affichés à côté ; recherche (Ctrl+F) dans tout le livre ; « + Ajouter un chapitre » ajoute un chapitre vide à la fin (un texte sans titre de chapitre forme un seul bloc « Texte », qui devient alors le chapitre 1). Si un enregistrement échoue, le brouillon du chapitre reste gardé sur le PC (point orange dans la liste des chapitres). Un curseur en haut règle la largeur du texte, donc des marges sur les côtés (double-clic : largeur par défaut). Comme dans VS Code, les lignes ajoutées (vert), modifiées (bleu) ou retirées (triangle rouge) depuis le dernier commit sont marquées dans la marge et sur un bandeau à droite (un clic y mène) ; un trait bleu signale dans la liste les chapitres modifiés depuis le dernier commit |
| Mode lecture | Bouton « Mode lecture » en haut (ou touche L) : le livre seul, en plein écran si voulu, avec des pages à tourner (voir ci-dessous) |
| Storyboard | Liste des plans, copie du prompt complet, dépôt des images générées, classement en favorite, gardée ou rejetée, notes de réalisation |
| Bible | Fiches des personnages, des créatures et du style visuel, copie des prompts des planches de référence |
| Paramètres | Mises à jour, démarrage avec Windows, compte GitHub |
| Commit et push | Bouton en haut à droite : liste des fichiers de données modifiés (livres uniquement), choix des fichiers, message de commit proposé d'après ce qui a changé (chapitres retouchés et nombre de paragraphes, notes, prompts, tri des images, points relevés, fiches de la bible, style…), puis envoi sur GitHub. Le bouton luit doucement tant que des changements attendent d'être envoyés, et sursaute à chaque nouveau changement |

La génération d'images depuis Lantern n'est pas encore disponible. En attendant, le prompt d'un plan se copie, l'image se génère dans un service externe, puis se dépose sur le plan.

### Mode lecture

Le mode lecture masque tout sauf le livre et reprend là où la lecture s'était arrêtée (ou au début du chapitre ouvert dans Édition). Le bouton **Aa** règle l'affichage. Les réglages, la position de lecture, l'onglet et le chapitre ouverts ainsi que les modifications non enregistrées sont gardés sur le PC, dans `affichage.json` du dossier des paramètres (`%APPDATA%\Lantern` sous Windows), et retrouvés à chaque lancement.

| Réglage | Choix |
| --- | --- |
| Affichage | Page (une page à la fois), Double page (livre ouvert, à partir d'une fenêtre assez large), Défilement (tout le livre en continu) |
| Thème | Papier, Sépia, Nuit, Lantern |
| Texte | Taille, police (Palatino, Georgia, sans empattement), interligne, justification |
| Largeur du texte | En Page et Défilement : part de la largeur de l'écran occupée par le texte (60 % par défaut), ou Auto pour toute la largeur |
| Illustrations du storyboard | Affiche l'image favorite (ou gardée) de chaque plan au début de son passage |
| Animation des pages | En double page, la feuille tourne autour de la reliure ; en page simple, la page glisse |

### Style du livre

Le bouton **Style du livre** du mode lecture règle, pour chaque livre, l'apparence de ce qui entoure le texte. Le texte du roman lui-même n'est jamais modifié. Le style est enregistré avec le livre (`style` dans `book.json`, image de décor dans `decor/`) et s'envoie avec « Commit et push » ; chaque réglage laissé vide suit le thème de lecture choisi sur le PC, et un interrupteur permet de n'afficher que le thème de lecture.

| Réglage | Choix |
| --- | --- |
| Ambiance | Nuit de lune, Parchemin, Forêt, Braises : point de départ, chaque réglage reste modifiable |
| Couleurs | Fond autour des pages, page, texte, titres, accent (lettrines, ornements), repères (titres courants, numéros de page) |
| Décor autour des pages | Uni, vignette, brume, grain, rayures, ou une image (assombrie et floutée au choix) |
| Cadre des pages | Aucun, filet, double filet, coins |
| Titres | Police du texte, classique, capitales, moderne |
| Ornement | Signe de la page de titre et de la fin du livre (❦, ❧, ✦, ⁂, ◆, ☾ ou aucun) |
| Lettrine | Grande initiale au début de chaque chapitre, ou non |

Tourner les pages : flèches du clavier, Espace, Page précédente / suivante, molette, clic sur le bord gauche ou droit de la page, ou glissement du doigt sur écran tactile. Un clic au centre affiche ou masque les barres, qui s'effacent aussi seules pendant la lecture. **Sommaire** mène à un chapitre, la barre du bas à n'importe quelle page, **Rechercher** (Ctrl+F) à chaque occurrence d'un mot dans le livre. F passe en plein écran, Échap quitte le mode lecture.

### Recherche

Ctrl+F ouvre la recherche dans Édition et dans le mode lecture, sur tout le livre (dans Édition, les modifications non enregistrées comprises). Elle ne tient compte ni des majuscules, ni des accents, ni des variantes d'apostrophe. Entrée passe au résultat suivant, Maj+Entrée au précédent, Échap ferme la barre.

### Points relevés dans le texte

Les remarques du storyboard (`remarks` dans `storyboard.json`) peuvent pointer vers le texte : `[texte affiché](L15)` ouvre Édition à la ligne 15 et surligne « texte affiché » ; `[texte affiché](L20 "passage")` surligne « passage ». Si des lignes ont été ajoutées ou retirées depuis, le passage est cherché dans les lignes voisines, puis dans tout le livre. Un passage qui n'existe plus (sans doute déjà corrigé) apparaît en pointillés gris dans la liste ; un clic ouvre alors la ligne indiquée et le signale.

## Envoi des modifications sur GitHub

Le bouton **Commit et push** sert aux données des livres (texte, bible, storyboard, licence, style, dans `books/`) : le code de Lantern n'est jamais envoyé par ce bouton. Il enregistre les fichiers modifiés dans un commit, puis l'envoie sur la branche courante. Si la branche a avancé sur GitHub entre-temps, Git fusionne le commit avec elle sans modifier les fichiers du PC : le code installé reste celui de la dernière release, et les changements venus de GitHub (code ou données) arrivent avec la release suivante. Le nombre affiché sur le bouton indique les fichiers modifiés depuis le dernier commit. Une fois « Commit et push » lancé, la fenêtre se ferme : l'envoi se fait en arrière-plan (le bouton affiche « Envoi en cours… ») et Lantern reste utilisable ; une notification en bas à droite donne le résultat.

Prérequis :

- [Git](https://git-scm.com/download/win) installé, et le dossier Lantern obtenu par `git clone` (une copie téléchargée en ZIP ne peut pas être envoyée) ;
- un accès à GitHub déjà configuré pour Git sur le PC (le gestionnaire d'identifiants de Git pour Windows ouvre une fenêtre de connexion au premier envoi) ;
- un nom et un e-mail Git ; s'ils manquent, Lantern les demande et les enregistre dans le dépôt.

Si les changements présents sur GitHub touchent les mêmes lignes que les modifications locales, l'envoi est annulé : le commit reste sur le PC et la fusion se fait à la main. Cette fusion demande Git 2.38 ou plus récent.

## Règles

- **Chaque livre a sa licence**, choisie depuis le badge à côté du titre dans l'application. Elle est enregistrée dans `book.json` et rédigée dans le fichier `LICENSE.md` du livre. *Livre* est sous licence **tous droits réservés** ([books/livre/LICENSE.md](books/livre/LICENSE.md)).
- **Le texte du roman n'est modifié que par son auteur**, depuis la vue Édition. Lantern ne réécrit jamais le roman de lui-même.
- Les images déposées sur les plans (`books/<livre>/images/`) font partie des données du livre : elles partent sur GitHub avec « Commit et push » et apparaissent ainsi sur les autres PC. Une image peut être rejetée (masquée, mais gardée) ou supprimée définitivement (elle reste dans l'historique Git).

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

Ajout d'un livre : bouton **+** en haut de l'application, qui crée `books/<nom>/` avec `book.json` (titre, auteur, fiche, fichier texte) et le texte ; le nom du dossier reste le même si le titre change ensuite. La licence se choisit ensuite depuis le badge à côté du titre.

## Documents

- [Document de cadrage](https://claude.ai/artifact/G8AU52nRAeS1BYExwsi77h)
- [Phase 0 : test de cohérence des personnages](docs/phase-0.md)
