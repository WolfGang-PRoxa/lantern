import { useRef } from 'react';
import type { BookStyle } from '../types';
import { COLOR_FIELDS, DECORS, FRAMES, ORNAMENTS, PRESETS, TITLE_FONTS, isEmptyStyle } from '../bookStyle';
import type { ColorKey } from '../bookStyle';
import { Choice, Row } from './ReadingControls';
import { t } from '../i18n';

// Panneau « Style du livre » du mode lecture : décor et couleurs autour du texte, propres à chaque livre.
// Chaque changement s'affiche aussitôt et s'enregistre dans book.json (synchronisé ensuite avec les autres PC).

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
    <div className="rm-panel rm-style" role="dialog" aria-label={t('style.title')}>
      <div>
        <h3>{t('style.title')}</h3>
        <p className="rm-note">{t('style.intro', { title })}</p>
      </div>

      <label className="rm-check">
        <input type="checkbox" className="switch" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} />
        <span>
          {t('style.show')}
          <span className="rm-note">{t('style.show.note')}</span>
        </span>
      </label>

      <fieldset className="rm-fields" disabled={!enabled}>
        <Row label="style.row.mood">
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
                {t(p.label)}
              </button>
            ))}
          </div>
        </Row>

        <Row label="style.row.colours">
          <div className="rm-colors">
            {COLOR_FIELDS.map((f) => {
              const value = style[f.key];
              return (
                <div key={f.key} className={value ? 'rm-color set' : 'rm-color'}>
                  <label title={value ? t(f.hint) : t('style.color.followsTheme', { hint: t(f.hint) })}>
                    <input
                      type="color"
                      value={value ?? themeColors[f.key]}
                      onChange={(e) => set(f.key, e.target.value)}
                    />
                    <span>
                      {t(f.label)}
                      <span className="rm-note">{value ? t(f.hint) : t('style.color.theme')}</span>
                    </span>
                  </label>
                  {value && (
                    <button
                      className="rm-reset"
                      onClick={() => set(f.key, undefined)}
                      title={t('style.color.reset.title')}
                      aria-label={t('style.color.reset', { color: t(f.label) })}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Row>

        <Row label="style.row.decor">
          <Choice options={DECORS} value={style.decor ?? 'aucun'} onChange={(v) => set('decor', v)} />
        </Row>
        {style.decor === 'image' && (
          <div className="rm-decor-image">
            <div className="rm-size">
              <button className="rm-step wide" onClick={() => fileRef.current?.click()}>
                {style.image ? t('style.image.change') : t('style.image.choose')}
              </button>
              {style.image && (
                <button className="rm-link" onClick={() => onChange({ ...style, image: undefined, decor: 'aucun' })}>
                  {t('style.image.remove')}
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
                  <span className="rm-inline-label">{t('style.image.dim')}</span>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    step={5}
                    value={style.imageDim ?? 35}
                    onChange={(e) => set('imageDim', Number(e.target.value))}
                    aria-label={t('style.image.dim.label')}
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
                  {t('style.image.blur')}
                </label>
              </>
            ) : (
              <p className="rm-note">{t('style.image.copied')}</p>
            )}
          </div>
        )}

        <Row label="style.row.frame">
          <Choice options={FRAMES} value={style.frame ?? 'aucun'} onChange={(v) => set('frame', v)} />
        </Row>

        <Row label="style.row.titles">
          <Choice
            options={TITLE_FONTS}
            value={style.titleFont ?? 'texte'}
            onChange={(v) => set('titleFont', v)}
            fontPreview
          />
        </Row>

        <Row label="style.row.ornament">
          <div className="rm-choice rm-ornaments" role="radiogroup">
            {ORNAMENTS.map((o) => (
              <button
                key={o}
                role="radio"
                aria-checked={(style.ornament ?? '❦') === o}
                className={(style.ornament ?? '❦') === o ? 'on' : ''}
                onClick={() => set('ornament', o)}
              >
                {o === 'aucun' ? t('style.frame.none') : o}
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
          {t('style.dropCap')}
        </label>
      </fieldset>

      <div className="rm-settings-foot spread">
        <span className="rm-note" aria-live="polite">
          {saveState === 'saving'
            ? t('common.saving')
            : saveState === 'saved'
              ? t('style.saved')
              : saveState === 'error'
                ? t('style.saveFailed')
                : ''}
        </span>
        <button className="rm-link" onClick={() => onChange({})} disabled={!enabled || isEmptyStyle(style)}>
          {t('style.clear')}
        </button>
      </div>
    </div>
  );
}
