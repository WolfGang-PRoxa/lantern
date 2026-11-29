-- Synchronisation des livres de Lantern

-- Un compte par compte GitHub (id : numéro du compte GitHub, qui ne change jamais, contrairement au login)
CREATE TABLE comptes (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL,
  cree TEXT NOT NULL,
  vu TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,  -- compteur des changements du compte
  quota INTEGER,                       -- octets ; null : QUOTA_DEFAUT
  bloque TEXT                          -- raison du blocage, ou null
);

-- PC connectés : la clé remise au PC n'est gardée que sous forme d'empreinte SHA-256
CREATE TABLE appareils (
  id TEXT PRIMARY KEY,
  compte INTEGER NOT NULL,
  nom TEXT NOT NULL,
  jeton TEXT NOT NULL UNIQUE,
  cree TEXT NOT NULL,
  vu TEXT NOT NULL
);
CREATE INDEX appareils_compte ON appareils (compte);

-- Codes de connexion à usage unique (5 minutes) : échangés par Lantern contre la clé du PC
CREATE TABLE connexions (
  code TEXT PRIMARY KEY,               -- empreinte du code
  nonce TEXT NOT NULL,
  jeton TEXT NOT NULL,
  compte INTEGER NOT NULL,
  appareil TEXT NOT NULL,
  expire TEXT NOT NULL
);

-- Fichiers des livres (chemin relatif au dossier des données : books/<livre>/…)
CREATE TABLE fichiers (
  compte INTEGER NOT NULL,
  chemin TEXT NOT NULL,
  empreinte TEXT,                      -- SHA-256 du contenu ; null : supprimé
  ancienne TEXT,                       -- dernière empreinte avant la suppression (corbeille)
  taille INTEGER NOT NULL,
  version INTEGER NOT NULL,
  modifie TEXT NOT NULL,
  appareil TEXT,
  PRIMARY KEY (compte, chemin)
);
CREATE INDEX fichiers_version ON fichiers (compte, version);

-- Contenus rangés dans R2 (c/<compte>/<empreinte>) ; orphelin : date depuis laquelle plus aucun fichier ne s'en sert
CREATE TABLE contenus (
  compte INTEGER NOT NULL,
  empreinte TEXT NOT NULL,
  taille INTEGER NOT NULL,
  orphelin TEXT,
  PRIMARY KEY (compte, empreinte)
);
CREATE INDEX contenus_orphelins ON contenus (orphelin);
