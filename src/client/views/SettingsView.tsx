import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { Account, Provider, Settings, Support, SyncState, Trash, UpdateState, WindowSettings } from '../types';
import { copyText, openLog } from '../errors';
import { LANGUAGES, formatDate, formatSize, language, setLanguage, t, type Language } from '../i18n';
import Switch from './Switch';
import WindowCard from './WindowCard';
import { THEMES, setTheme, useTheme, type Theme } from '../theme';

// onSynced : des livres ont peut-être été reçus, l'application vérifie s'il faut les relire.
// showHelp : change à chaque demande d'aide (F1), la carte Aide est alors amenée à l'écran (0 : aucune demande).
type Props = { onError: (msg: string) => void; onSynced?: () => void; showHelp?: number };

const longDate = (iso: string | null | undefined) =>
  iso ? formatDate(iso, { dateStyle: 'long', timeStyle: 'short' }) : '';

// Fréquence de la recherche automatique des mises à jour (heures).
const UPDATE_INTERVALS = [1, 3, 6, 12, 24];
const intervalLabel = (h: number) =>
  h === 1
    ? t('settings.updates.hourly')
    : h === 24
      ? t('settings.updates.daily')
      : t('settings.updates.everyHours', { h });

// Phrase décrivant l'état des mises à jour.
function updateLine(u: UpdateState, s: Settings): string {
  switch (u.state) {
    case 'checking':
      return t('settings.updates.checking');
    case 'up-to-date':
      return t('settings.updates.upToDate');
    case 'available':
      return t(s.autoDownload ? 'settings.updates.availableDownloading' : 'settings.updates.available', {
        version: u.version ?? '',
      });
    case 'downloading':
      return t('settings.updates.downloading', { version: u.version ?? '', percent: u.percent ?? 0 });
    case 'downloaded':
      return t(s.installOnQuit ? 'settings.updates.readyOnQuit' : 'settings.updates.ready', {
        version: u.version ?? '',
      });
    case 'error':
      return t('settings.updates.failed', { error: u.message ?? t('common.unknownError') });
    case 'unavailable':
      return u.message ?? t('settings.updates.unavailable');
    default:
      return '';
  }
}

const SYNC_OK = new Set<SyncState['status']>(['ok', 'idle', 'syncing']);

const PROVIDERS: { id: Provider; name: string }[] = [
  { id: 'github', name: 'GitHub' },
  { id: 'google', name: 'Google' },
];
const providerName = (p?: Provider) => PROVIDERS.find((x) => x.id === p)?.name || 'GitHub';

const formatBytes = (n: number) => formatSize(Math.max(1024, n));

/**
 * Compte de synchronisation (service de Lantern) : connexion avec GitHub ou Google, comptes de connexion liés, espace
 * utilisé, PC connectés, corbeille.
 */
