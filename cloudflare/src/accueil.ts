// Page d'accueil du service : présente Lantern, avec les liens vers le téléchargement, le dépôt et les règles de
// confidentialité. En anglais sur GET / (page d'accueil déclarée sur l'écran de consentement Google), en français sur
// GET /fr. L'état du service (JSON) est sur /v1/health.

const DEPOT = 'https://github.com/WolfGang-PRoxa/lantern';

const FR = `
<h1>Lantern</h1>
<p class="accroche">Du roman au storyboard, puis au film.</p>
<p>Lantern est une application de bureau pour Windows, gratuite et open source (licence MIT), pour écrire et lire des livres : le texte, sa bible (personnages, lieux…), son storyboard et ses images, au même endroit.</p>
<p>Cette adresse est celle du <strong>service de synchronisation</strong> de Lantern : une fois connecté avec un compte GitHub ou Google dans l'application, tes livres se retrouvent sur chacun de tes PC. Le service ne lit que l'identité du compte et ne garde que tes livres (1 Go par compte).</p>
<p class="liens">
  <a class="bouton" href="${DEPOT}/releases/latest">Télécharger Lantern</a>
  <a href="${DEPOT}">Code source sur GitHub</a>
  <a href="/fr/privacy">Règles de confidentialité</a>
</p>
`;

const EN = `
<h1>Lantern</h1>
<p class="accroche">From novel to storyboard, then to film.</p>
<p>Lantern is a free, open source (MIT licence) Windows desktop app for writing and reading books: the text, its bible (characters, places…), its storyboard and its images, in one place.</p>
<p>This address is Lantern's <strong>sync service</strong>: once you sign in with a GitHub or Google account in the app, your books follow you on each of your PCs. The service only reads the account's identity and only stores your books (1 GB per account).</p>
<p class="liens">
  <a class="bouton" href="${DEPOT}/releases/latest">Download Lantern</a>
  <a href="${DEPOT}">Source code on GitHub</a>
  <a href="/privacy">Privacy policy</a>
</p>
`;

export function pageAccueil(langue: 'en' | 'fr' = 'en'): Response {
  const fr = langue === 'fr';
  const html = `<!doctype html><html lang="${langue}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Lantern</title>
<meta name="description" content="${fr ? 'Lantern : application de bureau gratuite et open source pour écrire des livres, du roman au storyboard.' : 'Lantern: a free, open source desktop app for writing books, from novel to storyboard.'}">
<link rel="alternate" hreflang="en" href="/"><link rel="alternate" hreflang="fr" href="/fr">
<style>body{margin:0;background:#0b1116;color:#dce6ec;font:16px/1.55 system-ui,'Segoe UI',sans-serif}
main{position:relative;max-width:42rem;margin:48px auto;padding:36px 40px;border-radius:18px;background:#121b22;border:1px solid #1f2c36}
h1{margin:0;color:#e8a948;font-size:2rem;letter-spacing:.02em}
.accroche{margin:2px 0 18px;color:#8a9aa6;font-size:1.05rem}a{color:#f0c27a}
.langue{position:absolute;top:20px;right:24px;font-size:.9rem}
.liens{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;margin-top:22px}
.bouton{padding:9px 16px;border-radius:10px;background:#e8a948;color:#0b1116;font-weight:600;text-decoration:none}
@media (max-width:600px){main{margin:0;border-radius:0;padding:28px 16px}}</style>
<main>${fr ? '<a class="langue" href="/" lang="en">English</a>' : '<a class="langue" href="/fr" lang="fr">Français</a>'}${fr ? FR : EN}</main></html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
