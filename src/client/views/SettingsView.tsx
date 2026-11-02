import { useEffect, useState } from 'react';
import { api } from '../api';
import type { GithubAccess, Settings, UpdateResult } from '../types';

type Props = { onError: (msg: string) => void };

const formatDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '';

function Switch({ checked, disabled, onChange, label, hint }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className={disabled ? 'setting disabled' : 'setting'}>
      <span className="setting-text">
        <span>{label}</span>
        {hint && <span className="meta">{hint}</span>}
      </span>
      <input type="checkbox" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

// Attend que Lantern réponde de nouveau après une relance, puis recharge la page.
async function waitForRestart() {
  await new Promise((r) => setTimeout(r, 1500));
  for (let i = 0; i < 90; i++) {
    try {
      await api.settings();
      window.location.reload();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

export default function SettingsView({ onError }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState('');
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<UpdateResult | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [access, setAccess] = useState<GithubAccess | null>(null);
  const [testing, setTesting] = useState(false);
  const [token, setToken] = useState('');
  const [savingToken, setSavingToken] = useState(false);
  const [tokenError, setTokenError] = useState('');

  useEffect(() => {
    api.settings().then(setSettings, (e) => onError(e.message));
    testAccess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (key: 'autoUpdate' | 'autostart', value: boolean) => {
    setSaving(key);
    try {
      setSettings(await api.saveSettings({ [key]: value }));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving('');
    }
  };

  const checkUpdate = async () => {
    setChecking(true);
    setUpdate(null);
    try {
      setUpdate(await api.update());
      setSettings(await api.settings());
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };

  const restart = async () => {
    setRestarting(true);
    try {
      await api.restart();
      await waitForRestart();
    } catch (e) {
      setRestarting(false);
      onError((e as Error).message);
    }
  };

  async function testAccess() {
    setTesting(true);
    try {
      setAccess(await api.github());
    } catch (e) {
      setAccess({ ok: false, message: (e as Error).message });
    } finally {
      setTesting(false);
    }
  }

  const saveToken = async () => {
    setSavingToken(true);
    setTokenError('');
    try {
      const result = await api.saveGithubToken(token);
      setAccess(result);
      if (result.ok) setToken('');
      else setTokenError(result.message);
    } catch (e) {
      setTokenError((e as Error).message);
    } finally {
      setSavingToken(false);
    }
  };

  if (!settings) return <div className="loading">Chargement…</div>;
  const { version, autostart } = settings;

  return (
    <div className="settings">
      <h1>Paramètres</h1>
      <p className="hint">Ces réglages concernent seulement ce PC.</p>

      <section className="settings-card">
        <h2>Mises à jour</h2>
        <Switch
          label="Mettre à jour Lantern à chaque lancement"
          hint="Au démarrage, Lantern récupère la dernière version sur GitHub. Les livres modifiés sur ce PC sont conservés."
          checked={settings.autoUpdate}
          disabled={saving === 'autoUpdate'}
          onChange={(v) => save('autoUpdate', v)}
        />
        <div className="setting-row">
          <span className="setting-text">
            <span>
              Version installée : {version.app}
              {version.commit && <span className="meta"> · {version.commit}{version.date && ` du ${formatDate(version.date)}`}</span>}
            </span>
            {settings.lastCheck && (
              <span className="meta">
                Dernière vérification le {formatDate(settings.lastCheck.at)} : {settings.lastCheck.message}
              </span>
            )}
          </span>
          <button className="ghost" onClick={checkUpdate} disabled={checking || restarting}>
            {checking ? 'Recherche…' : 'Rechercher une mise à jour'}
          </button>
        </div>
        {update && (
          <div className={update.status === 'updated' || update.status === 'up-to-date' ? 'update-result' : 'update-result warn-box'}>
            <p>{update.message}</p>
            {update.commits.length > 0 && (
              <ul>
                {update.commits.map((c) => (
                  <li key={c.hash}>{c.subject}</li>
                ))}
              </ul>
            )}
            {update.restartNeeded ? (
              settings.canRestart ? (
                <button className="primary" onClick={restart} disabled={restarting}>
                  {restarting ? 'Relance…' : 'Relancer Lantern'}
                </button>
              ) : (
                <p className="meta">Fermer puis relancer Lantern pour utiliser la nouvelle version.</p>
              )
            ) : (
              update.reloadNeeded && (
                <button className="primary" onClick={() => window.location.reload()}>
                  Recharger l'interface
                </button>
              )
            )}
          </div>
        )}
      </section>

      <section className="settings-card">
        <h2>Démarrage</h2>
        <Switch
          label="Lancer Lantern au démarrage de Windows"
          hint={autostart.available ? "Lantern s'ouvre dans sa fenêtre à l'ouverture de la session." : autostart.reason}
          checked={autostart.enabled}
          disabled={!autostart.available || saving === 'autostart'}
          onChange={(v) => save('autostart', v)}
        />
      </section>

      <section className="settings-card">
        <h2>Accès à GitHub</h2>
        <div className="setting-row">
          <span className="setting-text">
            <span className={access ? (access.ok ? 'status-ok' : 'status-bad') : 'meta'}>
              {testing ? 'Test de la connexion…' : access ? `● ${access.message}` : ''}
            </span>
            {access?.remote && <span className="meta">Dépôt : {access.remote}</span>}
          </span>
          <button className="ghost" onClick={testAccess} disabled={testing}>
            Tester
          </button>
        </div>
        <p className="meta">
          Le jeton GitHub sert aux mises à jour et au bouton « Commit et push ». Il est gardé par Git dans le gestionnaire d'identifiants de Windows, jamais dans le
          dépôt.
        </p>
        <div className="token-row">
          <input
            type="password"
            placeholder="Coller un nouveau jeton (github_pat_…)"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button className="primary" onClick={saveToken} disabled={!token.trim() || savingToken}>
            {savingToken ? 'Vérification…' : 'Enregistrer le jeton'}
          </button>
        </div>
        {tokenError && <p className="git-error">{tokenError}</p>}
        <details className="token-help">
          <summary>Créer un jeton GitHub</summary>
          <ol>
            <li>
              Sur GitHub, ouvrir{' '}
              <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                Settings › Developer settings › Personal access tokens › Fine-grained tokens › Generate new token
              </a>
              .
            </li>
            <li>Nom : « Lantern PC » ; expiration : au choix (un an par exemple, il faudra alors en recoller un nouveau ici).</li>
            <li>
              Repository access : <b>Only select repositories</b>, puis choisir <b>lantern</b>.
            </li>
            <li>
              Permissions › Repository permissions › <b>Contents : Read and write</b> (lecture pour les mises à jour, écriture pour « Commit et push »).
            </li>
            <li>Generate token, copier le jeton (il n'est affiché qu'une fois), puis le coller ci-dessus.</li>
          </ol>
        </details>
      </section>
    </div>
  );
}