function CloudAccount({
  sync,
  onSync,
  onError,
}: {
  sync: SyncState;
  onSync: (s: SyncState) => void;
  onError: (msg: string) => void;
}) {
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState('');
  // Connexion en cours dans le navigateur : le compte est relu toutes les deux secondes jusqu'au retour.
  // 'signin' : connexion de ce PC ; 'link' : ajout d'un compte Google/GitHub au compte de ce PC.
  const [waiting, setWaiting] = useState<'' | 'signin' | 'link'>('');
  const linkedBefore = useRef(0);
  const [trash, setTrash] = useState<Trash | null>(null);

  const load = () => api.account().then(setAccount, (e) => onError((e as Error).message));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Ce PC a été déconnecté ailleurs (clé retirée depuis un autre PC) : le compte est relu.
  useEffect(() => {
    if (sync.status === 'signin' && account?.connected && !waiting) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.status]);

  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + 5 * 60_000;
    const timer = window.setInterval(async () => {
      const a = await api.account().catch(() => null);
      const done =
        waiting === 'link' ? a?.connected && (a.identites?.length ?? 0) > linkedBefore.current : a?.connected;
      if (done && a) {
        setAccount(a);
        setWaiting('');
        api.syncState().then(onSync, () => {});
      } else if (Date.now() > until) setWaiting('');
    }, 2000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const signIn = (provider: Provider) =>
    run(`signin-${provider}`, async () => {
      const { url } = await api.signIn(provider);
      window.open(url, '_blank', 'noopener');
      setWaiting('signin');
    });
  const link = (provider: Provider) =>
    run(`link-${provider}`, async () => {
      linkedBefore.current = account?.identites?.length ?? 0;
      const { url } = await api.link(provider);
      window.open(url, '_blank', 'noopener');
      setWaiting('link');
    });
  const removeIdentity = (id: string) => run(`identity-${id}`, async () => setAccount(await api.removeIdentity(id)));
  const signOut = () =>
    run('signout', async () => {
      setAccount(await api.signOut());
      setTrash(null);
      api.syncState().then(onSync, () => {});
    });
  const syncNow = () => run('sync', async () => onSync(await api.sync()));
  const removeDevice = (id: string) => run(`device-${id}`, async () => setAccount(await api.removeDevice(id)));
  const showTrash = () => run('trash', async () => setTrash(await api.trash()));
  const restore = (chemin: string) =>
    run(`restore-${chemin}`, async () => {
      setTrash(await api.restore(chemin));
      api.syncState().then(onSync, () => {});
    });

  if (!account) return <p className="meta">{t('settings.account.loading')}</p>;

  if (!account.connected)
    return (
      <div className="cloud-account">
        <div className="setting-row">
          <span className="setting-text">
            <span>{waiting ? t('settings.account.signingIn') : t('settings.account.notConnected')}</span>
            <span className="meta">{t('settings.account.signInHint')}</span>
          </span>
          <span className="button-group">
            {PROVIDERS.map((p) => (
              <button key={p.id} className="primary" onClick={() => signIn(p.id)} disabled={!!busy}>
                {t('settings.account.signInWith', { provider: p.name })}
              </button>
            ))}
          </span>
        </div>
        {sync.status === 'error' && sync.message && <p className="error-box">{sync.message}</p>}
        {account.message && <p className="error-box">{account.message}</p>}
      </div>
    );

  const thisDevice = typeof account.appareil === 'string' ? account.appareil : account.appareil?.id;
  const identities = account.identites ?? [];
  // Un seul compte de chaque sorte : on propose d'ajouter celle qui manque.
  const missing = account.online ? PROVIDERS.filter((p) => !identities.some((i) => i.fournisseur === p.id)) : [];
  const used = account.utilise ?? 0;
  const quota = account.quota ?? 0;
  return (
    <div className="cloud-account">
      <div className="setting-row">
        <span className="setting-text">
          <span className={SYNC_OK.has(sync.status) ? '' : 'status-bad'}>
            {busy === 'sync' || sync.status === 'syncing'
              ? t('app.sync.syncing')
              : sync.message || t('settings.sync.notYet')}
          </span>
          <span className="meta">
            {t('settings.account.account')} <strong>{account.compte?.login}</strong>
            {sync.at && ` · ${t('settings.sync.last', { date: longDate(sync.at) })}`}
          </span>
          {account.online === false && account.message && <span className="meta">{account.message}</span>}
        </span>
        <span className="button-group">
          <button className="ghost" onClick={syncNow} disabled={!!busy || sync.status === 'syncing'}>
            {t('settings.sync.now')}
          </button>
        </span>
      </div>
      {quota > 0 && (
        <div className="quota">
          <div className="quota-bar" aria-hidden>
            <span style={{ width: `${Math.min(100, (used / quota) * 100)}%` }} />
          </div>
          <span className="meta">
            {t('settings.account.quota', { used: formatBytes(used), quota: formatBytes(quota) })}
          </span>
        </div>
      )}
      {identities.length > 0 && (
        <>
          <h3>{t('settings.account.identities')}</h3>
          <ul className="device-list">
            {identities.map((i) => (
              <li key={i.id}>
                <span className="setting-text">
                  <span>{i.nom}</span>
                  <span className="meta">
                    {t('settings.account.provider', { provider: providerName(i.fournisseur) })}
                  </span>
                </span>
                {identities.length > 1 && (
                  <button className="ghost small" onClick={() => removeIdentity(i.id)} disabled={!!busy}>
                    {t('style.image.remove')}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="meta">
            {identities.length > 1
              ? t('settings.account.identities.many')
              : missing.length
                ? t('settings.account.identities.addOne', {
                    provider: missing.map((p) => p.name).join(` ${t('common.or')} `),
                  })
                : t('settings.account.identities.addMore')}
          </p>
          {missing.length > 0 && (
            <div className="button-group">
              {missing.map((p) => (
                <button key={p.id} className="ghost" onClick={() => link(p.id)} disabled={!!busy || !!waiting}>
                  {t('settings.account.link', { provider: p.name })}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {account.appareils && account.appareils.length > 0 && (
        <>
          <h3>{t('settings.account.devices')}</h3>
          <ul className="device-list">
            {account.appareils.map((d) => (
              <li key={d.id}>
                <span className="setting-text">
                  <span>
                    {d.nom}
                    {d.id === thisDevice && <span className="meta"> · {t('settings.account.thisPc')}</span>}
                  </span>
                  <span className="meta">{t('settings.account.seen', { date: longDate(d.vu) })}</span>
                </span>
                {d.id !== thisDevice && (
                  <button className="ghost small" onClick={() => removeDevice(d.id)} disabled={!!busy}>
                    {t('settings.account.disconnect')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="button-group">
        <button className="ghost" onClick={trash ? () => setTrash(null) : showTrash} disabled={busy === 'trash'}>
          {trash ? t('settings.trash.hide') : t('settings.trash')}
        </button>
        <button className="ghost" onClick={signOut} disabled={!!busy}>
          {t('settings.account.signOut')}
        </button>
      </div>
      {waiting && (
        <p className="meta">{waiting === 'link' ? t('settings.account.linking') : t('settings.account.signingIn')}</p>
      )}
      {trash && (
        <div className="trash">
          <p className="meta">{t('settings.trash.hint', { days: trash.jours })}</p>
          {trash.fichiers.length ? (
            <ul className="device-list">
              {trash.fichiers.map((f) => (
                <li key={f.chemin}>
                  <span className="setting-text">
                    <span className="trash-path">{f.chemin.replace(/^books\//, '')}</span>
                    <span className="meta">
                      {t('settings.trash.deleted', { date: longDate(f.modifie) })} · {formatBytes(f.taille)}
                    </span>
                  </span>
                  <button className="ghost small" onClick={() => restore(f.chemin)} disabled={!!busy}>
                    {t('settings.trash.restore')}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="meta">{t('settings.trash.empty')}</p>
          )}
        </div>
      )}
    </div>
  );
}

// Raccourcis clavier listés dans l'aide : touches et description.
const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: 'settings.help.keys.settings', label: 'settings.help.keys.settings.label' },
  { keys: 'settings.help.keys.help', label: 'settings.help.keys.help.label' },
  { keys: 'settings.help.keys.search', label: 'settings.help.keys.search.label' },
  { keys: 'settings.help.keys.reading', label: 'settings.help.keys.reading.label' },
  { keys: 'settings.help.keys.pages', label: 'settings.help.keys.pages.label' },
  { keys: 'settings.help.keys.fullscreen', label: 'settings.help.keys.fullscreen.label' },
  { keys: 'settings.help.keys.zoom', label: 'settings.help.keys.zoom.label' },
  { keys: 'settings.help.keys.close', label: 'settings.help.keys.close.label' },
];

// Paramètres › Aide : guide, raccourcis clavier, signaler un problème (issue GitHub préparée, détails dans le presse-papiers) et journal.
type HelpProps = { settings: Settings; onError: (message: string) => void; show: number };
function HelpCard({ settings, onError, show }: HelpProps) {
  const [state, setState] = useState('');
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!show) return;
    card.current?.scrollIntoView({ block: 'start' });
    card.current?.focus({ preventScroll: true });
  }, [show]);
  const report = async () => {
    setState('');
    try {
      const { text, issueUrl } = await api.report();
      const copied = await copyText(text);
      const body = copied
        ? t('settings.help.issueBody.copied')
        : t('settings.help.issueBody', { version: settings.version });
      const url = `${issueUrl}?title=${encodeURIComponent(t('settings.help.issueTitle'))}&body=${encodeURIComponent(body)}`;
      window.open(url, '_blank', 'noopener');
      setState(copied ? t('settings.help.copied') : t('settings.help.notCopied'));
    } catch (e) {
      onError((e as Error).message);
    }
  };
  const open = () => openLog().catch((e) => onError((e as Error).message));
  return (
    <section className="settings-card" ref={card} tabIndex={-1} aria-label={t('settings.help')}>
      <h2>{t('settings.help')}</h2>
      <div className="setting-row">
        <span className="setting-text">
          <span>{t('settings.help.guide')}</span>
          <span className="meta">{t('settings.help.guide.hint')}</span>
        </span>
        <button className="ghost" onClick={() => window.open(t('settings.help.guide.url'), '_blank', 'noopener')}>
          {t('settings.help.guide.open')}
        </button>
      </div>
      <div className="shortcut-list">
        <span>{t('settings.help.keys')}</span>
        <dl>
          {SHORTCUTS.map(({ keys, label }) => (
            <div key={keys}>
              <dt>
                {t(keys)
                  .split(' ')
                  .map((part, i) => (part === '+' || part === '/' ? ` ${part} ` : <kbd key={i}>{part}</kbd>))}
              </dt>
              <dd className="meta">{t(label)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="setting-row">
        <span className="setting-text">
          <span>{t('settings.help.report')}</span>
          <span className="meta">{t('settings.help.report.hint')}</span>
        </span>
        <button className="ghost" onClick={report}>
          {t('settings.help.report')}
        </button>
      </div>
      <div className="setting-row">
        <span className="setting-text">
          <span>{t('settings.help.log')}</span>
          <span className="meta">{settings.logFile}</span>
        </span>
        <button className="ghost" onClick={open}>
          {t('errors.openLog')}
        </button>
      </div>
      {state && <p className="meta">{state}</p>}
    </section>
  );
}

export default function SettingsView({ onError, onSynced, showHelp = 0 }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [windowSettings, setWindowSettings] = useState<WindowSettings | null>(null);
  const theme = useTheme();
  const [saving, setSaving] = useState('');
  const [updating, setUpdating] = useState('');
  const [support, setSupport] = useState<Support | null>(null);
  // Dossier des données (livres) : saisie et déplacement en cours.
  const [dataInput, setDataInput] = useState('');
  const [dataOpen, setDataOpen] = useState(false);
  const [movingData, setMovingData] = useState(false);

  useEffect(() => {
    // Lus ensemble : aucune carte n'arrive après coup et ne déplace celles que F1 vient d'amener à l'écran.
    Promise.all([api.settings(), api.window()]).then(
      ([s, w]) => {
        setWindowSettings(w);
        setSettings(s);
        setDataInput(s.dataFolder.folder || '');
      },
      (e) => onError(e.message),
    );
    api.support().then(setSupport, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSupport = async (hidden: boolean) => {
    setSaving('support');
    try {
      setSupport(await api.setSupportHidden(hidden));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving('');
    }
  };

  // Recherche ou téléchargement en cours : l'état des mises à jour est relu toutes les deux secondes.
  const updateBusy = settings?.updates.state === 'checking' || settings?.updates.state === 'downloading';
  useEffect(() => {
    if (!updateBusy) return;
    const timer = window.setInterval(() => {
      api.settings().then(
        (s) => setSettings((cur) => (cur ? { ...cur, updates: s.updates, lastCheck: s.lastCheck } : cur)),
        () => {},
      );
    }, 2000);
    return () => window.clearInterval(timer);
  }, [updateBusy]);

  // État de la synchronisation, relu toutes les cinq secondes tant que Paramètres est ouvert.
  useEffect(() => {
    const timer = window.setInterval(() => {
      api.syncState().then(
        (sync) => setSettings((cur) => (cur ? { ...cur, sync } : cur)),
        () => {},
      );
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  type SettingKey = 'autoUpdate' | 'autoDownload' | 'installOnQuit' | 'showWhatsNew' | 'autostart';
  const save = async (key: SettingKey | 'updateInterval', value: boolean | number) => {
    setSaving(key);
    try {
      setSettings(await api.saveSettings({ [key]: value }));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving('');
    }
  };

  const pickDataFolder = async () => {
    try {
      const { folder: picked } = await api.pickFolder();
      if (picked) setDataInput(picked);
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const openDataFolder = async () => {
    try {
      await api.openDataFolder();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const moveData = async (target: string | null) => {
    setMovingData(true);
    try {
      const s = await api.setDataFolder(target);
      setSettings(s);
      setDataInput(s.dataFolder.folder || '');
      setDataOpen(false);
      onSynced?.();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setMovingData(false);
    }
  };

  const setSync = (sync: SyncState) => {
    setSettings((cur) => (cur ? { ...cur, sync } : cur));
    onSynced?.();
  };

  // Rechercher maintenant, Télécharger, Redémarrer pour installer.
  const updateAction = async (action: 'check' | 'download' | 'install') => {
    setUpdating(action);
    try {
      if (action === 'check') setSettings(await api.checkUpdate());
      else if (action === 'download') setSettings(await api.downloadUpdate());
      else await api.installUpdate();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      if (action !== 'install') setUpdating('');
    }
  };

  // Langue de l'interface : affichée tout de suite, puis enregistrée (menus de l'icône et messages compris).
  const changeLanguage = async (next: Language) => {
    const previous = language();
    setLanguage(next);
    setSaving('language');
    try {
      await api.setLanguage(next);
      setSettings(await api.settings());
    } catch (e) {
      setLanguage(previous);
      onError((e as Error).message);
    } finally {
      setSaving('');
    }
  };

  // Thème de l'interface : appliqué tout de suite, puis enregistré (barre de titre de la fenêtre comprise).
  const changeTheme = async (next: Theme) => {
    const previous = theme;
    setTheme(next);
    setSaving('theme');
    try {
      await api.setTheme(next);
    } catch (e) {
      setTheme(previous);
      onError((e as Error).message);
    } finally {
      setSaving('');
    }
  };

  const openInBrowser = async () => {
    try {
      await api.openInBrowser();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  if (!settings) return <div className="loading">{t('common.loading')}</div>;
  const { version, autostart, updates } = settings;

  return (
    <div className="settings">
      <h1>{t('app.settings')}</h1>
      <p className="hint">{t('settings.thisPc')}</p>

      <div className="settings-cards">
        <section className="settings-card">
          <h2>{t('settings.general')}</h2>
          <label className="setting">
            <span className="setting-text">
              <span>{t('settings.general.language')}</span>
              <span className="meta">{t('settings.general.language.hint')}</span>
            </span>
            <select
              className="setting-select"
              value={language()}
              disabled={saving === 'language'}
              onChange={(e) => changeLanguage(e.target.value as Language)}
            >
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id} lang={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="setting">
            <span className="setting-text">
              <span>{t('settings.general.theme')}</span>
              <span className="meta">{t('settings.general.theme.hint')}</span>
            </span>
            <select
              className="setting-select"
              value={theme}
              disabled={saving === 'theme'}
              onChange={(e) => changeTheme(e.target.value as Theme)}
            >
              {THEMES.map((option) => (
                <option key={option.id} value={option.id}>
                  {t(option.label)}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="settings-card">
          <h2>{t('settings.updates')}</h2>
          <div className="setting-row">
            <span className="setting-text">
              <span>{t('settings.updates.installed', { version })}</span>
              {updateLine(updates, settings) && (
                <span className={updates.state === 'error' ? 'status-bad' : 'meta'}>
                  {updateLine(updates, settings)}
                </span>
              )}
              {settings.lastCheck && updates.state !== 'checking' && (
                <span className="meta">
                  {t('settings.updates.lastCheck', { date: longDate(settings.lastCheck.at) })}
                </span>
              )}
            </span>
            {updates.available && (
              <span className="button-group">
                {updates.state === 'downloaded' && (
                  <button className="primary" onClick={() => updateAction('install')} disabled={!!updating}>
                    {updating === 'install' ? t('settings.updates.installing') : t('settings.updates.restart')}
                  </button>
                )}
                {(updates.state === 'available' || (updates.state === 'error' && updates.version)) &&
                  !settings.autoDownload && (
                    <button className="primary" onClick={() => updateAction('download')} disabled={!!updating}>
                      {t('settings.updates.download')}
                    </button>
                  )}
                <button
                  className="ghost"
                  onClick={() => updateAction('check')}
                  disabled={!!updating || updateBusy || updates.state === 'downloaded'}
                >
                  {updates.state === 'checking' ? t('settings.updates.searching') : t('settings.updates.checkNow')}
                </button>
              </span>
            )}
          </div>
          {updates.state === 'downloading' && (
            <progress className="update-progress" max={100} value={updates.percent ?? 0} />
          )}
          <Switch
            label={t('settings.updates.auto')}
            hint={t('settings.updates.auto.hint')}
            checked={settings.autoUpdate}
            disabled={!updates.available || saving === 'autoUpdate'}
            onChange={(v) => save('autoUpdate', v)}
          />
          <label className={!updates.available || !settings.autoUpdate ? 'setting disabled' : 'setting'}>
            <span className="setting-text">
              <span>{t('settings.updates.interval')}</span>
            </span>
            <select
              className="setting-select"
              value={settings.updateInterval}
              disabled={!updates.available || !settings.autoUpdate || saving === 'updateInterval'}
              onChange={(e) => save('updateInterval', Number(e.target.value))}
            >
              {UPDATE_INTERVALS.map((h) => (
                <option key={h} value={h}>
                  {intervalLabel(h)}
                </option>
              ))}
            </select>
          </label>
          <Switch
            label={t('settings.updates.autoDownload')}
            hint={t('settings.updates.autoDownload.hint')}
            checked={settings.autoDownload}
            disabled={!updates.available || saving === 'autoDownload'}
            onChange={(v) => save('autoDownload', v)}
          />
          <Switch
            label={t('settings.updates.installOnQuit')}
            hint={t('settings.updates.installOnQuit.hint')}
            checked={settings.installOnQuit}
            disabled={!updates.available || saving === 'installOnQuit'}
            onChange={(v) => save('installOnQuit', v)}
          />
          <Switch
            label={t('settings.updates.whatsNew')}
            checked={settings.showWhatsNew}
            disabled={saving === 'showWhatsNew'}
            onChange={(v) => save('showWhatsNew', v)}
          />
          <p className="meta">{t('settings.updates.safe')}</p>
        </section>

        <section className="settings-card">
          <h2>{t('app.sync.title')}</h2>
          <p className="meta">{t('settings.sync.hint')}</p>
          <CloudAccount sync={settings.sync} onSync={setSync} onError={onError} />
          {settings.sync.conflicts.length > 0 && (
            <div className="update-result warn-box">
              <p>{t('settings.sync.conflicts')}</p>
              <ul>
                {settings.sync.conflicts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <button className="ghost" onClick={openDataFolder}>
                {t('settings.sync.openFolder')}
              </button>
            </div>
          )}
        </section>

        <section className="settings-card">
          <h2>{t('settings.data')}</h2>
          <div className="setting-row">
            <span className="setting-text">
              <span>
                <code>{settings.dataFolder.active || settings.dataFolder.folder}</code>
                {settings.dataFolder.active && settings.dataFolder.active === settings.dataFolder.defaultFolder && (
                  <span className="meta"> · {t('settings.data.default')}</span>
                )}
              </span>
              <span className="meta">{t('settings.data.hint')}</span>
            </span>
            {!dataOpen && (
              <span className="button-group">
                <button className="ghost" onClick={openDataFolder} disabled={movingData}>
                  {t('settings.data.open')}
                </button>
                <button className="ghost" onClick={() => setDataOpen(true)} disabled={movingData}>
                  {t('settings.data.change')}
                </button>
              </span>
            )}
          </div>
          {settings.dataFolder.error && <p className="error-box">{settings.dataFolder.error}</p>}
          {dataOpen && (
            <div className="drive-folder">
              <label className="field">
                {t('settings.data.new')}
                <span className="drive-input">
                  <input
                    value={dataInput}
                    onChange={(e) => setDataInput(e.target.value)}
                    placeholder="D:\Lantern"
                    spellCheck={false}
                  />
                  {settings.canPickFolder && (
                    <button className="ghost" onClick={pickDataFolder} disabled={movingData}>
                      {t('settings.data.browse')}
                    </button>
                  )}
                </span>
              </label>
              {settings.dataFolder.defaultFolder &&
                settings.dataFolder.active !== settings.dataFolder.defaultFolder && (
                  <p className="meta">
                    {t('settings.data.defaultFolder')}{' '}
                    <button className="link" onClick={() => setDataInput(settings.dataFolder.defaultFolder as string)}>
                      {settings.dataFolder.defaultFolder}
                    </button>
                  </p>
                )}
              <p className="meta">{t('settings.data.move.hint')}</p>
              <div className="button-group">
                <button
                  className="primary"
                  onClick={() => moveData(dataInput.trim() || null)}
                  disabled={movingData || !dataInput.trim() || dataInput.trim() === settings.dataFolder.active}
                >
                  {movingData ? t('settings.data.moving') : t('settings.data.move')}
                </button>
                <button className="ghost" onClick={() => setDataOpen(false)} disabled={movingData}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="settings-card">
          <h2>{t('settings.startup')}</h2>
          <Switch
            label={t('settings.startup.autostart')}
            hint={autostart.available ? t('settings.startup.autostart.hint') : autostart.reason}
            checked={autostart.enabled}
            disabled={!autostart.available || saving === 'autostart'}
            onChange={(v) => save('autostart', v)}
          />
          {settings.canOpenInBrowser && (
            <div className="setting-row">
              <span className="setting-text">
                <span>{t('settings.startup.browser')}</span>
                <span className="meta">{t('settings.startup.browser.hint')}</span>
              </span>
              <button className="ghost" onClick={openInBrowser}>
                {t('settings.startup.browser.open')}
              </button>
            </div>
          )}
        </section>
        {windowSettings && <WindowCard initial={windowSettings} onError={onError} />}
        <HelpCard settings={settings} onError={onError} show={showHelp} />
        {support?.canHide && (
          <section className="settings-card">
            <h2>{t('settings.support')}</h2>
            <Switch
              label={t('settings.support.hide')}
              hint={t('settings.support.hide.hint')}
              checked={support.hidden}
              disabled={saving === 'support'}
              onChange={toggleSupport}
            />
          </section>
        )}
      </div>
    </div>
  );
}
