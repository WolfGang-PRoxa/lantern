import { Component, useState, type ReactNode } from 'react';
import { copyText, detailsFor, logToJournal, openLog } from '../errors';
import { formatDate, t } from '../i18n';

// Petits boutons communs : « Copier les détails » et « Ouvrir le journal », avec un retour d'une ligne.
function ErrorTools({ details }: { details: () => string }) {
  const [state, setState] = useState('');
  const copy = async () => setState((await copyText(details())) ? t('errors.copied') : t('errors.copyRefused'));
  const open = () =>
    openLog().then(
      () => setState(''),
      (e) => setState((e as Error).message),
    );
  return (
    <>
      <button onClick={copy}>{t('errors.copyDetails')}</button>
      <button onClick={open}>{t('errors.openLog')}</button>
      {state && <span className="error-state">{state}</span>}
    </>
  );
}

/** Bandeau d'erreur en haut de la fenêtre : le message, puis les détails et le journal pour qui en a besoin. */
export function ErrorBanner({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="error" role="alert">
      <span className="error-text">{text}</span>
      <ErrorTools details={() => detailsFor(text)} />
      <button onClick={onClose}>{t('common.close')}</button>
    </div>
  );
}

type BoundaryState = { error: Error | null; stack: string };

/** Erreur d'affichage : page de secours au lieu d'une fenêtre vide, et l'erreur part dans le journal. */
export class ErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null, stack: '' };

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    const stack = `${error.stack || ''}\nComposants :${info.componentStack || ''}`;
    this.setState({ stack });
    logToJournal(t('errors.displayLog', { error: `${error.name}: ${error.message}` }), stack);
  }

  render() {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash">
        <h1>{t('errors.crash.title')}</h1>
        <p>{t('errors.crash.text')}</p>
        <div className="crash-actions">
          <button className="primary" onClick={() => window.location.reload()}>
            {t('errors.crash.reload')}
          </button>
          <ErrorTools details={() => [`Lantern · ${formatDate(Date.now())}`, error.message, stack].join('\n')} />
        </div>
      </div>
    );
  }
}
