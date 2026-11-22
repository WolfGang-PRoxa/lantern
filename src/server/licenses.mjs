// Licences proposées pour un livre, de la plus stricte à la plus ouverte.
// Le texte généré est un avis de licence ; il ne remplace pas un conseil juridique.

const cc = (code, name, summary) => ({
  id: `cc-${code}-4.0`,
  name: `Creative Commons ${name} 4.0`,
  short: `CC ${code.toUpperCase()} 4.0`,
  url: `https://creativecommons.org/licenses/${code}/4.0/deed.fr`,
  summary,
});

export const LICENSES = [
  {
    id: 'tous-droits-reserves',
    name: 'Tous droits réservés',
    short: '© Tous droits réservés',
    url: '',
    summary:
      "Aucune utilisation sans l'autorisation écrite du titulaire des droits : ni reproduction, ni diffusion, ni adaptation, ni utilisation commerciale.",
  },
  cc(
    'by-nc-nd',
    'Attribution, Pas d’utilisation commerciale, Pas de modification',
    "Partage autorisé à l'identique, en citant l'auteur, sans usage commercial ni modification.",
  ),
  cc(
    'by-nc-sa',
    'Attribution, Pas d’utilisation commerciale, Partage dans les mêmes conditions',
    "Partage et adaptation autorisés en citant l'auteur, sans usage commercial, sous la même licence.",
  ),
  cc(
    'by-nd',
    'Attribution, Pas de modification',
    "Partage autorisé à l'identique en citant l'auteur, y compris commercialement.",
  ),
  cc(
    'by-sa',
    'Attribution, Partage dans les mêmes conditions',
    "Partage et adaptation autorisés en citant l'auteur, sous la même licence.",
  ),
  cc('by', 'Attribution', "Toute utilisation autorisée en citant l'auteur."),
  {
    id: 'domaine-public',
    name: 'Domaine public (CC0)',
    short: 'CC0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/deed.fr',
    summary: 'Aucune restriction.',
  },
];

export const findLicense = (id) => LICENSES.find((l) => l.id === id);

// Le titulaire et le titre sont écrits tels quels dans LICENSE.md, mais sans balise HTML possible.
const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export function licenseText({ id, holder, year }, rawTitle) {
  const lic = findLicense(id);
  if (!lic) throw Object.assign(new Error(`Licence inconnue : ${id}`), { status: 400 });
  const owner = typeof holder === 'string' ? escapeHtml(holder.trim()) : '';
  if (!owner) throw Object.assign(new Error('Le titulaire des droits est obligatoire'), { status: 400 });
  const title = escapeHtml(rawTitle);
  const notice = `© ${year} ${owner}`;

  if (lic.id === 'tous-droits-reserves') {
    return `# Licence : ${title}

${notice}. Tous droits réservés.

${owner} est le seul titulaire des droits d'auteur sur l'œuvre « ${title} » et sur les éléments qui en sont dérivés et réunis dans ce dossier : texte, bible des personnages, des lieux et des créatures, storyboard, descriptions, prompts et images.

Aucune partie de cette œuvre ne peut être reproduite, représentée, diffusée, adaptée, traduite, modifiée ou exploitée, en tout ou en partie, par quelque procédé que ce soit, sans l'autorisation écrite préalable de ${owner}. Cela inclut notamment l'adaptation audiovisuelle, l'utilisation commerciale et l'utilisation de l'œuvre pour entraîner, affiner ou alimenter des systèmes d'intelligence artificielle.

Toute représentation ou reproduction non autorisée constitue une contrefaçon sanctionnée par les articles L.335-2 et suivants du Code de la propriété intellectuelle.
`;
  }

  return `# Licence : ${title}

${notice}.

Cette œuvre et les éléments qui en sont dérivés dans ce dossier sont mis à disposition selon les termes de la licence ${lic.name} (${lic.short}).

${lic.summary}

Texte complet de la licence : ${lic.url}
`;
}
