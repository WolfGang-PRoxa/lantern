[English](CHANGELOG.md)

# Historique des versions

Toutes les évolutions notables de Lantern sont consignées ici. Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et les versions suivent [Semantic Versioning](https://semver.org/lang/fr/).

## [Unreleased]

### Ajouts

- L'icône en PNG de 1024 px (`build/icon.png`), tirée de `build/icon.svg`. L'application garde son icône actuelle.

## [0.17.0] - 2026-12-22

Le choix de la fenêtre à l'ouverture, et les raccourcis clavier communs aux autres applications.

### Ajouts

- **Fenêtre au lancement**, dans Paramètres › Fenêtre : **Grande fenêtre** (agrandie sur l'écran principal) ou **Taille et position personnalisées**, à placer sur un plan des écrans à la souris, avec les flèches ou en valeurs exactes. Si l'écran choisi n'est plus branché, Lantern s'ouvre en grande fenêtre.
- **Garder Lantern dans la zone de notification quand sa fenêtre est fermée**, dans Paramètres › Fenêtre. Désactivé dans une nouvelle installation : fermer la fenêtre quitte Lantern. Activé dans une installation existante, qui continue comme avant.
- **Raccourcis clavier** : `Ctrl+,` ouvre les paramètres et revient, `F1` ouvre l'aide, `Ctrl+W` ferme la fenêtre, `Ctrl+=`, `Ctrl+-` et `Ctrl+0` changent la taille de l'interface. Paramètres › Aide les liste tous, avec un lien vers le guide d'utilisation.
- Les raccourcis du Bureau et du menu Démarrer peuvent être créés ou réparés depuis Paramètres › Fenêtre.
- Source vectorielle de l'icône (`build/icon.svg`).

### Améliorations

- Lantern s'ouvre maintenant en grande fenêtre par défaut, au lieu de 1440 × 900 au milieu de l'écran.
- L'icône de la zone de notification n'apparaît que si elle sert : option ci-dessus, ou lancement avec Windows.

### Corrections

- Le texte tapé dans la dernière seconde avant de quitter est enregistré et envoyé avant la fermeture de Lantern.

## [0.16.1] - 2026-12-22

Des menus déroulants arrondis et un engrenage classique pour les paramètres.

### Améliorations

- **Les menus déroulants** ont une liste arrondie aux couleurs de l'interface, exactement de la largeur de leur case, avec la flèche à distance régulière du bord. Échap ferme la liste sans fermer la fenêtre de dialogue qui la contient.
- Le bouton des paramètres montre un engrenage classique, dessiné comme les autres icônes.

### Corrections

- Dans une petite fenêtre, la barre du haut passe sur deux lignes au lieu de superposer ses boutons quand il y a plusieurs livres, et les deux boutons de connexion ne dépassent plus de leur carte.

## [0.16.0] - 2026-12-22

Une interface claire, et un thème qui suit Windows.

### Ajouts

- **Thème de l'interface** : **Selon Windows**, **Clair** ou **Sombre**, dans Paramètres › Général › Thème. Selon Windows, le choix d'une nouvelle installation, suit le mode clair ou sombre de Windows sans relancer Lantern. Une installation existante reste sombre tant qu'un autre thème n'est pas choisi. Le mode lecture garde ses propres thèmes.
- Une version claire de toute l'interface, façon papier chaud : fond crème, panneaux blancs, texte ardoise et ambre plus foncé.
- Tests du thème : contraste lisible (WCAG AA) dans les deux thèmes, choix du thème dans la vraie fenêtre, et tests de mise en page lancés en clair et en sombre.

### Améliorations

- La barre de titre de la fenêtre, la fenêtre de démarrage et la page affichée après la connexion suivent le thème choisi.
- Les deux boutons du choix de la langue au premier lancement ont la même apparence que le reste de l'interface.

## [0.15.1] - 2026-12-13

Des paramètres et des colonnes latérales qui s'adaptent à la fenêtre, de la petite fenêtre au grand écran.

### Améliorations

- **Les paramètres s'adaptent à la fenêtre** : les cartes se répartissent en autant de colonnes que la largeur le permet (deux dans une petite fenêtre, trois ou plus sur un grand écran) au lieu d'une colonne étroite centrée ; les boutons passent sous leur texte quand la place manque.
- Les colonnes latérales d'Édition (chapitres, scènes du chapitre) et de la Bible (liste des fiches) s'élargissent avec la fenêtre, avec à peu près la même largeur qu'avant vers 1440 px.

### Ajouts

- Tests de mise en page dans la vraie fenêtre (`npm run test:layout`, Electron + Playwright) : chaque écran à 960, 1100, 1600 et 2560 px, sans défilement horizontal, avec un contenu sur toute la largeur et des colonnes latérales qui grandissent ; lancés par la CI sous xvfb.

## [0.15.0] - 2026-12-12

L'interface en anglais par défaut, le français toujours proposé.

### Ajouts

- **Langue de l'interface** : anglais ou français. Une nouvelle installation la demande au premier lancement, la langue du système étant présélectionnée ; elle se change dans Paramètres › Général › Langue et s'applique aussitôt à la fenêtre, au menu de la zone de notification, aux messages de mise à jour, à l'écran de démarrage et au journal d'erreurs. Un Lantern installé avant la 0.15 reste en français sans rien demander.
- Les titres de chapitre anglais (« Chapter 3 ») sont reconnus comme les titres français. Un nouveau livre prend la langue de l'interface, qui fixe le mot des nouveaux chapitres (« Chapitre 2 » ou « Chapter 2 ») ; le texte des livres n'est jamais traduit.

### Améliorations

- Les dates et les tailles suivent la langue de l'interface (format britannique en anglais). Les Nouveautés lisent `CHANGELOG.md` en anglais, `CHANGELOG.fr.md` en français.
- Le service de synchronisation (1.2.0) parle anglais : page d'accueil et règles de confidentialité en anglais, avec une version française sur `/fr` et `/fr/privacy` ; pages de connexion et messages d'erreur en anglais. Lantern affiche les erreurs de synchronisation dans la langue de l'interface.
- Les textes de l'interface passent dans `src/locales/en.json` et `src/locales/fr.json`, partagés par la fenêtre, le serveur local et l'appli de bureau.

## [0.14.0] - 2026-12-06

Un journal d'erreurs, des messages d'erreur compréhensibles et un moyen de signaler un problème.

### Ajouts

- **Journal d'erreurs** `%APPDATA%\Lantern\logs\lantern.log` : date, niveau, version et message, environ 1 Mo × 3 fichiers en rotation ; `journal.json` garde les 100 dernières entrées. Y sont notées les erreurs non prévues (application, serveur local, fenêtre), les synchronisations et mises à jour en échec, et chaque lancement. Clés, jetons, codes, adresses e-mail et nom du compte Windows sont masqués.
- **Messages d'erreur compréhensibles** : ce qui s'est passé et quoi faire, avec « Copier les détails » et « Ouvrir le journal ». Une erreur d'affichage montre une page de secours avec « Recharger » au lieu d'une fenêtre vide.
- **Paramètres › Aide** : « Signaler un problème » copie la version, le système et la fin du journal, puis ouvre une nouvelle issue sur GitHub ; « Ouvrir le journal ».

### Améliorations

- Le dépôt ne contient plus aucun livre : les livres vivent dans le dossier des données de chaque PC et sur le service de synchronisation.

## [0.13.0] - 2026-12-06

Une seule synchronisation des livres, le service de Lantern, avec un compte GitHub ou Google.

### Ajouts

- **Connexion avec Google** en plus de GitHub (Paramètres › Synchronisation des livres) : « Se connecter avec GitHub » ou « Se connecter avec Google ». Le service ne lit que l'identité du compte (adresse e-mail pour Google) et révoque aussitôt l'accès obtenu.
- **Comptes de connexion** : un même compte Lantern peut être joint par un compte GitHub et par un compte Google. « Ajouter un compte Google » (ou GitHub) le rattache depuis un PC connecté, « Retirer » en enlève un (jamais le dernier). Pas de fusion automatique par adresse e-mail.
- **Bouton « Soutenir »** (Buy Me a Coffee) en haut à droite. Seul le propriétaire peut le masquer (Paramètres › Soutien) : le compte GitHub WolfGang-PRoxa connecté au service de synchronisation, vérifié par le service ; le choix est gardé dans `%APPDATA%\WolfGang-PRoxa\soutien.json`, commun à toutes les applications de WolfGang-PRoxa du PC (`src/server/support.mjs`).

### Améliorations

- Les réglages « Avec un dossier Google Drive » et « Aucune » disparaissent : les livres passent toujours par le service de Lantern, et rien n'est envoyé tant que le PC n'est pas connecté. Au premier lancement, les livres d'un dossier Google Drive sont recopiés dans le dossier des données et vérifiés (l'ancienne version de ce PC est mise de côté dans `conflits\avant-google-drive-<date>\`) ; le dossier Google Drive n'est pas touché. Une notification l'explique.
- Nécessite la version 1.1.0 du service de synchronisation (`cloudflare/`) : table `identites`, connexion Google, page `/privacy`.
- Le code de Lantern passe sous licence MIT (`LICENSE`). Les livres gardent leur propre licence.

## [0.12.1] - 2026-12-05

### Corrections

- Passage depuis la version 0.11 : l'installeur ne pouvait pas renommer l'ancienne installation (« encore utilisée et n'a pas pu être renommée ») car, lancé depuis l'ancien Lantern par « Installer maintenant », il en héritait le dossier comme dossier courant. L'installeur quitte maintenant ce dossier avant le renommage, et Lantern le lance depuis son propre dossier.

## [0.12.0] - 2026-12-05

Lantern devient une application Windows ordinaire : un installeur construit avec electron-builder, et des mises à jour téléchargées en arrière-plan depuis les releases GitHub. Git et Node.js ne sont plus nécessaires sur le PC.

### Ajouts

- **Installeur Windows** (`Lantern-Setup-X.Y.Z.exe`, NSIS, electron-builder) : installation pour l'utilisateur sans droits administrateur, dans `%LOCALAPPDATA%\Programs\Lantern`, avec raccourcis sur le Bureau et dans le menu Démarrer. L'application arrive prête à l'emploi (interface déjà construite, pas de `npm install`).
- **Mises à jour avec electron-updater**, toutes les options actives par défaut (Paramètres › Mises à jour) : recherche 15 secondes après le lancement, puis toutes les 6 heures (1, 3, 6, 12 ou 24) et à la sortie de veille ; téléchargement en arrière-plan des seuls morceaux modifiés (`.blockmap`) ; installation à la fermeture de Lantern ; **Rechercher maintenant**, **Télécharger** (si le téléchargement en arrière-plan est coupé) et **Redémarrer pour installer**, aussi dans le menu de la zone de notification. Tant que le dépôt est privé, les releases sont lues avec le jeton GitHub que Git garde déjà sur le PC.
- **Nouveautés après une mise à jour** : une fenêtre affiche les sections de `CHANGELOG.fr.md` des versions installées depuis la dernière vue (désactivable dans Paramètres).
- **Ouvrir dans le navigateur** (icône de la zone de notification, Paramètres › Démarrage) : l'interface de l'application installée dans le navigateur habituel, sur le même serveur local.
- **Passage depuis la version 0.11 ou avant** : lancé depuis l'ancienne installation (copie Git), Lantern télécharge le nouvel installeur, vérifie son empreinte avec le `latest.yml` de la release et propose « Installer maintenant ». L'installeur ferme l'ancien Lantern, renomme son dossier en `Lantern-ancienne-installation`, retire l'entrée d'Inno Setup, son désinstalleur et le raccourci « Lantern (navigateur) » ; la nouvelle version supprime ensuite ce dossier et reporte le lancement avec Windows sur `Lantern.exe`. Les livres et les réglages ne bougent pas.
- Workflow de release sur le modèle de cv : construction et vérifications sans droit d'écriture, puis un job séparé publie la release en brouillon et ne la rend visible qu'une fois l'installeur, son `.blockmap` et `latest.yml` envoyés et vérifiés. « publish » décoché : l'installeur est seulement construit, pour essai.
- Tests : nouveautés entre deux versions (`test/changelog.test.mjs`), lecture de `latest.yml` et de l'identifiant Git (`test/desktop.test.mjs`).

### Améliorations

- Le lancement avec Windows démarre `Lantern.exe --autostart` (une copie de développement lance toujours Electron avec son dossier).
- La désinstallation (pas une mise à jour) retire le lancement avec Windows ; les livres et les réglages restent conservés.

### Suppressions

- L'installeur Inno Setup et son script (`installer/`), la mise à jour par Git (`src/server/update.mjs`, `src/server/finish-update.mjs`), `Lantern.bat` et `Lantern (application).bat`.
- Paramètres › « Compte GitHub pour les mises à jour » (connexion par Git Credential Manager) : les mises à jour ne passent plus par Git.

## [0.11.0] - 2026-11-29

Les livres ne passent plus par Git : le service de synchronisation de Lantern les fait passer d'un PC à l'autre, avec une connexion par le compte GitHub.

### Ajouts

- **Service de synchronisation de Lantern** (`cloudflare/`) : un Worker Cloudflare sur `lantern.romainpiau.dev`, avec R2 pour les fichiers et D1 pour les comptes, les appareils et l'index des fichiers. 1 Go par compte, corbeille de 30 jours, comptes blocables. Étapes de déploiement dans `cloudflare/README.fr.md`.
- **Connexion avec GitHub** pour la synchronisation des livres (Paramètres › Synchronisation des livres) : le navigateur ouvre la page de GitHub, Lantern ne lit que le nom du compte (aucun accès aux dépôts). Chaque PC connecté au même compte partage les mêmes livres. La clé du PC est gardée dans `%APPDATA%\Lantern\compte.json`, chiffrée par Windows dans l'application de bureau.
- **Synchronisation automatique** : chaque enregistrement part quelques secondes plus tard ; les changements des autres PC arrivent au lancement, toutes les cinq minutes, à la sortie de veille, ou avec « Synchroniser maintenant ». Avant de quitter, Lantern envoie les derniers changements (dix secondes au plus).
- **Conflits sans perte** : un fichier modifié sur deux PC à la fois garde la version de ce PC, et celle de l'autre PC est enregistrée dans `conflits\<date>\` du dossier des données, avec une notification et la liste dans Paramètres.
- **Corbeille** (Paramètres › Synchronisation des livres › Corbeille) : fichiers supprimés depuis moins de 30 jours, avec « Récupérer ».
- **PC connectés** (Paramètres) : liste des PC connectés au compte, « Déconnecter » pour chacun, espace utilisé.
- **État de la synchronisation** en haut à droite (« Synchronisé », « Synchronisation… », « Hors ligne », « Se connecter »…) ; un clic ouvre Paramètres.
- **« Marquer comme relu »** (Édition) : le texte actuel du livre devient la référence des repères de lignes ajoutées, modifiées ou retirées.
- Tests : moteur de synchronisation (`test/cloudsync.test.mjs`), de bout en bout contre un service local (`test/cloudsync-service.test.mjs`), reprise d'une copie Git (`test/datafolder.test.mjs`), relecture (`test/review.test.mjs`), outils du service (`cloudflare/test/`) ; l'intégration continue vérifie aussi `cloudflare/`.

### Améliorations

- **Reprise du dossier des données de la 0.10** : la copie Git des livres est gardée telle quelle (aucun fichier ne bouge) ; le texte de chaque livre au dernier commit devient sa référence de relecture, et le dossier caché `.git` est supprimé après la première synchronisation complète.
- **Édition marque les lignes changées depuis la dernière relecture** au lieu du dernier commit. La référence est gardée sur chaque PC (`.lantern\relecture\` dans le dossier des données) et n'est jamais synchronisée.
- Le réglage de synchronisation « Avec GitHub » devient « Avec le service de Lantern (compte GitHub) » ; Google Drive et « Aucune » restent.
- Paramètres › Compte GitHub devient « Compte GitHub pour les mises à jour » : Git Credential Manager ne sert plus qu'aux mises à jour de Lantern.

### Suppressions

- Le bouton **Commit et push**, sa fenêtre et les messages de commit proposés : les livres ne sont plus commités ni envoyés sur GitHub.
- Le recours qui lisait sur la branche de GitHub les images de plans absentes du PC.

## [0.10.0] - 2026-11-27

Les livres quittent le dossier Documents : le dossier des données est maintenant `%LOCALAPPDATA%\Lantern\donnees`.

### Améliorations

- **Nouveau dossier des données par défaut** : `%LOCALAPPDATA%\Lantern\donnees` (`~/.local/share/lantern/donnees` hors de Windows) au lieu de `Documents\Lantern`. Il contient la copie Git des livres (`books\`, `conflits\`, `.git`). Les réglages restent dans `%APPDATA%\Lantern` et l'application dans `%LOCALAPPDATA%\Programs\Lantern` ; la désinstallation conserve toujours les livres.
- **Déplacement automatique au premier lancement** : si aucun dossier n'a été choisi à la main dans Paramètres et que `Documents\Lantern` est la copie des livres de Lantern, elle est déplacée dans le nouveau dossier avec tout ce qui n'a pas encore été envoyé (commits, fichiers modifiés, `conflits\`), avec la même méthode qu'en 0.8 : renommée si possible, sinon copiée, vérifiée (même liste de fichiers, mêmes tailles), puis seulement supprimée. Si le déplacement échoue, rien n'est supprimé et Lantern continue avec `Documents\Lantern`, avec un message repris dans Paramètres. Un dossier choisi à la main n'est jamais déplacé.

### Ajouts

- **Ouvrir le dossier** (Paramètres › Dossier des livres) : ouvre le dossier des données dans l'Explorateur.
- Tests du déplacement hors de Documents (`test/datafolder.test.mjs`).

## [0.9.0] - 2026-11-25

Les chapitres se renomment librement, et des scènes s'ajoutent au découpage d'un chapitre depuis Édition.

### Ajouts

- **Renommer un chapitre** (Édition) : le bouton « Renommer » à côté du titre du chapitre, ou un double-clic sur ce titre, donne au chapitre le titre de son choix, « Chapitre 1 » compris. Seule la ligne de titre change : le texte du chapitre et les numéros de ligne du storyboard restent les mêmes. Un titre qui n'est pas un titre de chapitre habituel (« Prologue », « Chapitre 3 »…) est écrit sur une ligne qui commence par `# `.
- **Chapitres au titre libre** : toute ligne qui commence par `# ` commence un chapitre (`# Le départ`), dans Édition, dans le mode lecture et dans les fichiers importés.
- **Ajouter une scène** (Édition › Scènes du chapitre) : « + Ajouter une scène » ouvre un formulaire (titre, lieu, moment, première et dernière lignes, note). Un passage sélectionné dans le texte remplit les lignes ; la scène prend le numéro suivant (S41, S42…) et se range dans l'ordre du texte dans le storyboard. Ses plans s'ajoutent ensuite dans le storyboard.
- **Modifier ou supprimer une scène** : « Modifier » sur la scène ouverte change son titre, son lieu, son moment, ses lignes ou sa note, ou la supprime. Une scène dont les plans ont des images ne se supprime pas.
- Intégration continue (`.github/workflows/ci.yml`) : à chaque push et pull request, `npm run check` et `npm test`.
- Mise en forme avec Prettier et vérification avec ESLint (`npm run format`, `npm run lint`), réunies avec la vérification des types dans `npm run check`.
- Premiers tests automatiques (`npm test`, avec `node --test`), dont le renommage des chapitres et les résumés des messages de commit.
- `CHANGELOG.md` (anglais) et `CHANGELOG.fr.md` (français) regroupent les notes de toutes les versions.

### Améliorations

- **Message de commit proposé par « Commit et push »** : un chapitre renommé est désigné par son ancien nom (« texte (chapitre 1 renommé) », avec « renommé en « … » » dans le détail), même si son texte a aussi changé. Les scènes ajoutées, modifiées ou retirées sont nommées par leur numéro et leur titre, avec le chapitre où elles se trouvent et ce qui a changé (« storyboard (scène S41 ajoutée) »).
- Un nouveau chapitre est numéroté après le plus grand « Chapitre N », même si d'autres chapitres ont été renommés.
- Une scène sans lieu ni moment affiche ses lignes à la place ; une scène sans plan le signale dans le storyboard.
- `README.md` en anglais, traduit en français dans `README.fr.md`, avec des sections Développement et Licence.
- Les notes d'une release viennent de la section de sa version dans `CHANGELOG.md`.
- `package.json` déclare la licence (`UNLICENSED`, dépôt privé) et le nom affiché (`productName`).

### Suppressions

- Dossier `docs/releases/` (une note par version), remplacé par le CHANGELOG.

## [0.8.0] - 2026-11-21

Les livres quittent le dossier d'installation : ils sont rangés dans `Documents\Lantern`, et une désinstallation ou une réinstallation ne les efface plus.

### Ajouts

- **Paramètres › Dossier des livres** : affiche le dossier utilisé ; « Changer de dossier » y déplace les livres (copiés, vérifiés, puis supprimés de l'ancien dossier, sans doublon). Le chemin est enregistré dans `%APPDATA%\Lantern\settings.json`.

### Améliorations

- **Dossier des livres** : les livres de ce PC (textes, storyboard, images, bible, commits pas encore envoyés) vivent maintenant dans `Documents\Lantern`, en dehors de `%LOCALAPPDATA%\Programs\Lantern`. Ce dossier contient `books\` (les livres), `conflits\` (versions mises de côté lors d'un désaccord) et une copie Git cachée (`.git`).
- **Déplacement automatique au premier lancement** : l'ancienne copie (`.lantern-livres`, dans le dossier de l'installation) est recréée dans `Documents\Lantern` avec ses commits pas encore envoyés et ses fichiers pas encore enregistrés. La copie est vérifiée (même liste de fichiers, mêmes tailles, même dernier commit) avant que l'ancien emplacement soit supprimé. En cas d'échec, rien n'est supprimé : Lantern continue avec l'ancien emplacement et affiche un message, repris dans Paramètres.
- **Désinstallation** : seuls les fichiers de l'application sont supprimés. Le dossier des livres et les réglages sont conservés, et une réinstallation retrouve les livres. Le désinstalleur prévient si des livres sont encore à l'ancien emplacement.
- Le mode Google Drive ne change pas : il utilise toujours le dossier Google Drive choisi.

## [0.7.1] - 2026-11-20

Une fois lancée, Lantern reste ouverte en arrière-plan.

### Ajouts

- **Paramètres** : avertissement sur les conflits tranchés par Google Drive, affiché au choix de l'outil de synchronisation.

### Améliorations

- **Lantern reste ouverte en arrière-plan** : quel que soit le mode de lancement, fermer la fenêtre la cache seulement. L'icône Lantern reste dans la zone de notification : un clic rouvre la fenêtre, le menu (clic droit) propose « Ouvrir Lantern » et « Quitter Lantern ». L'application ne s'arrête que par « Quitter Lantern » ou le Gestionnaire des tâches.
- Démarrée avec Windows, Lantern s'ouvre toujours directement en arrière-plan, sans fenêtre.
- Une relance après mise à jour reste en arrière-plan si la fenêtre était cachée.

## [0.7.0] - 2026-11-20

Les livres peuvent aussi passer d'un PC à l'autre par un dossier Google Drive, au lieu de GitHub.

### Ajouts

- **Synchronisation par Google Drive** : Paramètres › Synchronisation des livres propose maintenant trois choix : « Avec GitHub » (comme en 0.6.0, par défaut), « Avec un dossier Google Drive » et « Aucune ».
- **Dossier Google Drive** : choisi avec « Parcourir… » ou en tapant son chemin ; les dossiers « Mon Drive » trouvés sur le PC sont proposés (par exemple `G:\Mon Drive\Lantern`). Choisir le même dossier sur chaque PC, avec Google Drive pour ordinateur installé et connecté.
- À l'activation, les livres de ce PC absents du dossier y sont copiés ; ceux qui y sont déjà (venus d'un autre PC) sont gardés tels quels. Rien n'est effacé de la copie GitHub.
- Quand Google Drive apporte des modifications d'un autre PC, Lantern recharge les livres (vérification toutes les dix secondes).

### Améliorations

- Dans le mode Google Drive, le bouton « Commit et push » est masqué. En revenant à GitHub, les livres du dossier Drive sont recopiés dans la copie Git : leurs changements apparaissent dans « Commit et push ».

## [0.6.0] - 2026-11-20

Les livres passent d'un PC à l'autre sans attendre une nouvelle version.

### Ajouts

- **Synchronisation des livres entre les PC** (Paramètres › Synchronisation des livres, activée par défaut) : ce qui est envoyé avec « Commit et push » sur un PC (texte, storyboard, images, bible, style…) arrive sur les autres au lancement de Lantern, puis toutes les cinq minutes, sans release. L'interface recharge les livres quand des modifications arrivent. Le code de Lantern, lui, ne change toujours qu'avec les releases.
- **Synchroniser maintenant** : bouton dans Paramètres, avec l'état de la dernière synchronisation.
- **Même passage modifié sur deux PC** : à l'envoi, la notification demande quelle version garder pour ce passage (« Garder celle de ce PC » ou « Garder celle de l'autre PC »). Tout le reste des deux côtés est conservé, et la version écartée reste dans l'historique Git.

### Améliorations

- **Rien n'est écrasé** : un fichier modifié sur ce PC et pas encore envoyé reste tel quel ; si un autre PC a changé ce même fichier, la synchronisation attend qu'il soit envoyé avec « Commit et push ».
- **Mise en place au premier lancement** : les livres passent dans une copie à part (`.lantern-livres`, dans le dossier de Lantern) qui suit GitHub. Les modifications de livres faites sur le PC et pas encore envoyées y sont reportées et fusionnées avec celles de GitHub ; elles apparaissent ensuite dans « Commit et push ». En cas de désaccord sur un même passage, la version de GitHub est gardée et celle du PC est mise de côté dans `.lantern-conflits/` (Paramètres le signale).
- Réglage désactivé : les livres des autres PC arrivent seulement lors d'un « Commit et push ».

## [0.5.0] - 2026-11-20

Les images des plans passent d'un PC à l'autre, et une image peut être supprimée pour de bon.

### Ajouts

- **Suppression définitive d'une image** : bouton 🗑 sur chaque image, avec confirmation. L'image sort du storyboard et son fichier est effacé (il reste retrouvable dans l'historique Git). Rejeter une image (✕) la garde et la masque seulement, comme avant.
- **Supprimer les images rejetées** : bouton dans la barre du storyboard, avec confirmation, pour effacer d'un coup toutes les images rejetées.
- **Retour en arrière sur le tri** : un second clic sur le statut actif (★, ✓ ou ✕) remet l'image « À trier ». Une image rejetée peut ainsi revenir.

### Améliorations

- **Images synchronisées entre les PC** : les images déposées sur les plans du storyboard (`books/<livre>/images/`) font maintenant partie des données du livre. Elles apparaissent dans « Commit et push » comme le texte ou le storyboard, et partent sur GitHub avec eux. Après la mise à jour, sur le PC où les images ont été déposées, ouvrir « Commit et push », garder les fichiers `images/…` cochés et envoyer : c'est ce qui les rend visibles sur les autres PC.
- **Images d'un autre PC affichées tout de suite** : une image envoyée depuis un autre PC mais pas encore arrivée sur celui-ci (elle arrive avec la prochaine version) est lue directement sur GitHub, sans rien modifier dans le dossier de Lantern.
- Le message de commit proposé compte les fichiers d'images ajoutés ou supprimés.

### Corrections

- Les images restaient sur le PC où elles avaient été déposées : un autre PC voyait l'emplacement des images sans pouvoir les afficher.

## [0.4.1] - 2026-11-20

Lancé au démarrage de Windows, Lantern s'ouvre désormais en arrière-plan.

### Ajouts

- **Icône de la zone de notification** : un clic ouvre la fenêtre ; le menu (clic droit) propose « Ouvrir Lantern » et « Quitter Lantern ». Relancer Lantern depuis son raccourci ouvre aussi la fenêtre.

### Améliorations

- **Démarrage avec Windows en arrière-plan** : quand le réglage « Lancer Lantern au démarrage de Windows » est actif, aucune fenêtre ne s'affiche à l'ouverture de la session. La recherche de mise à jour et le démarrage se font en silence, et une icône Lantern apparaît dans la zone de notification.
- Dans ce mode, fermer la fenêtre la remet en arrière-plan ; « Quitter Lantern » ferme l'application. Un lancement normal (raccourci) se comporte comme avant.
- Une relance après mise à jour reste en arrière-plan tant que la fenêtre n'a pas été ouverte.

## [0.4.0] - 2026-11-13

Passage à Electron 45, version maintenue du moteur de l'application de bureau.

### Améliorations

- **Electron 33 → 45** : Electron 33 n'était plus maintenu ; la version 45 apporte plus de deux ans de correctifs de sécurité de Chromium et d'Electron. `npm audit` ne signale plus aucune faille.
- Au premier lancement, Lantern se ferme, télécharge la nouvelle version d'Electron (une à deux minutes), puis se rouvre tout seul.

## [0.3.1] - 2026-11-13

Préparation du passage à une version récente d'Electron.

### Améliorations

- Le téléchargement d'Electron accepte le nouveau format de son outil de téléchargement (`@electron/get` 5).

### Corrections

- **Mises à jour** : quand une nouvelle version change la version d'Electron, l'installation des composants attend toujours la fermeture de la fenêtre, puis Lantern se relance tout seul. Auparavant, l'application de bureau pouvait tenter de remplacer Electron pendant qu'il tournait.

## [0.3.0] - 2026-11-13

Correctifs de sécurité issus de l'audit du 13 novembre 2026.

### Corrections

- **Bible et licence** : le Markdown est filtré avant affichage. Une fiche ou un titulaire de licence contenant du HTML ou un lien `javascript:` ne peut plus exécuter de code dans Lantern. Les liens d'une fiche s'ouvrent dans le navigateur habituel.
- **Application de bureau** : seuls les liens `https:`, `http:` et `mailto:` s'ouvrent à l'extérieur ; la fenêtre ne quitte plus l'interface de Lantern ; caméra, micro, position et notifications sont refusés (le presse-papiers et le plein écran restent permis).
- **Serveur local** : les requêtes qui n'arrivent pas sous le nom `localhost` ou `127.0.0.1` sont refusées, ainsi que les écritures venues d'un autre site (protection contre le « DNS rebinding »). Une politique de sécurité du contenu (CSP) interdit tout script extérieur ou en ligne.
- **Mises à jour** : seule une version dont le tag est sur la branche principale peut être installée, par l'application comme par l'installeur. Les composants s'installent sans exécuter les scripts des paquets npm.
- **Commit et push** : un fichier de code déplacé vers `books/` est désormais repéré par le garde-fou.
- Robustesse : décompression des documents Word et LibreOffice plafonnée, chemins du résumé de commit limités aux dossiers des livres, contrôles de forme sur la licence et le storyboard.

## [0.2.8] - 2026-11-04

Ajout de livres depuis l'application : import d'un fichier ou nouveau livre, avec une fiche à compléter librement.

### Ajouts

- **Ajouter un livre** : bouton **+** à côté du titre, en haut. Deux choix :
  - **Importer un fichier** : Word (`.docx`), LibreOffice (`.odt`), texte (`.txt`) ou Markdown (`.md`), à déposer ou à choisir. Le texte est repris mot pour mot, l'italique devient `*texte*`, et les lignes « Prologue », « Chapitre 1 »… deviennent les chapitres. Le titre et l'auteur du document sont proposés quand ils y figurent.
  - **Commencer un nouveau livre** : une page blanche avec un premier chapitre vide, ouverte aussitôt dans Édition.
- **Fiche du livre** : titre, auteur, genre, public visé, idée en une phrase, synopsis, univers, personnages principaux, thèmes, ton et notes. Aucun champ n'est obligatoire. La fiche se remplit à la création ou plus tard (bouton à côté du titre) et s'enregistre toute seule.
- **Ajouter un chapitre** dans Édition : ajoute un chapitre vide à la fin du livre. Un texte sans titre de chapitre forme un seul bloc « Texte ».
- Le nouveau livre s'envoie sur GitHub avec **Commit et push** (message proposé : « nouveau livre »). Sa licence se choisit depuis le badge à côté du titre.

## [0.2.7] - 2026-11-04

Storyboard du premier livre découpé jusqu'à la fin du chapitre 4, et nouveaux personnages dans la bible.

### Ajouts

- **Storyboard** : 33 nouvelles scènes et 163 plans pour les chapitres 2, 3, 4 et la première ligne du chapitre 5.
- **Bible** : 14 nouvelles fiches personnages, chacune avec ce que dit le livre, des propositions d'apparence à valider et le bloc à coller dans les prompts.

### Corrections

- Les numéros de ligne du storyboard du chapitre 1 sont recalés sur le texte actuel.

## [0.2.6] - 2026-11-03

Repères des modifications dans Édition, messages de commit plus parlants, envois qui ne sont plus à refaire après une mise à jour.

### Ajouts

- **Édition** : comme dans VS Code, les lignes ajoutées (vert), modifiées (bleu) ou retirées (triangle rouge) depuis le dernier commit sont marquées dans la marge et sur un bandeau à droite ; un clic sur le bandeau mène à la modification. Les chapitres modifiés depuis le dernier commit ont un trait bleu dans la liste.
- **Commit et push** : Ctrl+Entrée lance l'envoi.

### Améliorations

- **Commit et push** : le message proposé dit ce qui a changé (par exemple « Livre : texte (chapitres 1 et 2) · storyboard (notes) », avec le détail par chapitre en dessous).
- **Édition** : les outils sont dans une barre sur toute la largeur.

### Corrections

- **Commit et push après une mise à jour** : les envois déjà faits ne réapparaissent plus comme « à envoyer ». La mise à jour récupère maintenant aussi l'état de la branche sur GitHub (sans changer les fichiers du PC), et les commits d'une release ne sont plus comptés comme des commits du PC.
- **Édition** : le curseur de largeur du texte ne bouge plus pendant le réglage.

## [0.2.5] - 2026-11-03

Corrections d'affichage du mode lecture, largeur du texte réglable dans Édition.

### Ajouts

- **Édition** : un curseur règle la largeur du texte, donc les marges sur les côtés ; le réglage est gardé sur le PC (double-clic : largeur par défaut).

### Corrections

- **Mode lecture** : tous les paragraphes ont la même largeur, la même police et la même taille. Une partie d'entre eux prenait jusqu'ici un style de l'onglet Édition (largeur, police et taille fixes), en page comme en défilement.
- **Mode lecture** : le titre en haut de l'écran est centré.

## [0.2.4] - 2026-11-03

Correction de l'installation de l'application de bureau (electron.exe introuvable).

### Corrections

- **electron.exe introuvable** : avec les versions récentes de Node, le téléchargement d'Electron s'arrêtait après le premier fichier de l'archive sans signaler d'erreur. Lantern décompresse maintenant Electron lui-même (avec l'outil `tar` fourni par Windows), puis vérifie que `electron.exe` est bien présent. Relancer l'installeur répare une installation existante sans toucher aux livres.

## [0.2.3] - 2026-11-03

Envoi sur GitHub en arrière-plan, liens vers le texte plus fiables.

### Améliorations

- **Commit et push en arrière-plan** : la fenêtre se ferme dès le clic, l'envoi continue pendant que Lantern reste utilisable. Le bouton affiche « Envoi en cours… », puis une notification en bas à droite donne le résultat (ou l'erreur, avec « Réessayer »).
- **Liens des points relevés** : un passage déplacé loin de sa ligne d'origine, même dans un autre chapitre, est retrouvé ; un passage qui n'existe plus dans le texte (sans doute déjà corrigé) apparaît en pointillés gris dans la liste, et un clic ouvre la ligne indiquée et le signale clairement.

### Corrections

- **Liens des points relevés** : en arrivant dans Édition depuis un lien, la page défile bien jusqu'au passage (elle restait parfois en haut du chapitre).
- **Édition** : la page ne remonte plus d'un coup pendant la frappe.

## [0.2.2] - 2026-11-03

Enregistrement automatique du texte dans Édition.

### Améliorations

- **Édition** : le texte s'enregistre tout seul dans le fichier du livre, moins d'une seconde après la dernière frappe, et aussi en changeant d'onglet ou en ouvrant Commit et push. Il ne reste qu'à envoyer avec Commit et push. Un indicateur affiche « Enregistrement… », « Enregistré » ou l'échec éventuel.
- **Commit et push** : après un envoi, la fenêtre n'a plus qu'un seul bouton « Fermer ».

### Suppressions

- **Édition** : boutons « Enregistrer » et « Annuler », devenus inutiles.

## [0.2.1] - 2026-11-03

Les réglages d'affichage sont conservés d'un lancement à l'autre.

### Améliorations

- Fermer Lantern directement depuis le mode lecture reprend la lecture au même endroit au lancement suivant.

### Corrections

- **Réglages conservés sur le PC** : les réglages du mode lecture (affichage, thème, taille, police…), la position de lecture, l'onglet et le chapitre ouverts et les modifications non enregistrées de l'onglet Édition sont enregistrés dans `affichage.json` du dossier des paramètres (`%APPDATA%\Lantern`). L'application de bureau les perdait jusqu'ici à chaque lancement.

## [0.2.0] - 2026-11-03

Style visuel propre à chaque livre, onglet Édition toujours modifiable, barres de défilement retravaillées.

### Ajouts

- **Style du livre** (bouton dans le mode lecture) : pour chaque livre, l'apparence de ce qui entoure le texte, sans jamais toucher au texte du roman.
  - Ambiances prêtes à l'emploi : Nuit de lune, Parchemin, Forêt, Braises.
  - Couleurs du fond, de la page, du texte, des titres, de l'accent et des repères (titres courants, numéros de page).
  - Décor autour des pages : vignette, brume, grain, rayures ou image (assombrie, floutée au choix).
  - Cadre des pages, police des titres, ornement, lettrine.
  - Enregistré avec le livre (`book.json`, image dans `decor/`), envoyé avec Commit et push ; un interrupteur n'affiche que le thème de lecture.

### Améliorations

- **Édition** : le chapitre ouvert est toujours modifiable.
  - Numéros de ligne, début et étendue des scènes affichés à côté du texte.
  - Ctrl+S enregistre le chapitre ; « Annuler » revient au texte enregistré.
  - Les modifications non enregistrées sont gardées sur le PC en changeant de chapitre ou d'onglet (point orange dans la liste des chapitres).
  - La recherche (Ctrl+F) porte toujours sur tout le livre, modifications non enregistrées comprises.
- **Commit et push** : le bouton luit doucement tant que des changements attendent d'être envoyés, et sursaute à chaque nouveau changement.
- **Barres de défilement** fines et arrondies dans toute l'application, aux couleurs du thème dans le mode lecture.

### Suppressions

- **Édition** : bouton « Modifier le texte ».

## [0.1.0] - 2026-11-03

Mode lecture, recherche dans le texte, et mises à jour limitées aux versions publiées.

### Ajouts

- **Mode lecture** (bouton en haut, ou touche L) : le livre seul, en plein écran si voulu, avec des pages à tourner.
  - Affichage en page simple, en double page (la feuille tourne autour de la reliure) ou en défilement continu.
  - Thèmes Papier, Sépia, Nuit et Lantern ; taille, police, interligne, justification.
  - Largeur du texte réglable en page simple et en défilement : 60 % de l'écran par défaut, ou Auto pour toute la largeur.
  - Illustrations du storyboard (image favorite de chaque plan) placées dans le texte.
  - Sommaire, barre de progression, reprise à la dernière position de lecture.
- **Recherche** (Ctrl+F) dans Édition, dans l'éditeur de chapitre et dans le mode lecture, sans tenir compte des majuscules, des accents ni des variantes d'apostrophe.
- **Points relevés dans le texte** : chaque passage cité est un lien qui ouvre Édition sur la ligne et surligne le passage.

### Améliorations

- L'onglet « Lecture » s'appelle maintenant **Édition**.
- **Mises à jour** : Lantern ne s'installe plus que depuis les versions publiées (releases). Le code poussé sur `main` sans release n'arrive plus sur le PC.
- **Commit et push** : si GitHub a avancé, le commit est fusionné avec la branche sans récupérer de code sur le PC (Git 2.38 ou plus récent).

## [0.0.3] - 2026-11-02

Nouvelle icône de Lantern.

### Améliorations

- Icône de l'application (lanterne aux coins arrondis) : fenêtre, raccourcis, installeur, onglet du navigateur, barre du haut et écran de démarrage.

## [0.0.2] - 2026-11-02

Connexion à GitHub par le navigateur : plus de jeton à créer.

### Ajouts

- Connexion au compte GitHub par le navigateur (Git Credential Manager), dans l'installeur et dans Paramètres : se connecter, changer de compte, se déconnecter. Une installation 0.0.1 se met à jour toute seule au prochain lancement.

### Suppressions

- Le jeton GitHub n'est plus demandé.

## [0.0.1] - 2026-11-02

Première version installable de Lantern.

### Ajouts

- Installeur Windows (`Lantern-Setup-0.0.1.exe`) : installe Git et Node.js s'ils manquent, copie Lantern dans `%LOCALAPPDATA%\Programs\Lantern`, crée les raccourcis sur le Bureau et dans le menu Démarrer, et propose le lancement au démarrage de Windows. Lantern apparaît ensuite dans les applications installées de Windows, d'où il se désinstalle.
- Lecture du roman, storyboard (plans, prompts, tri des images générées) et bible des personnages.
- Licence par livre.
- Bouton « Commit et push » pour envoyer les données des livres sur GitHub.
- Mise à jour automatique à chaque lancement, depuis la branche `main`.
- Paramètres : mise à jour automatique, démarrage avec Windows, jeton GitHub.
