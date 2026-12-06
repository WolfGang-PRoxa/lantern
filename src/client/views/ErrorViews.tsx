import { Component, useState, type ReactNode } from 'react';
import { copyText, detailsFor, logToJournal, openLog } from '../errors';

// Petits boutons communs : « Copier les détails » et « Ouvrir le journal », avec un retour d'une ligne.
function ErrorTools({ details }: { details: () => string }) {
  const [state, setState] = useState('');
  const copy = async () => setState((await copyText(details())) ? 'Détails copiés.' : 'Copie refusée.');
  const open = () =>
    openLog().then(
      () => setState(''),
      (e) => setState((e as Error).message),
    );
  return (
    <>
      <button onClick={copy}>Copier les détails</button>
      <button onClick={open}>Ouvrir le journal</button>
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
      <button onClick={onClose}>Fermer</button>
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
    logToJournal(`Erreur d'affichage : ${error.name}: ${error.message}`, stack);
  }

  render() {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash">
        <h1>Lantern a rencontré une erreur d’affichage</h1>
        <p>
          Tes livres déjà enregistrés ne sont pas touchés. Recharge la fenêtre pour reprendre ; si l’erreur revient,
          signale-la dans Paramètres › Aide › Signaler un problème.
        </p>
        <div className="crash-actions">
          <button className="primary" onClick={() => window.location.reload()}>
            Recharger
          </button>
          <ErrorTools
            details={() => [`Lantern · ${new Date().toLocaleString('fr-FR')}`, error.message, stack].join('\n')}
          />
        </div>
      </div>
    );
  }
}
