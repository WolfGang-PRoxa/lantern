-- Un compte, plusieurs façons de se connecter : un compte GitHub et un compte Google peuvent mener au même compte
-- du service. Les comptes existants gardent leur numéro (celui du compte GitHub) et reçoivent l'identité
-- « github:<numéro> » : aucun fichier ne bouge dans R2, aucun PC n'est déconnecté. Les comptes créés désormais
-- reçoivent un numéro négatif (-1, -2…), qui ne peut pas se confondre avec un numéro de compte GitHub.

CREATE TABLE identites (
  id TEXT PRIMARY KEY,                 -- « github:<numéro> » ou « google:<sub> » (ne changent jamais)
  compte INTEGER NOT NULL,
  nom TEXT NOT NULL,                   -- login GitHub ou adresse Google, pour l'affichage
  cree TEXT NOT NULL,
  vu TEXT NOT NULL
);
CREATE INDEX identites_compte ON identites (compte);

INSERT INTO identites (id, compte, nom, cree, vu) SELECT 'github:' || id, id, login, cree, vu FROM comptes;

-- Identité qui a servi à la connexion ; pour un ajout de compte (« Ajouter un compte Google… »), jeton et appareil
-- sont vides et l'identité n'est rattachée au compte qu'à l'échange du code, par le PC déjà connecté.
ALTER TABLE connexions ADD COLUMN identite TEXT;
ALTER TABLE connexions ADD COLUMN identite_nom TEXT;
