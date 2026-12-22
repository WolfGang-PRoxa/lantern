import { useState } from 'react';
import { api } from '../api';
import type { Bounds, WindowSettings } from '../types';
import { t } from '../i18n';
import Switch from './Switch';
import WindowFrame, { fitBounds } from './WindowFrame';

const MODES: { id: WindowSettings['mode']; label: string; hint: string }[] = [
  { id: 'maximized', label: 'settings.window.maximized', hint: 'settings.window.maximized.hint' },
  { id: 'custom', label: 'settings.window.custom', hint: 'settings.window.custom.hint' },
];

const FIELDS: { key: keyof Bounds; label: string }[] = [
  { key: 'width', label: 'settings.window.width' },
  { key: 'height', label: 'settings.window.height' },
  { key: 'x', label: 'settings.window.x' },
  { key: 'y', label: 'settings.window.y' },
];

// Nombre enregistré en quittant la case ou avec Entrée, pour ne pas corriger une valeur à moitié tapée.
function NumberField({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    setText(null);
    const next = text === null || !text.trim() ? NaN : Number(text);
    if (Number.isFinite(next) && next !== value) onCommit(next);
  };
  return (
    <label className="window-field">
      <span className="meta">{label}</span>
      <input
        type="number"
        value={text ?? value}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  );
}

// Paramètres › Fenêtre (application de bureau) : la fenêtre à l'ouverture, ce que fait sa fermeture, et les raccourcis
// Windows. Absente dans la version navigateur.
type Props = { initial: WindowSettings; onError: (message: string) => void };
export default function WindowCard({ initial, onError }: Props) {
  const [state, setState] = useState(initial);
  // Cadre en cours de déplacement, pas encore enregistré.
  const [draft, setDraft] = useState<Bounds | null>(null);
  const [created, setCreated] = useState('');

  const save = async (patch: Parameters<typeof api.saveWindow>[0]) => {
    // Affiché tout de suite ; la réponse du serveur fait foi.
    setState({ ...state, ...patch });
    setDraft(null);
    try {
      setState(await api.saveWindow(patch));
    } catch (e) {
      setState(state);
      onError((e as Error).message);
    }
  };
  const saveBounds = (next: Bounds) => save({ bounds: fitBounds(next, state.displays, state.min) });
  // La fenêtre a pu bouger depuis l'ouverture des paramètres : son emplacement est relu.
  const takeCurrent = async () => {
    try {
      const fresh = await api.window();
      if (fresh) await save({ bounds: fresh.current });
    } catch (e) {
      onError((e as Error).message);
    }
  };
  const choose = (mode: WindowSettings['mode']) =>
    save(mode === 'custom' && !state.bounds ? { mode, bounds: state.current } : { mode });
  const createShortcut = async (place: 'desktop' | 'startMenu') => {
    setCreated('');
    try {
      await api.createShortcut(place);
      setCreated(t(`settings.window.shortcut.${place}.created`));
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const bounds = draft || state.bounds || state.current;
  return (
    <section className="settings-card">
      <h2>{t('settings.window')}</h2>
      <div className="window-modes" role="radiogroup" aria-label={t('settings.window.opening')}>
        <span>{t('settings.window.opening')}</span>
        {MODES.map((mode) => (
          <label key={mode.id} className="window-mode">
            <input type="radio" name="window-mode" checked={state.mode === mode.id} onChange={() => choose(mode.id)} />
            <span className="setting-text">
              <span>{t(mode.label)}</span>
              <span className="meta">{t(mode.hint)}</span>
            </span>
          </label>
        ))}
      </div>
      {state.mode === 'custom' && (
        <div className="window-custom">
          <WindowFrame
            displays={state.displays}
            bounds={bounds}
            min={state.min}
            onChange={setDraft}
            onCommit={saveBounds}
          />
          <p className="meta">{t('settings.window.frame.hint')}</p>
          <div className="window-fields">
            {FIELDS.map(({ key, label }) => (
              <NumberField
                key={key}
                label={t(label)}
                value={bounds[key]}
                onCommit={(value) => saveBounds({ ...bounds, [key]: value })}
              />
            ))}
          </div>
          <div className="button-group">
            <button className="ghost" onClick={takeCurrent}>
              {t('settings.window.useCurrent')}
            </button>
          </div>
        </div>
      )}
      <Switch
        label={t('settings.window.closeToTray')}
        hint={t('settings.window.closeToTray.hint')}
        checked={state.closeToTray}
        onChange={(closeToTray) => save({ closeToTray })}
      />
      {state.canCreateShortcuts && (
        <div className="setting-row">
          <span className="setting-text">
            <span>{t('settings.window.shortcut')}</span>
            <span className="meta" role="status">
              {created || t('settings.window.shortcut.hint')}
            </span>
          </span>
          <span className="button-group">
            <button className="ghost" onClick={() => createShortcut('desktop')}>
              {t('settings.window.shortcut.desktop')}
            </button>
            <button className="ghost" onClick={() => createShortcut('startMenu')}>
              {t('settings.window.shortcut.startMenu')}
            </button>
          </span>
        </div>
      )}
    </section>
  );
}
