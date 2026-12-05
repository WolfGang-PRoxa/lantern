import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Account, Settings, Support, SyncMode, SyncState, Trash, UpdateState } from '../types';

// onSynced : des livres ont peut-être été reçus, l'application vérifie s'il faut les relire.
type Props = { onError: (msg: string) => void; onSynced?: () => void };

const formatDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '';

function Switch({
  checked,
  disabled,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className={disabled ? 'setting disabled' : 'setting'}>
      <span className="setting-text">
        <span>{label}</span>
        {hint && <span className="meta">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

// Fréquence de la recherche automatique des mises à jour (heures).
const UPDATE_INTERVALS = [1, 3, 6, 12, 24];
const intervalLabel = (h: number) =>
  h === 1 ? 'Toutes les heures' : h === 24 ? 'Une fois par jour' : `Toutes les ${h} heures`;

// Phrase décrivant l'état des mises à jour.
function updateLine(u: UpdateState, s: Settings): string {
  switch (u.state) {
    case 'checking':
      return 'Recherche d’une mise à jour…';
    case 'up-to-date':
      return 'Lantern est à jour.';
    case 'available':
      return s.autoDownload ? `Version ${u.version} disponible : téléchargement…` : `Version ${u.version} disponible.`;
    case 'downloading':
      return `Téléchargement de la version ${u.version ?? ''} : ${u.percent ?? 0} %`;
    case 'downloaded':
      return s.installOnQuit
        ? `Version ${u.version} prête : elle s’installe à la fermeture de Lantern, ou tout de suite avec « Redémarrer pour installer ».`
        : `Version ${u.version} prête : « Redémarrer pour installer ».`;
    case 'error':
      return `La mise à jour n’a pas abouti : ${u.message ?? 'erreur inconnue'}`;
    case 'unavailable':
      return u.message ?? 'Mises à jour indisponibles.';
    default:
      return '';
  }
}

const SYNC_OK = new Set<SyncState['status']>(['ok', 'idle', 'syncing', 'drive']);

const SYNC_MODES: { id: SyncMode; label: string; hint: string }[] = [
  {
    id: 'cloud',
    label: 'Avec le service de Lantern (compte GitHub)',
    hint: "Chaque enregistrement (texte, storyboard, images, bible…) part quelques secondes plus tard et arrive sur tes autres PC connectés au même compte GitHub : au lancement de Lantern, puis toutes les cinq minutes. Les livres sont gardés sur le service de Lantern (lantern.romainpiau.dev), 1 Go par compte. Si un fichier a été modifié sur deux PC à la fois, rien n'est perdu : la version de ce PC est gardée, celle de l'autre PC est mise de côté dans le dossier « conflits ».",
  },
  {
    id: 'drive',
    label: 'Avec un dossier Google Drive',
    hint: "Les livres sont rangés dans un dossier de Google Drive sur ce PC ; Google Drive pour ordinateur les fait passer sur les autres PC, sans le service de Lantern. Attention : si le même livre est modifié sur deux PC avant que Drive ait fait passer les changements, c'est Google Drive qui tranche, sans rien demander (en général, le dernier enregistrement l'emporte).",
  },
  {
    id: 'off',
    label: 'Aucune',
    hint: "Les livres restent sur ce PC : rien n'est envoyé ni reçu.",
  },
];

const formatBytes = (n: number) =>
  n >= 1024 ** 3
    ? `${(n / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go`
    : n >= 1024 ** 2
      ? `${(n / 1024 ** 2).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
      : `${Math.max(1, Math.round(n / 1024))} Ko`;

/** Compte de synchronisation (service de Lantern) : connexion avec GitHub, espace utilisé, PC connectés, corbeille. */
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
  const [waiting, setWaiting] = useState(false);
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
      if (a?.connected) {
        setAccount(a);
        setWaiting(false);
        api.syncState().then(onSync, () => {});
      } else if (Date.now() > until) setWaiting(false);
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

  const signIn = (choose = false) =>
    run('signin', async () => {
      const { url } = await api.signIn(choose);
      window.open(url, '_blank', 'noopener');
      setWaiting(true);
    });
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

  if (!account) return <p className="meta">Lecture du compte…</p>;

  if (!account.connected)
    return (
      <div className="cloud-account">
        <div className="setting-row">
          <span className="setting-text">
            <span>{waiting ? 'Connexion en cours : termine-la dans le navigateur…' : "Ce PC n'est pas connecté."}</span>
            <span className="meta">
              Connecte-toi avec ton compte GitHub, le même sur chacun de tes PC : leurs livres se retrouvent ensemble.
              La page de GitHub s'ouvre dans le navigateur ; Lantern n'y demande que ton nom de compte, aucun accès à
              tes dépôts.
            </span>
          </span>
          <button className="primary" onClick={() => signIn()} disabled={busy === 'signin'}>
            {waiting ? 'Rouvrir la page de connexion' : 'Se connecter avec GitHub'}
          </button>
        </div>
        {account.message && <p className="error-box">{account.message}</p>}
      </div>
    );

  const thisDevice = typeof account.appareil === 'string' ? account.appareil : account.appareil?.id;
  const used = account.utilise ?? 0;
  const quota = account.quota ?? 0;
  return (
    <div className="cloud-account">
      <div className="setting-row">
        <span className="setting-text">
          <span className={SYNC_OK.has(sync.status) ? '' : 'status-bad'}>
            {busy === 'sync' || sync.status === 'syncing'
              ? 'Synchronisation…'
              : sync.message || 'Pas encore synchronisé depuis le lancement.'}
          </span>
          <span className="meta">
            Compte GitHub : <strong>{account.compte?.login}</strong>
            {sync.at && ` · dernière synchronisation le ${formatDate(sync.at)}`}
          </span>
          {account.online === false && account.message && <span className="meta">{account.message}</span>}
        </span>
        <span className="button-group">
          <button className="ghost" onClick={syncNow} disabled={!!busy || sync.status === 'syncing'}>
            Synchroniser maintenant
          </button>
        </span>
      </div>
      {quota > 0 && (
        <div className="quota">
          <div className="quota-bar" aria-hidden>
            <span style={{ width: `${Math.min(100, (used / quota) * 100)}%` }} />
          </div>
          <span className="meta">
            {formatBytes(used)} utilisés sur {formatBytes(quota)}
          </span>
        </div>
      )}
      {account.appareils && account.appareils.length > 0 && (
        <>
          <h3>PC connectés</h3>
          <ul className="device-list">
            {account.appareils.map((d) => (
              <li key={d.id}>
                <span className="setting-text">
                  <span>
                    {d.nom}
                    {d.id === thisDevice && <span className="meta"> · ce PC</span>}
                  </span>
                  <span className="meta">Vu le {formatDate(d.vu)}</span>
                </span>
                {d.id !== thisDevice && (
                  <button className="ghost small" onClick={() => removeDevice(d.id)} disabled={!!busy}>
                    Déconnecter
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="button-group">
        <button className="ghost" onClick={trash ? () => setTrash(null) : showTrash} disabled={busy === 'trash'}>
          {trash ? 'Masquer la corbeille' : 'Corbeille'}
        </button>
        <button className="ghost" onClick={() => signIn(true)} disabled={!!busy}>
          Changer de compte
        </button>
        <button className="ghost" onClick={signOut} disabled={!!busy}>
          Déconnecter ce PC
        </button>
      </div>
      {waiting && <p className="meta">Connexion en cours : termine-la dans le navigateur…</p>}
      {trash && (
        <div className="trash">
          <p className="meta">
            Fichiers supprimés depuis moins de {trash.jours} jours, sur l'un de tes PC. « Récupérer » les remet en place
            sur tous.
          </p>
          {trash.fichiers.length ? (
            <ul className="device-list">
              {trash.fichiers.map((f) => (
                <li key={f.chemin}>
                  <span className="setting-text">
                    <span className="trash-path">{f.chemin.replace(/^books\//, '')}</span>
                    <span className="meta">
                      Supprimé le {formatDate(f.modifie)} · {formatBytes(f.taille)}
                    </span>
                  </span>
                  <button className="ghost small" onClick={() => restore(f.chemin)} disabled={!!busy}>
                    Récupérer
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="meta">La corbeille est vide.</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function SettingsView({ onError, onSynced }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState('');
  const [updating, setUpdating] = useState('');
  const [support, setSupport] = useState<Support | null>(null);
  const [driveOpen, setDriveOpen] = useState(false);
  const [folder, setFolder] = useState('');
  // Dossier des données (livres) : saisie et déplacement en cours.
  const [dataInput, setDataInput] = useState('');
  const [dataOpen, setDataOpen] = useState(false);
  const [movingData, setMovingData] = useState(false);

  useEffect(() => {
    api.settings().then(
      (s) => {
        setSettings(s);
        setFolder(s.driveFolder || s.driveSuggestions[0] || '');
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

  type SettingKey = 'autoUpdate' | 'autoDownload' | 'installOnQuit' | 'showWhatsNew' | 'autostart' | 'syncBooks';
  const save = async (key: SettingKey | 'updateInterval', value: boolean | number) => {
    setSaving(key);
    try {
      setSettings(await api.saveSettings({ [key]: value }));
      if (key === 'syncBooks') onSynced?.();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving('');
    }
  };

  const chooseMode = async (syncMode: SyncMode, driveFolder?: string) => {
    setSaving('syncMode');
    try {
      const s = await api.saveSettings({ syncMode, driveFolder });
      setSettings(s);
      if (s.driveFolder) setFolder(s.driveFolder);
      setDriveOpen(false);
      onSynced?.();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving('');
    }
  };

  const pickFolder = async () => {
    try {
      const { folder: picked } = await api.pickFolder();
      if (picked) setFolder(picked);
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const pickDataFolder = async () => {
    try {
      const { folder: picked } = await api.pickFolder('data');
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

  const openInBrowser = async () => {
    try {
      await api.openInBrowser();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  if (!settings) return <div className="loading">Chargement…</div>;
  const { version, autostart, updates } = settings;

  return (
    <div className="settings">
      <h1>Paramètres</h1>
      <p className="hint">Ces réglages concernent seulement ce PC.</p>

      <section className="settings-card">
        <h2>Mises à jour</h2>
        <div className="setting-row">
          <span className="setting-text">
            <span>Version installée : {version}</span>
            {updateLine(updates, settings) && (
              <span className={updates.state === 'error' ? 'status-bad' : 'meta'}>{updateLine(updates, settings)}</span>
            )}
            {settings.lastCheck && updates.state !== 'checking' && (
              <span className="meta">Dernière recherche le {formatDate(settings.lastCheck.at)}</span>
            )}
          </span>
          {updates.available && (
            <span className="button-group">
              {updates.state === 'downloaded' && (
                <button className="primary" onClick={() => updateAction('install')} disabled={!!updating}>
                  {updating === 'install' ? 'Installation…' : 'Redémarrer pour installer'}
                </button>
              )}
              {(updates.state === 'available' || (updates.state === 'error' && updates.version)) &&
                !settings.autoDownload && (
                  <button className="primary" onClick={() => updateAction('download')} disabled={!!updating}>
                    Télécharger
                  </button>
                )}
              <button
                className="ghost"
                onClick={() => updateAction('check')}
                disabled={!!updating || updateBusy || updates.state === 'downloaded'}
              >
                {updates.state === 'checking' ? 'Recherche…' : 'Rechercher maintenant'}
              </button>
            </span>
          )}
        </div>
        {updates.state === 'downloading' && (
          <progress className="update-progress" max={100} value={updates.percent ?? 0} />
        )}
        <Switch
          label="Rechercher les mises à jour automatiquement"
          hint="Au lancement de Lantern, puis à intervalle régulier et à la sortie de veille. Seules les versions publiées (releases) sont proposées."
          checked={settings.autoUpdate}
          disabled={!updates.available || saving === 'autoUpdate'}
          onChange={(v) => save('autoUpdate', v)}
        />
        <label className={!updates.available || !settings.autoUpdate ? 'setting disabled' : 'setting'}>
          <span className="setting-text">
            <span>Fréquence de la recherche</span>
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
          label="Télécharger les mises à jour en arrière-plan"
          hint="Seuls les morceaux modifiés de l’application sont téléchargés. Désactivé : le bouton « Télécharger » apparaît quand une version est trouvée."
          checked={settings.autoDownload}
          disabled={!updates.available || saving === 'autoDownload'}
          onChange={(v) => save('autoDownload', v)}
        />
        <Switch
          label="Installer à la fermeture de Lantern"
          hint="La mise à jour téléchargée s’installe quand Lantern se ferme (« Quitter Lantern »). « Redémarrer pour installer » l’installe tout de suite, ici ou depuis l’icône de la zone de notification."
          checked={settings.installOnQuit}
          disabled={!updates.available || saving === 'installOnQuit'}
          onChange={(v) => save('installOnQuit', v)}
        />
        <Switch
          label="Afficher les nouveautés après une mise à jour"
          checked={settings.showWhatsNew}
          disabled={saving === 'showWhatsNew'}
          onChange={(v) => save('showWhatsNew', v)}
        />
        <p className="meta">
          Les livres (dossier des données) et ces réglages ne sont jamais touchés par une mise à jour ni par une
          désinstallation.
        </p>
      </section>

      <section className="settings-card">
        <h2>Synchronisation des livres</h2>
        <div className="sync-modes" role="radiogroup" aria-label="Synchronisation des livres">
          {SYNC_MODES.map((m) => (
            <label key={m.id} className={settings.syncMode === m.id ? 'sync-mode active' : 'sync-mode'}>
              <input
                type="radio"
                name="sync-mode"
                checked={settings.syncMode === m.id}
                disabled={saving === 'syncMode'}
                onChange={() => (m.id === 'drive' ? setDriveOpen(true) : chooseMode(m.id))}
              />
              <span className="setting-text">
                <span>{m.label}</span>
                <span className="meta">{m.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {(driveOpen || settings.syncMode === 'drive') && (
          <div className="drive-folder">
            <label className="field">
              Dossier Google Drive où ranger les livres (le même sur chaque PC)
              <span className="drive-input">
                <input
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  placeholder="G:\Mon Drive\Lantern"
                  spellCheck={false}
                />
                {settings.canPickFolder && (
                  <button className="ghost" onClick={pickFolder} disabled={saving === 'syncMode'}>
                    Parcourir…
                  </button>
                )}
              </span>
            </label>
            {settings.driveSuggestions.length > 0 && (
              <p className="meta">
                Trouvé sur ce PC :{' '}
                {settings.driveSuggestions.map((d) => (
                  <button key={d} className="link" onClick={() => setFolder(d)}>
                    {d}
                  </button>
                ))}
              </p>
            )}
            <p className="meta">
              Google Drive pour ordinateur doit être installé et connecté sur chaque PC. Les livres de ce PC qui ne sont
              pas encore dans le dossier y sont copiés ; ceux qui y sont déjà (venus d'un autre PC) sont gardés tels
              quels.
            </p>
            <p className="drive-warning">
              Conflits : avec Google Drive, Lantern ne peut pas fusionner deux versions d'un même fichier. Si un livre
              est modifié sur deux PC avant que Drive ait fait passer les changements, c'est Drive qui tranche (en
              général, le dernier enregistrement l'emporte et l'autre version est perdue ou gardée à part par Drive).
              Avec le service de Lantern, les deux versions sont gardées.
            </p>
            <div className="button-group">
              <button
                className="primary"
                onClick={() => chooseMode('drive', folder)}
                disabled={
                  saving === 'syncMode' ||
                  !folder.trim() ||
                  (settings.syncMode === 'drive' && folder.trim() === settings.driveFolder)
                }
              >
                {settings.syncMode === 'drive' ? 'Changer de dossier' : 'Utiliser ce dossier'}
              </button>
              {settings.syncMode !== 'drive' && (
                <button className="ghost" onClick={() => setDriveOpen(false)}>
                  Annuler
                </button>
              )}
            </div>
          </div>
        )}
        {settings.syncMode === 'cloud' && <CloudAccount sync={settings.sync} onSync={setSync} onError={onError} />}
        {settings.syncMode === 'drive' && (
          <div className="setting-row">
            <span className="setting-text">
              <span className={SYNC_OK.has(settings.sync.status) ? '' : 'status-bad'}>{settings.sync.message}</span>
            </span>
          </div>
        )}
        {settings.sync.conflicts.length > 0 && (
          <div className="update-result warn-box">
            <p>
              Ces fichiers ont été modifiés sur deux PC à la fois. Rien n'est perdu : la version de ce PC est gardée,
              celle de l'autre PC est mise de côté dans le dossier <code>conflits</code> du dossier des livres, pour y
              reprendre ce qui manque :
            </p>
            <ul>
              {settings.sync.conflicts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <button className="ghost" onClick={openDataFolder}>
              Ouvrir le dossier des livres
            </button>
          </div>
        )}
      </section>

      <section className="settings-card">
        <h2>Dossier des livres</h2>
        <div className="setting-row">
          <span className="setting-text">
            <span>
              <code>{settings.dataFolder.active || settings.dataFolder.folder}</code>
              {settings.dataFolder.active && settings.dataFolder.active === settings.dataFolder.defaultFolder && (
                <span className="meta"> · par défaut</span>
              )}
            </span>
            <span className="meta">
              Les livres de ce PC (textes, storyboard, images, bible…) vivent ici, hors du dossier d'installation de
              Lantern : désinstaller ou réinstaller Lantern ne les efface pas.
              {settings.syncMode === 'drive' &&
                ' En mode Google Drive, les livres utilisés sont ceux du dossier Google Drive.'}
            </span>
          </span>
          {!dataOpen && (
            <span className="button-group">
              <button className="ghost" onClick={openDataFolder} disabled={movingData}>
                Ouvrir le dossier
              </button>
              <button className="ghost" onClick={() => setDataOpen(true)} disabled={movingData}>
                Changer de dossier
              </button>
            </span>
          )}
        </div>
        {settings.dataFolder.error && <p className="error-box">{settings.dataFolder.error}</p>}
        {dataOpen && (
          <div className="drive-folder">
            <label className="field">
              Nouveau dossier pour les livres (vide ou pas encore créé)
              <span className="drive-input">
                <input
                  value={dataInput}
                  onChange={(e) => setDataInput(e.target.value)}
                  placeholder="D:\Lantern"
                  spellCheck={false}
                />
                {settings.canPickFolder && (
                  <button className="ghost" onClick={pickDataFolder} disabled={movingData}>
                    Parcourir…
                  </button>
                )}
              </span>
            </label>
            {settings.dataFolder.defaultFolder && settings.dataFolder.active !== settings.dataFolder.defaultFolder && (
              <p className="meta">
                Dossier par défaut :{' '}
                <button className="link" onClick={() => setDataInput(settings.dataFolder.defaultFolder as string)}>
                  {settings.dataFolder.defaultFolder}
                </button>
              </p>
            )}
            <p className="meta">
              Les livres y sont déplacés : copiés, vérifiés (même liste de fichiers, mêmes tailles), puis supprimés de
              l'ancien dossier. Rien ne reste en double.
            </p>
            <div className="button-group">
              <button
                className="primary"
                onClick={() => moveData(dataInput.trim() || null)}
                disabled={movingData || !dataInput.trim() || dataInput.trim() === settings.dataFolder.active}
              >
                {movingData ? 'Déplacement…' : 'Déplacer les livres ici'}
              </button>
              <button className="ghost" onClick={() => setDataOpen(false)} disabled={movingData}>
                Annuler
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="settings-card">
        <h2>Démarrage</h2>
        <Switch
          label="Lancer Lantern au démarrage de Windows"
          hint={
            autostart.available
              ? "Lantern démarre en arrière-plan à l'ouverture de la session. Fermer sa fenêtre la laisse aussi ouverte en arrière-plan : son icône dans la zone de notification la rouvre."
              : autostart.reason
          }
          checked={autostart.enabled}
          disabled={!autostart.available || saving === 'autostart'}
          onChange={(v) => save('autostart', v)}
        />
        {settings.canOpenInBrowser && (
          <div className="setting-row">
            <span className="setting-text">
              <span>Ouvrir Lantern dans le navigateur</span>
              <span className="meta">
                Les mêmes livres, dans le navigateur habituel, tant que Lantern est lancé (aussi depuis l’icône de la
                zone de notification).
              </span>
            </span>
            <button className="ghost" onClick={openInBrowser}>
              Ouvrir dans le navigateur
            </button>
          </div>
        )}
      </section>
      {support?.canHide && (
        <section className="settings-card">
          <h2>Soutien</h2>
          <Switch
            label="Masquer le bouton « Soutenir » (Buy Me a Coffee)"
            hint="Réglage réservé au propriétaire de Lantern. Il vaut pour toutes les applications de WolfGang-PRoxa sur ce PC qui ont ce bouton."
            checked={support.hidden}
            disabled={saving === 'support'}
            onChange={toggleSupport}
          />
        </section>
      )}
    </div>
  );
}
