[English](README.md)

# Lantern

Lantern transforme un roman en pré-production de film : lecture du texte, découpage en scènes et en plans, bible des personnages, puis tri des images générées pour chaque plan. À terme, les plans pourront être exportés vers un modèle de génération vidéo.

## Installation (Windows)

L'installeur (`Lantern-Setup-<version>.exe`, construit avec electron-builder) installe Lantern pour l'utilisateur, sans droits administrateur, dans `%LOCALAPPDATA%\Programs\Lantern`, crée les raccourcis « Lantern » sur le Bureau et dans le menu Démarrer, puis ouvre Lantern. Il n'a besoin ni de Git ni de Node.js. Lantern apparaît ensuite dans les applications installées de Windows, d'où il se désinstalle.

1. Télécharger `Lantern-Setup-<version>.exe` depuis la page [Releases](https://github.com/WolfGang-PRoxa/lantern/releases) du dépôt (tant que le dépôt est privé : être connecté à GitHub dans le navigateur), puis le lancer. L'exécutable n'est pas signé : si Windows affiche « Windows a protégé votre ordinateur », cliquer sur « Informations complémentaires », puis « Exécuter quand même ».
2. Le lancement avec Windows s'active dans **Paramètres › Démarrage**.

Relancer l'installeur répare ou met à jour l'installation existante, sans toucher aux livres.

**Passage depuis la version 0.11 ou avant** (Lantern installé comme une copie Git du dépôt, installeur Inno Setup) : l'ancienne installation se met à jour en 0.12 comme d'habitude, puis la 0.12 télécharge le nouvel installeur (empreinte vérifiée avec le `latest.yml` de la release) et propose **Installer maintenant**. L'installeur ferme l'ancien Lantern, renomme son dossier en `Lantern-ancienne-installation` (rien n'est supprimé à ce moment), retire l'ancienne entrée des applications installées et le raccourci « Lantern (navigateur) », puis installe Lantern. Une fois lancée, la nouvelle version supprime `Lantern-ancienne-installation` et reporte le lancement avec Windows sur `Lantern.exe`. Les livres (`%LOCALAPPDATA%\Lantern\donnees`) et les réglages (`%APPDATA%\Lantern`) ne bougent pas. Si ce dossier contient encore des livres d'une version 0.7 ou plus ancienne (`.lantern-livres`), il est gardé. Une copie de développement ailleurs (`npm run desktop`) n'est jamais concernée.

### Langue

L'interface de Lantern est en anglais ou en français. Au premier lancement d'une nouvelle installation, Lantern demande laquelle utiliser, la langue du système étant présélectionnée ; elle se change à tout moment dans **Paramètres › Général › Langue** (enregistrée sous `language` dans `%APPDATA%\Lantern\settings.json`). Un Lantern installé avant la version 0.15 reste en français sans rien demander. Le texte des livres n'est jamais traduit ; un nouveau livre prend la langue de l'interface, qui fixe le mot des nouveaux chapitres (« Chapitre 2 » ou « Chapter 2 »), et les titres dans les deux langues sont reconnus. Les textes de l'interface sont dans `src/locales/en.json` (référence) et `src/locales/fr.json`.

### Thème

L'interface suit le mode clair ou sombre de Windows, ou reste claire ou sombre : **Paramètres › Général › Thème** (**Selon Windows**, **Clair**, **Sombre** ; enregistré sous `theme` dans `%APPDATA%\Lantern\settings.json`). Avec **Selon Windows**, le choix d'une nouvelle installation, Lantern change dès que Windows change de mode, barre de titre comprise. Un Lantern installé avant la version 0.16 reste sombre tant qu'un autre thème n'est pas choisi. Le mode lecture garde ses propres thèmes (voir « Mode lecture »). Les deux jeux de couleurs sont des variables au début de `src/client/styles.css`.

### Dossier des livres

Les livres de ce PC (textes, bible, storyboard, images déposées sur les plans) ne sont pas rangés avec l'application mais dans le **dossier des données**, `%LOCALAPPDATA%\Lantern\donnees` par défaut (à côté de l'application, `%LOCALAPPDATA%\Programs\Lantern`, mais en dehors ; les réglages restent dans `%APPDATA%\Lantern`) :

| Emplacement                            | Contenu                                                                                                               |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `<dossier des données>\books\<livre>\` | Les livres                                                                                                            |
| `<dossier des données>\conflits\`      | Versions mises de côté quand un fichier a été modifié sur deux PC à la fois (voir « Synchronisation des livres »)     |
| `<dossier des données>\.lantern\`      | Marque du dossier, état de la synchronisation et références de relecture de ce PC (dossier caché, jamais synchronisé) |

Une désinstallation ou une réinstallation de Lantern ne touche donc pas aux livres. **Paramètres › Dossier des livres › Ouvrir le dossier** l'ouvre dans l'Explorateur. Le dossier se change dans **Paramètres › Dossier des livres** : les livres y sont déplacés (copiés, vérifiés, puis supprimés de l'ancien dossier ; rien ne reste en double). Le nouveau dossier doit être vide ou ne pas encore exister. Le chemin choisi est enregistré dans `%APPDATA%\Lantern\settings.json` (clé `dataFolder`).

Jusqu'à la version 0.7, les livres étaient dans le dossier de l'installation (`.lantern-livres`). Au premier lancement de la version 0.8, Lantern les déplace dans le dossier des données avec tout ce qui n'a pas encore été envoyé sur GitHub (commits et fichiers modifiés), vérifie la copie (même liste de fichiers, mêmes tailles, même dernier commit), puis seulement supprime l'ancien emplacement. Si le déplacement échoue (dossier des données déjà occupé par autre chose, par exemple), rien n'est supprimé : Lantern continue avec l'ancien emplacement et affiche le problème, aussi dans Paramètres, où un autre dossier peut être choisi.

Les versions 0.8 et 0.9 rangeaient le dossier des données dans `Documents\Lantern`. Au premier lancement de la version 0.10, si aucun dossier n'a été choisi à la main dans Paramètres et que `Documents\Lantern` est la copie des livres de Lantern, Lantern la déplace dans `%LOCALAPPDATA%\Lantern\donnees` avec tout ce qui n'a pas encore été envoyé (commits, fichiers modifiés, `conflits\`) : renommée d'un coup quand c'est possible, sinon copiée, vérifiée (même liste de fichiers, mêmes tailles), puis seulement supprimée. Si le déplacement échoue, rien n'est supprimé et Lantern continue avec `Documents\Lantern`. Un dossier choisi à la main dans Paramètres, même `Documents\Lantern`, n'est jamais déplacé.

Jusqu'à la version 0.10, le dossier des données était une copie Git des livres, envoyée avec « Commit et push ». Au premier lancement de la version 0.11, Lantern la reprend telle quelle : aucun fichier ne bouge, le texte de chaque livre au dernier commit devient sa référence de relecture (voir « Édition »), et le dossier caché `.git` est supprimé après la première synchronisation complète avec le service de Lantern.

### Connexion à GitHub

**Synchronisation des livres** (Paramètres › Synchronisation des livres) : « Se connecter avec GitHub » ou « Se connecter avec Google » ouvre la page de connexion dans le navigateur ; Lantern n'y demande que l'identité du compte (nom GitHub ou adresse e-mail Google), sans aucun accès aux dépôts, aux e-mails ni aux fichiers. Chaque PC connecté au même compte partage les mêmes livres. La clé du PC est gardée dans `%APPDATA%\Lantern\compte.json`, chiffrée par Windows pour la session de l'utilisateur.

### Mises à jour

Lantern installé cherche une nouvelle version dans la page Releases du dépôt (electron-updater lit le `latest.yml` de la dernière release) : 15 secondes après le lancement, puis toutes les 6 heures (réglable) et à la sortie de veille. Une version trouvée est téléchargée en arrière-plan, seulement les morceaux modifiés de l'application (téléchargement différentiel, fichier `.blockmap`), puis installée à la fermeture de Lantern, ou tout de suite avec **Redémarrer pour installer** (Paramètres, ou icône de la zone de notification). Après une mise à jour, Lantern affiche les nouveautés de la version (tirées de `CHANGELOG.fr.md`). Le code poussé sur `main` sans release n'est jamais installé. Les livres ne font pas partie des mises à jour : ils vivent dans le dossier des données et passent d'un PC à l'autre par la synchronisation.

Tant que le dépôt est privé, le jeton GitHub que Git garde déjà sur le PC (Git Credential Manager) sert à lire les releases ; sans lui, les mises à jour ne trouvent aucune version. Une fois le dépôt public, aucun jeton n'est nécessaire.

### Paramètres

Le bouton en forme d'engrenage, en haut à droite, ouvre les paramètres propres au PC :

| Réglage                                | Effet                                                                                                                                                                                          |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Général                                | Langue de l'interface (anglais ou français), thème (Selon Windows, Clair, Sombre)                                                                                                              |
| Mises à jour                           | Recherche automatique et sa fréquence, téléchargement en arrière-plan, installation à la fermeture, nouveautés ; « Rechercher maintenant », « Redémarrer pour installer »                      |
| Lancer Lantern au démarrage de Windows | Démarre Lantern en arrière-plan à l'ouverture de la session ; « Ouvrir dans le navigateur » montre les mêmes livres dans le navigateur habituel                                                |
| Fenêtre                                | À l'ouverture : grande fenêtre, ou taille et position personnalisées ; garder Lantern dans la zone de notification quand sa fenêtre est fermée ; raccourcis du Bureau et du menu Démarrer      |
| Synchronisation des livres             | Par le service de Lantern, avec un compte GitHub ou Google (les deux peuvent mener au même compte) ; PC connectés, corbeille                                                                   |
| Dossier des livres                     | Dossier des données de ce PC (`%LOCALAPPDATA%\Lantern\donnees` par défaut) ; « Ouvrir le dossier » l'affiche, « Changer de dossier » y déplace les livres                                      |
| Aide                                   | Guide d'utilisation et raccourcis clavier ; « Signaler un problème » copie la version, le système et la fin du journal d'erreurs, puis ouvre une nouvelle issue GitHub ; « Ouvrir le journal » |

Les réglages sont enregistrés dans `%APPDATA%\Lantern\settings.json`.

### Raccourcis clavier

| Touches                      | Effet                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| `Ctrl+,`                     | Ouvrir les paramètres ; de nouveau, revenir à la vue d'avant                                   |
| `F1`                         | Ouvrir l'aide (Paramètres › Aide)                                                              |
| `Ctrl+F`                     | Rechercher dans le livre                                                                       |
| `L`, `Échap`                 | Ouvrir, quitter le mode lecture                                                                |
| Flèches, `Espace`, `F`       | En mode lecture : tourner les pages, plein écran                                               |
| `Ctrl+=`, `Ctrl+-`, `Ctrl+0` | Agrandir, réduire ou rétablir la taille de l'interface                                         |
| `Ctrl+W`                     | Fermer la fenêtre (quitte Lantern, ou le garde dans la zone de notification, selon le réglage) |

### Journal d'erreurs

Lantern note ses erreurs dans `%APPDATA%\Lantern\logs\lantern.log` : date, niveau (ERREUR, AVERTISSEMENT, INFO), version et message, environ 1 Mo par fichier, trois fichiers en rotation (`lantern.log`, `lantern.1.log`, `lantern.2.log`). `%APPDATA%\Lantern\journal.json` garde les 100 dernières entrées. Y sont notées les erreurs non prévues de l'application, du serveur local et de la fenêtre, les synchronisations et mises à jour en échec, et le début de chaque lancement. Clés, jetons, codes de connexion, adresses e-mail et nom du compte Windows sont masqués avant l'écriture (`src/server/journal.cjs`).

Quand quelque chose échoue, le message dit ce qui s'est passé et quoi faire ; « Copier les détails » copie le détail technique et « Ouvrir le journal » ouvre le journal. Pour signaler un problème : Paramètres › Aide › « Signaler un problème » (compte GitHub nécessaire ; relire le texte collé avant d'envoyer, l'issue est publique).

### Désinstallation

Depuis les applications installées de Windows (Paramètres › Applications), entrée « Lantern ». La désinstallation supprime les fichiers de l'application (`%LOCALAPPDATA%\Programs\Lantern`), les raccourcis et le démarrage avec Windows. Le dossier des livres (`%LOCALAPPDATA%\Lantern\donnees` par défaut) et les réglages (`%APPDATA%\Lantern`) sont conservés : après une réinstallation, Lantern retrouve les livres tels qu'ils étaient, y compris ce qui n'avait pas encore été synchronisé. Pour tout effacer, supprimer ensuite ces deux dossiers à la main.

## Lancement sans installation

Prérequis : [Node.js](https://nodejs.org), version LTS. `npm install` une fois, puis `npm run desktop` (application, Electron) ou `npm start` (navigateur, http://localhost:4317). Une copie lancée ainsi ne se met pas à jour toute seule : `git pull` apporte le code.

L'application installée s'ouvre aussi dans le navigateur : Paramètres › Démarrage › **Ouvrir dans le navigateur** (ou l'icône de la zone de notification, quand elle est affichée), sur le même serveur local que sa fenêtre.

## Fonctionnalités

| Vue                | Fonctionnalités                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Livres             | Bouton **+** à côté du titre : importer un fichier (Word `.docx`, LibreOffice `.odt`, texte `.txt`, Markdown `.md`) ou commencer un nouveau livre. Le texte importé est repris mot pour mot (l'italique devient `*texte*`) et les lignes « Prologue », « Chapitre 1 »… ou « # Un titre » deviennent les chapitres. Une fiche (titre, auteur, genre, public, idée en une phrase, synopsis, univers, personnages, thèmes, ton, notes) se remplit à la création ou plus tard avec le bouton à côté du titre ; aucun champ n'est obligatoire et elle s'enregistre toute seule (`details` dans `book.json`). Le menu en haut passe d'un livre à l'autre                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Édition            | Texte du roman chapitre par chapitre, toujours modifiable et enregistré automatiquement dans le fichier du livre peu après la dernière frappe, puis synchronisé avec les autres PC, avec les numéros de ligne, le début et l'étendue des scènes, et les plans affichés à côté ; recherche (Ctrl+F) dans tout le livre ; « + Ajouter un chapitre » ajoute un chapitre vide à la fin (un texte sans titre de chapitre forme un seul bloc « Texte », qui devient alors le chapitre 1) ; « Renommer » (ou un double-clic sur le titre) donne à un chapitre le titre de son choix, « Chapitre 1 » compris (seule sa ligne de titre change, écrite « # Titre » quand ce n'est pas un titre de chapitre habituel) ; « + Ajouter une scène » ajoute une scène au découpage du chapitre (titre, lieu, moment, première et dernière lignes, note ; un passage sélectionné dans le texte remplit les lignes), et « Modifier » sur une scène la change ou la supprime (une scène qui a des images ne se supprime pas). Si un enregistrement échoue, le brouillon du chapitre reste gardé sur le PC (point orange dans la liste des chapitres). Un curseur en haut règle la largeur du texte, donc des marges sur les côtés (double-clic : largeur par défaut). Comme dans VS Code, les lignes ajoutées (vert), modifiées (bleu) ou retirées (triangle rouge) depuis la dernière relecture sont marquées dans la marge et sur un bandeau à droite (un clic y mène) ; un trait bleu signale dans la liste les chapitres modifiés depuis la dernière relecture ; « Marquer comme relu » fait du texte actuel de tout le livre la nouvelle référence (gardée sur chaque PC, dans `.lantern\relecture\`) |
| Mode lecture       | Bouton « Mode lecture » en haut (ou touche L) : le livre seul, en plein écran si voulu, avec des pages à tourner (voir ci-dessous)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Storyboard         | Liste des plans, copie du prompt complet, dépôt des images générées, classement en favorite, gardée ou rejetée, notes de réalisation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Bible              | Fiches des personnages, des créatures et du style visuel, copie des prompts des planches de référence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Paramètres         | Mises à jour, synchronisation des livres (compte, PC connectés, corbeille), démarrage avec Windows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| État de la synchro | Indicateur en haut à droite (« Synchronisé », « Synchronisation… », « Hors ligne », « Se connecter »…), avec la dernière synchronisation en info-bulle ; un clic ouvre Paramètres                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

La génération d'images depuis Lantern n'est pas encore disponible. En attendant, le prompt d'un plan se copie, l'image se génère dans un service externe, puis se dépose sur le plan.

### Mode lecture

Le mode lecture masque tout sauf le livre et reprend là où la lecture s'était arrêtée (ou au début du chapitre ouvert dans Édition). Le bouton **Aa** règle l'affichage. Les réglages, la position de lecture, l'onglet et le chapitre ouverts ainsi que les modifications non enregistrées sont gardés sur le PC, dans `affichage.json` du dossier des paramètres (`%APPDATA%\Lantern` sous Windows), et retrouvés à chaque lancement.

| Réglage                     | Choix                                                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Affichage                   | Page (une page à la fois), Double page (livre ouvert, à partir d'une fenêtre assez large), Défilement (tout le livre en continu) |
| Thème                       | Papier, Sépia, Nuit, Lantern                                                                                                     |
| Texte                       | Taille, police (Palatino, Georgia, sans empattement), interligne, justification                                                  |
| Largeur du texte            | En Page et Défilement : part de la largeur de l'écran occupée par le texte (60 % par défaut), ou Auto pour toute la largeur      |
| Illustrations du storyboard | Affiche l'image favorite (ou gardée) de chaque plan au début de son passage                                                      |
| Animation des pages         | En double page, la feuille tourne autour de la reliure ; en page simple, la page glisse                                          |

### Style du livre

Le bouton **Style du livre** du mode lecture règle, pour chaque livre, l'apparence de ce qui entoure le texte. Le texte du roman lui-même n'est jamais modifié. Le style est enregistré avec le livre (`style` dans `book.json`, image de décor dans `decor/`) et se synchronise avec le livre ; chaque réglage laissé vide suit le thème de lecture choisi sur le PC, et un interrupteur permet de n'afficher que le thème de lecture.

| Réglage                | Choix                                                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Ambiance               | Nuit de lune, Parchemin, Forêt, Braises : point de départ, chaque réglage reste modifiable                            |
| Couleurs               | Fond autour des pages, page, texte, titres, accent (lettrines, ornements), repères (titres courants, numéros de page) |
| Décor autour des pages | Uni, vignette, brume, grain, rayures, ou une image (assombrie et floutée au choix)                                    |
| Cadre des pages        | Aucun, filet, double filet, coins                                                                                     |
| Titres                 | Police du texte, classique, capitales, moderne                                                                        |
| Ornement               | Signe de la page de titre et de la fin du livre (❦, ❧, ✦, ⁂, ◆, ☾ ou aucun)                                           |
| Lettrine               | Grande initiale au début de chaque chapitre, ou non                                                                   |

Tourner les pages : flèches du clavier, Espace, Page précédente / suivante, molette, clic sur le bord gauche ou droit de la page, ou glissement du doigt sur écran tactile. Un clic au centre affiche ou masque les barres, qui s'effacent aussi seules pendant la lecture. **Sommaire** mène à un chapitre, la barre du bas à n'importe quelle page, **Rechercher** (Ctrl+F) à chaque occurrence d'un mot dans le livre. F passe en plein écran, Échap quitte le mode lecture.

### Recherche

Ctrl+F ouvre la recherche dans Édition et dans le mode lecture, sur tout le livre (dans Édition, les modifications non enregistrées comprises). Elle ne tient compte ni des majuscules, ni des accents, ni des variantes d'apostrophe. Entrée passe au résultat suivant, Maj+Entrée au précédent, Échap ferme la barre.

### Points relevés dans le texte

Les remarques du storyboard (`remarks` dans `storyboard.json`) peuvent pointer vers le texte : `[texte affiché](L15)` ouvre Édition à la ligne 15 et surligne « texte affiché » ; `[texte affiché](L20 "passage")` surligne « passage ». Si des lignes ont été ajoutées ou retirées depuis, le passage est cherché dans les lignes voisines, puis dans tout le livre. Un passage qui n'existe plus (sans doute déjà corrigé) apparaît en pointillés gris dans la liste ; un clic ouvre alors la ligne indiquée et le signale.

## Synchronisation des livres

Réglage **Paramètres › Synchronisation des livres**. Les livres d'un PC vivent dans son dossier des données (`%LOCALAPPDATA%\Lantern\donnees` par défaut, voir « Dossier des livres »). Ils passent d'un PC à l'autre par le service de synchronisation de Lantern :

- **Connexion** avec un compte GitHub ou un compte Google, le même sur chaque PC. « Ajouter un compte Google » (ou GitHub) rattache l'autre sorte de compte au même compte Lantern : on peut ensuite se connecter avec l'un ou l'autre ; « Retirer » en enlève un (jamais le dernier). Pas de fusion automatique par adresse e-mail : un compte GitHub et un compte Google ne mènent aux mêmes livres que si on les a rattachés.
- **Fonctionnement** : une fois connecté, chaque enregistrement (texte, storyboard, images, bible, style…) part quelques secondes plus tard vers le service de synchronisation de Lantern (`lantern.romainpiau.dev`, un Worker Cloudflare, code dans `cloudflare/`), et les autres PC connectés au même compte le reçoivent au lancement de Lantern, toutes les cinq minutes, à la sortie de veille, ou avec « Synchroniser maintenant ». L'interface recharge alors les livres. Avant de quitter, Lantern envoie les derniers changements (dix secondes au plus). Le service garde 1 Go par compte.
  - Les fichiers passent un par un : seul ce qui a changé circule.
  - **Conflits** : si un même fichier a été modifié sur deux PC avant que l'un d'eux ait synchronisé, rien n'est perdu : la version de ce PC est gardée et envoyée, celle de l'autre PC est enregistrée dans le dossier `conflits\<date>\` du dossier des données, et Lantern le signale (notification, et liste dans Paramètres).
  - **Suppressions** : un fichier supprimé sur un PC l'est sur les autres ; un fichier modifié sur un PC et supprimé sur un autre est gardé. Les fichiers supprimés restent 30 jours dans la **corbeille** (Paramètres › Synchronisation des livres › Corbeille), d'où « Récupérer » les remet en place sur tous les PC.
  - **PC connectés** : Paramètres liste les PC connectés au compte ; « Déconnecter » en retire un (ses livres y restent, sans synchronisation). « Déconnecter ce PC » déconnecte ce PC.
- **Jusqu'à la version 0.12**, Paramètres proposait aussi « Avec un dossier Google Drive » et « Aucune ». Au premier lancement de la 0.13, les livres d'un dossier Google Drive sont recopiés dans le dossier des données (l'ancienne version de ce PC est mise de côté dans `conflits\avant-google-drive-<date>\`), puis envoyés au service à la connexion ; le dossier Google Drive n'est ni modifié ni supprimé. Sans connexion, rien n'est envoyé.

## Règles

- **Chaque livre a sa licence**, choisie depuis le badge à côté du titre dans l'application. Elle est enregistrée dans `book.json` et rédigée dans le fichier `LICENSE.md` du livre.
- **Le texte du roman n'est modifié que par son auteur**, depuis la vue Édition. Lantern ne réécrit jamais le roman de lui-même.
- Les images déposées sur les plans (`books/<livre>/images/`) font partie des données du livre : elles se synchronisent avec le reste du livre et apparaissent ainsi sur les autres PC. Une image peut être rejetée (masquée, mais gardée) ou supprimée définitivement (avec le service de Lantern, elle reste 30 jours dans la corbeille).

## Développement

Prérequis : [Node.js](https://nodejs.org) 22 (version utilisée par l'intégration continue) et Git.

```sh
npm ci                # installe les dépendances
npm run dev:server    # serveur local (port 4317), relancé à chaque modification
npm run dev           # interface avec rechargement à chaud (Vite), dans un second terminal
```

| Commande              | Effet                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------- |
| `npm start`           | Construit l'interface et ouvre Lantern dans le navigateur                                 |
| `npm run desktop`     | Construit l'interface et lance l'application de bureau (Electron)                         |
| `npm run serve`       | Lance le serveur local sans reconstruire l'interface                                      |
| `npm run build`       | Construit l'interface dans `dist/`                                                        |
| `npm run format`      | Met en forme tout le code avec Prettier                                                   |
| `npm run lint`        | Vérifie le code avec ESLint                                                               |
| `npm run typecheck`   | Vérifie les types TypeScript de l'interface                                               |
| `npm run check`       | Mise en forme (Prettier), ESLint et types : doit passer avant chaque push                 |
| `npm test`            | Lance les tests (`node --test`)                                                           |
| `npm run test:layout` | Tests de mise en page et du thème dans la vraie fenêtre (Electron), après `npm run build` |

À chaque push, l'intégration continue (`.github/workflows/ci.yml`) lance `npm run check` et `npm test`, et les tests de mise en page sous xvfb. Prettier ne touche pas au dossier `books/` : le texte des livres n'est jamais remis en forme.

### Publier une version

La version a une seule source, `version` dans `package.json` (format `X.Y.Z`). Pour publier : mettre à jour cette version, déplacer les entrées de `## [Unreleased]` vers une section `## [X.Y.Z] - AAAA-MM-JJ` dans `CHANGELOG.md` et `CHANGELOG.fr.md`, pousser sur `main`, puis lancer le workflow « Release » depuis `main` (onglet Actions, version `X.Y.Z`). Le workflow vérifie le code, construit `Lantern-Setup-X.Y.Z.exe`, son `.blockmap` et `latest.yml` (`npm run dist`, electron-builder) sans droit d'écriture, puis un job séparé crée la release `vX.Y.Z` en brouillon et la publie une fois les trois fichiers envoyés, avec pour notes la section de cette version dans `CHANGELOG.md`. « publish » décoché : l'installeur est seulement construit, en pièce jointe du workflow (essai sans release).

## Organisation du dépôt

| Dossier                           | Contenu                                                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `src/client/`                     | L'interface (React)                                                                                                                     |
| `src/server/`                     | Le serveur local : lecture et écriture des livres, synchronisation, paramètres, journal d'erreurs (`journal.cjs`)                       |
| `cloudflare/`                     | Le service de synchronisation de Lantern (Worker Cloudflare, D1, R2) : voir [cloudflare/README.fr.md](cloudflare/README.fr.md)          |
| `src/desktop/`                    | L'application de bureau (Electron) : fenêtre, zone de notification, mises à jour (`updater.cjs`), passage depuis la 0.11 (`bridge.cjs`) |
| `build/`                          | Ajouts à l'installeur Windows (`installer.nsh` : passage depuis l'ancienne installation, désinstallation)                               |
| `scripts/`                        | Scripts de maintenance (`release-notes.mjs` : notes de release tirées de `CHANGELOG.md`)                                                |
| `test/`, `test-ui/`               | Tests automatiques (`npm test`), tests de mise en page et du thème (`npm run test:layout`)                                              |
| `.github/workflows/`              | Intégration continue (`ci.yml`) et publication des versions (`release.yml`)                                                             |
| `CHANGELOG.md`, `CHANGELOG.fr.md` | Historique des versions (anglais, français)                                                                                             |
| `%LOCALAPPDATA%\Lantern\donnees\` | Sur chaque PC (hors dépôt et hors installation) : dossier des données, les livres synchronisés entre les PC de l’utilisateur            |

Ajout d'un livre : bouton **+** en haut de l'application, qui crée `books/<nom>/` dans le dossier des données avec `book.json` (titre, auteur, fiche, fichier texte) et le texte ; le nom du dossier reste le même si le titre change ensuite. La licence se choisit ensuite depuis le badge à côté du titre.

## Licence

Le code de Lantern est sous [licence MIT](LICENSE) (`"license": "MIT"` dans `package.json`). Les livres n'en font pas partie : chaque livre a sa propre licence (voir « Règles »).

## Documents

- [Document de cadrage](https://claude.ai/artifact/G8AU52nRAeS1BYExwsi77h)
