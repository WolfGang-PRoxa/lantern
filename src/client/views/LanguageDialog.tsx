import { useState } from 'react';
import { api } from '../api';
import { LANGUAGES, language, setLanguage, t, type Language } from '../i18n';

// Choix de la langue au premier lancement (nouvelle installation) : la langue du système est présélectionnée,
// l'interface change dès qu'on clique sur une langue, et le choix est enregistré avec « Continuer ».
// La langue se change ensuite dans Paramètres › Général.
export default function LanguageDialog({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = language();

  const save = async () => {
    setBusy(true);
    try {
      await api.setLanguage(current);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="dialog-backdrop">
      <div className="dialog language-dialog" role="dialog" aria-label={t('language.choose.title')}>
        <header>
          <h2>{t('language.choose.title')}</h2>
        </header>
        <div className="language-options" role="radiogroup" aria-label={t('settings.general.language')}>
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              role="radio"
              aria-checked={l.id === current}
              className={l.id === current ? 'language-option active' : 'language-option'}
              lang={l.id}
              onClick={() => setLanguage(l.id as Language)}
            >
              {l.name}
            </button>
          ))}
        </div>
        <p className="meta">{t('language.choose.text')}</p>
        {error && <p className="error-text">{error}</p>}
        <div className="dialog-actions">
          <button className="primary" onClick={save} disabled={busy}>
            {t('language.choose.continue')}
          </button>
        </div>
      </div>
    </div>
  );
}
