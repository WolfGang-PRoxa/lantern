// Licences proposées pour un livre, de la plus stricte à la plus ouverte.
// Le texte généré est un avis de licence ; il ne remplace pas un conseil juridique.
// Noms et résumés dans la langue de l'interface ; LICENSE.md est rédigé dans la langue du livre (book.json).
import i18n from './i18n.cjs';

const { t, isLanguage } = i18n;

// Identifiants enregistrés dans book.json : ils ne changent pas avec la langue.
const CC = ['by-nc-nd', 'by-nc-sa', 'by-nd', 'by-sa', 'by'];
const IDS = ['tous-droits-reserves', ...CC.map((code) => `cc-${code}-4.0`), 'domaine-public'];

function describe(id, lang) {
  const deed = lang === 'fr' ? 'fr' : 'en';
  if (id === 'tous-droits-reserves')
    return {
      id,
      name: t('license.allRights.name', null, lang),
      short: t('license.allRights.short', null, lang),
      url: '',
      summary: t('license.allRights.summary', null, lang),
    };
  if (id === 'domaine-public')
    return {
      id,
      name: t('license.cc0.name', null, lang),
      short: 'CC0',
      url: `https://creativecommons.org/publicdomain/zero/1.0/deed.${deed}`,
      summary: t('license.cc0.summary', null, lang),
    };
  const code = id.replace(/^cc-|-4\.0$/g, '');
  return {
    id,
    name: `Creative Commons ${t(`license.cc.${code}.name`, null, lang)} 4.0`,
    short: `CC ${code.toUpperCase()} 4.0`,
    url: `https://creativecommons.org/licenses/${code}/4.0/deed.${deed}`,
    summary: t(`license.cc.${code}.summary`, null, lang),
  };
}

/** Licences proposées, dans la langue de l'interface (ou `lang`). */
export const licenses = (lang = i18n.language()) => IDS.map((id) => describe(id, lang));

export const findLicense = (id, lang = i18n.language()) => (IDS.includes(id) ? describe(id, lang) : undefined);

// Le titulaire et le titre sont écrits tels quels dans LICENSE.md, mais sans balise HTML possible.
const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Texte de LICENSE.md, dans la langue du livre `bookLanguage` (français si elle n'est pas proposée). */
export function licenseText({ id, holder, year }, rawTitle, bookLanguage = 'fr') {
  const lic = findLicense(id);
  if (!lic) throw Object.assign(new Error(t('license.unknown', { id })), { status: 400 });
  const owner = typeof holder === 'string' ? escapeHtml(holder.trim()) : '';
  if (!owner) throw Object.assign(new Error(t('license.holderRequired')), { status: 400 });
  const lang = isLanguage(bookLanguage) ? bookLanguage : 'fr';
  const inBook = describe(id, lang);
  const vars = { title: escapeHtml(rawTitle), owner, year, name: inBook.name, short: inBook.short, url: inBook.url };
  vars.summary = inBook.summary;
  return t(lic.id === 'tous-droits-reserves' ? 'license.file.allRights' : 'license.file.open', vars, lang);
}
