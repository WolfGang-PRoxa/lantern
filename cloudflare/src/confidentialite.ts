// Page « Règles de confidentialité » du service, demandée par Google pour publier l'écran de consentement : en anglais
// sur GET /privacy (lien de l'écran de consentement), en français sur GET /fr/privacy. Elle décrit ce que fait réellement le service : la garder à jour quand il change.

const MISE_A_JOUR = '2026-12-06';
const DEPOT = 'https://github.com/WolfGang-PRoxa/lantern';
const CONTACT = `${DEPOT}/issues`;

const FR = `
<h1>Règles de confidentialité</h1>
<p class="discret">Service de synchronisation de Lantern (lantern.romainpiau.dev) · mise à jour le ${MISE_A_JOUR}</p>
<p>Lantern est une application de bureau gratuite et open source pour écrire et lire des livres (<a href="${DEPOT}">github.com/WolfGang-PRoxa/lantern</a>). Ce service ne sert qu'à une chose : retrouver vos livres sur chacun de vos ordinateurs, une fois connecté dans l'application.</p>
<h2>Ce qui est conservé</h2>
<ul>
<li><strong>Votre identité de connexion</strong> : l'identifiant de votre compte GitHub ou Google, et son nom (login GitHub ou adresse e-mail Google), pour reconnaître votre compte.</li>
<li><strong>Vos ordinateurs connectés</strong> : le nom de chaque ordinateur et une empreinte de la clé qui lui est remise.</li>
<li><strong>Vos livres</strong> : les fichiers du dossier des livres tels que l'application les envoie (textes, images), avec leur taille et leur date.</li>
</ul>
<h2>Ce qui n'est pas fait</h2>
<ul>
<li>L'accès obtenu auprès de GitHub ou de Google ne sert qu'une fois, à lire votre identité ; il est révoqué aussitôt. Aucun accès à vos dépôts, à vos e-mails ou à vos fichiers n'est demandé.</li>
<li>Vos livres ne sont ni vendus, ni partagés, ni lus, ni utilisés pour de la publicité, des statistiques ou l'entraînement d'une intelligence artificielle. Aucun cookie n'est déposé.</li>
</ul>
<h2>Où et combien de temps</h2>
<p>Les données sont hébergées par Cloudflare (Workers, R2, D1), chiffrées au repos par Cloudflare, sans chiffrement de bout en bout. Un fichier supprimé dans l'application reste 30 jours dans la corbeille du service, puis il est effacé. Cloudflare garde des journaux techniques des requêtes pendant une durée limitée.</p>
<h2>Vos choix</h2>
<p>Vous pouvez à tout moment déconnecter un ordinateur ou retirer un compte de connexion dans les paramètres de Lantern : les livres restent sur vos ordinateurs. Pour faire supprimer votre compte et tous ses livres du service, ou pour toute question : <a href="${CONTACT}">${CONTACT}</a>.</p>
`;

const EN = `
<h1>Privacy policy</h1>
<p class="discret">Lantern sync service (lantern.romainpiau.dev) · updated ${MISE_A_JOUR}</p>
<p>Lantern is a free, open source desktop app for writing and reading books (<a href="${DEPOT}">github.com/WolfGang-PRoxa/lantern</a>). This service has one purpose: finding your books on each of your computers once you sign in in the app.</p>
<h2>What is stored</h2>
<ul>
<li><strong>Your sign-in identity</strong>: the ID of your GitHub or Google account and its name (GitHub login or Google email address), to recognize your account.</li>
<li><strong>Your connected computers</strong>: each computer's name and a hash of the key given to it.</li>
<li><strong>Your books</strong>: the files of the books folder as the app sends them (texts, images), with their size and date.</li>
</ul>
<h2>What is not done</h2>
<ul>
<li>The access obtained from GitHub or Google is used once, to read your identity, then revoked at once. No access to your repositories, emails or files is requested.</li>
<li>Your books are not sold, shared, read, or used for advertising, analytics or training artificial intelligence. No cookies are set.</li>
</ul>
<h2>Where and for how long</h2>
<p>Data is hosted by Cloudflare (Workers, R2, D1), encrypted at rest by Cloudflare, without end-to-end encryption. A file deleted in the app stays in the service's trash for 30 days, then it is erased. Cloudflare keeps technical request logs for a limited time.</p>
<h2>Your choices</h2>
<p>You can disconnect a computer or remove a sign-in account at any time in Lantern's settings: your books stay on your computers. To have your account and all its books deleted from the service, or for any question: <a href="${CONTACT}">${CONTACT}</a>.</p>
`;

export function pageConfidentialite(langue: 'en' | 'fr' = 'en'): Response {
  const fr = langue === 'fr';
  const html = `<!doctype html><html lang="${langue}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Lantern · ${fr ? 'Règles de confidentialité' : 'Privacy policy'}</title>
<link rel="alternate" hreflang="en" href="/privacy"><link rel="alternate" hreflang="fr" href="/fr/privacy">
<style>body{margin:0;background:#0b1116;color:#dce6ec;font:16px/1.55 system-ui,'Segoe UI',sans-serif}
main{position:relative;max-width:46rem;margin:32px auto;padding:32px 40px;border-radius:18px;background:#121b22;border:1px solid #1f2c36}
h1{margin:0 0 4px;color:#e8a948;font-size:1.5rem}h2{margin:24px 0 6px;font-size:1.05rem}a{color:#f0c27a}
.discret{margin-top:0;color:#8a9aa6;font-size:.9rem}.langue{position:absolute;top:20px;right:24px;font-size:.9rem}
@media (max-width:600px){main{margin:0;border-radius:0;padding:24px 16px}}</style>
<main>${fr ? '<a class="langue" href="/privacy" lang="en">English</a>' : '<a class="langue" href="/fr/privacy" lang="fr">Français</a>'}${fr ? FR : EN}</main></html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
