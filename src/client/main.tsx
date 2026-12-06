import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { loadStore } from './store';
import { captureWindowErrors } from './errors';
import { ErrorBoundary } from './views/ErrorViews';

captureWindowErrors();

// Les préférences gardées sur ce PC sont chargées avant le premier affichage.
loadStore().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  ),
);
