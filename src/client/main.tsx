import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { loadStore } from './store';
import { captureWindowErrors } from './errors';
import { ErrorBoundary } from './views/ErrorViews';
import LanguageDialog from './views/LanguageDialog';
import { api } from './api';
import { browserLanguage, setLanguage, useLanguage } from './i18n';
import { keepEscapeForOpenSelect } from './selects';
import { followSystemTheme, setTheme } from './theme';

captureWindowErrors();
keepEscapeForOpenSelect();

// Toute l'interface est rendue à nouveau quand la langue change (Paramètres › Général › Langue).
function Root({ chooseLanguage }: { chooseLanguage: boolean }) {
  useLanguage();
  const [choosing, setChoosing] = useState(chooseLanguage);
  return (
    <>
      <App />
      {choosing && <LanguageDialog onDone={() => setChoosing(false)} />}
    </>
  );
}

// Les préférences gardées sur ce PC, la langue et le thème sont chargées avant le premier affichage. Langue pas encore
// choisie (nouvelle installation) : celle du système, et la fenêtre de choix s'ouvre.
async function start() {
  const [, state, saved] = await Promise.all([
    loadStore(),
    api.language().catch(() => null),
    api.theme().catch(() => null),
  ]);
  if (saved) setTheme(saved.theme);
  followSystemTheme(async () => (await api.theme()).theme);
  setLanguage(state?.chosen ? state.language : browserLanguage());
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <Root chooseLanguage={state ? !state.chosen : false} />
      </ErrorBoundary>
    </StrictMode>,
  );
}
start();
