// Markdown affiché dans l'interface (bible, licence) : converti par marked, puis filtré par DOMPurify.
// Le HTML brut et les liens « javascript: » sont retirés : une fiche ne peut pas exécuter de code dans Lantern.
// Les liens s'ouvrent à part (navigateur habituel), jamais à la place de l'application.
import { marked } from 'marked';
import DOMPurify from 'dompurify';

const SAFE_LINK = /^(https?:|mailto:|#)/i;

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName !== 'A') return;
  const href = node.getAttribute('href') || '';
  if (!SAFE_LINK.test(href)) {
    node.removeAttribute('href');
    return;
  }
  if (!href.startsWith('#')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noreferrer noopener');
  }
});

export function renderMarkdown(source: string): string {
  const html = marked.parse(source || '', { async: false }) as string;
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'],
    FORBID_ATTR: ['style'],
  });
}
