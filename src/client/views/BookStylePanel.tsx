import { useRef } from 'react';
import type { BookStyle } from '../types';
import { COLOR_FIELDS, DECORS, FRAMES, ORNAMENTS, PRESETS, TITLE_FONTS, isEmptyStyle } from '../bookStyle';
import type { ColorKey } from '../bookStyle';
import { Choice, Row } from './ReadingControls';

// Panneau « Style du livre » du mode lecture : décor et couleurs autour du texte, propres à chaque livre.
// Chaque changement s'affiche aussitôt et s'enregistre dans book.json (à envoyer ensuite avec Commit et push).

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

type Props = {
  title: string;
  style: BookStyle;
  enabled: boolean;
  themeColors: Record<ColorKey, string>;
  saveState: SaveState;
  onEnabled: (on: boolean) => void;
  onChange: (style: BookStyle) => void;
  onUpload: (file: File) => void;
};

export default function BookStylePanel({
  title,
  style,
  enabled,
  themeColors,
  saveState,
  onEnabled,
  onChange,
  onUpload,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof BookStyle>(key: K, value: BookStyle[K] | undefined) => {
    const next = { ...style };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(next);
  };
  const preset = PRESETS.find((p) => Object.entries(p.style).every(([k, v]) => style[k as keyof BookStyle] === v));

  return (
    <div className="rm-panel rm-style" role="dialog" aria-label="Style du livre">
      <div>
        <h3>Style du livre</h3>
        <p className="rm-note">
          Décor et couleurs autour du texte de « {title} ». Enregistré avec le livre : il suit le livre sur tous les PC
          après un Commit et push. Le texte du roman n'est jamais modifié.
        </p>
      </div>

      <label className="rm-check">
        <input type="checkbox" className="switch" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} />
        <span>
          Afficher le style du livre
          <span className="rm-note">Désactivé : seul le thème de lecture s'applique (sur ce PC).</span>
        </span>
      </label>

      <fieldset className="rm-fields" disabled={!enabled}>
        <Row label="Ambiance">
          <div className="rm-presets">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                className={preset?.id === p.id ? 'rm-preset on' : 'rm-preset'}
                style={{ background: p.style.page, color: p.style.titles }}
                onClick={() =>
                  onChange({
                    ...p.style,
                    ...(style.image
                      ? { image: style.image, imageDim: style.imageDim, imageBlur: style.imageBlur }
                      : {}),
                  })
                }
              >
                <span
                  className="rm-preset-page"
                  style={{ background: p.style.background, borderColor: p.style.accent }}
                />
                {p.label}
              </button>
            ))}
          </div>
        </Row>

        <Row label="Couleurs">
          <div className="rm-colors">
            {COLOR_FIELDS.map((f) => {
              const value = style[f.key];
              return (
                <div key={f.key} className={value ? 'rm-color set' : 'rm-color'}>
                  <label title={value ? f.hint : `${f.hint} · suit le thème de lecture`}>
                    <input
                      type="color"
                      value={value ?? themeColors[f.key]}
                      onChange={(e) => set(f.key, e.target.value)}
                    />
                    <span>
                      {f.label}
                      <span className="rm-note">{value ? f.hint : 'Thème de lecture'}</span>
                    </span>
                  </label>
                  {value && (
                    <button
                      className="rm-reset"
                      onClick={() => set(f.key, undefined)}
                      title="Revenir à la couleur du thème de lecture"
                      aria-label={`${f.label} : revenir au thème`}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Row>

        <Row label="Décor autour des pages">
          <Choice options={DECORS} value={style.decor ?? 'aucun'} onChange={(v) => set('decor', v)} />
        </Row>
        {style.decor === 'image' && (
          <div className="rm-decor-image">
            <div className="rm-size">
              <button className="rm-step wide" onClick={() => fileRef.current?.click()}>
                {style.image ? "Changer l'image…" : 'Choisir une image…'}
              </button>
              {style.image && (
                <button className="rm-link" onClick={() => onChange({ ...style, image: undefined, decor: 'aucun' })}>
                  Retirer
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUpload(file);
                e.target.value = '';
              }}
            />
            {style.image ? (
              <>
                <div className="rm-size">
                  <span className="rm-inline-label">Assombrir</span>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    step={5}
                    value={style.imageDim ?? 35}
                    onChange={(e) => set('imageDim', Number(e.target.value))}
                    aria-label="Assombrir l'image"
                  />
                  <span className="rm-value">{style.imageDim ?? 35} %</span>
                </div>
                <label className="rm-check">
                  <input
                    type="checkbox"
                    className="switch"
                    checked={!!style.imageBlur}
                    onChange={(e) => set('imageBlur', e.target.checked)}
                  />
                  Flouter l'image
                </label>
              </>
            ) : (
              <p className="rm-note">L'image est copiée dans le dossier du livre (decor/).</p>
            )}
          </div>
        )}

        <Row label="Cadre des pages">
          <Choice options={FRAMES} value={style.frame ?? 'aucun'} onChange={(v) => set('frame', v)} />
        </Row>

        <Row label="Titres">
          <Choice
            options={TITLE_FONTS}
            value={style.titleFont ?? 'texte'}
            onChange={(v) => set('titleFont', v)}
            fontPreview
          />
        </Row>

        <Row label="Ornement">
          <div className="rm-choice rm-ornaments" role="radiogroup">
            {ORNAMENTS.map((o) => (
              <button
                key={o}
                role="radio"
                aria-checked={(style.ornament ?? '❦') === o}
                className={(style.ornament ?? '❦') === o ? 'on' : ''}
                onClick={() => set('ornament', o)}
              >
                {o === 'aucun' ? 'Aucun' : o}
              </button>
            ))}
          </div>
        </Row>

        <label className="rm-check">
          <input
            type="checkbox"
            className="switch"
            checked={style.dropCap !== false}
            onChange={(e) => set('dropCap', e.target.checked)}
          />
          Lettrine au début des chapitres
        </label>
      </fieldset>

      <div className="rm-settings-foot spread">
        <span className="rm-note" aria-live="polite">
          {saveState === 'saving'
            ? 'Enregistrement…'
            : saveState === 'saved'
              ? 'Enregistré dans le livre'
              : saveState === 'error'
                ? "Échec de l'enregistrement"
                : ''}
        </span>
        <button className="rm-link" onClick={() => onChange({})} disabled={!enabled || isEmptyStyle(style)}>
          Effacer le style du livre
        </button>
      </div>
    </div>
  );
}
