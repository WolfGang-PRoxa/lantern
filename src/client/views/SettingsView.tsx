import { useEffect, useState } from 'react';
import { api } from '../api';
import type { GithubAccess, Settings, SyncState, UpdateResult } from '../types';

// onSynced : des livres ont peut-être été reçus, l'application vérifie s'il faut les relire.
type Props = { onError: (msg: string) => void; onSynced?: () => void };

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

const SYNC_OK = new Set<SyncState['status']>(['ok', 'idle']);

export default function SettingsView({ onError, onSynced }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState('');
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<UpdateResult | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [access, setAccess] = useState<GithubAccess | null>(null);
  const [testing, setTesting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signError, setSignError] = useState('');
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    api.settings().then(setSettings, (e) => onError(e.message));
    testAccess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (key: 'autoUpdate' | 'autostart' | 'syncBooks', value: boolean) => {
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

  const syncNow = async () => {
    setSyncing(true);
    try {
      const sync = await api.sync();
      setSettings((cur) => (cur ? { ...cur, sync } : cur));
      onSynced?.();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSyncing(false);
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

  const signIn = async () => {
    setSigningIn(true);
    setSignError('');
    try {
      setAccess(await api.githubSignIn());
    } catch (e) {
      setSignError((e as Error).message);
      testAccess();
    } finally {
      setSigningIn(false);
    }
  };

  const signOut = async () => {
    setTesting(true);
    setSignError('');
    try {
      setAccess(await api.githubSignOut());
    } catch (e) {
      setSignError((e as Error).message);
    } finally {
      setTesting(false);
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
          hint="Au démarrage, Lantern passe à la dernière version publiée (release) sur GitHub. Le code poussé sans release n'est jamais installé. Les livres modifiés sur ce PC sont conservés."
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
        <h2>Synchronisation des livres</h2>
        <Switch
          label="Synchroniser mes livres entre mes PC"
          hint="Ce qui est envoyé avec « Commit et push » sur un PC (texte, storyboard, images, bible…) arrive sur les autres au lancement de Lantern, puis toutes les cinq minutes, sans attendre une nouvelle version. Le code de Lantern, lui, ne change qu'avec les releases. Désactivé : les livres des autres PC arrivent seulement lors d'un « Commit et push »."
          checked={settings.syncBooks}
          disabled={saving === 'syncBooks'}
          onChange={(v) => save('syncBooks', v)}
        />
        {settings.syncBooks && (
          <div className="setting-row">
            <span className="setting-text">
              <span className={SYNC_OK.has(settings.sync.status) ? '' : 'status-bad'}>
                {syncing ? 'Synchronisation…' : settings.sync.message || 'Pas encore synchronisé depuis le lancement.'}
              </span>
              {settings.sync.at && <span className="meta">Dernière synchronisation le {formatDate(settings.sync.at)}</span>}
            </span>
            <button className="ghost" onClick={syncNow} disabled={syncing}>
              {syncing ? 'Synchronisation…' : 'Synchroniser maintenant'}
            </button>
          </div>
        )}
        {settings.sync.conflicts.length > 0 && (
          <div className="update-result warn-box">
            <p>
              Lors de la mise en place, ces fichiers avaient changé à la fois sur ce PC et sur GitHub, de façon incompatible. La version de GitHub a été gardée ;
              celle de ce PC est mise de côté dans le dossier <code>.lantern-conflits</code> de Lantern :
            </p>
            <ul>
              {settings.sync.conflicts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="settings-card">
        <h2>Démarrage</h2>
        <Switch
          label="Lancer Lantern au démarrage de Windows"
          hint={autostart.available ? "Lantern démarre en arrière-plan à l'ouverture de la session : son icône dans la zone de notification ouvre la fenêtre." : autostart.reason}
          checked={autostart.enabled}
          disabled={!autostart.available || saving === 'autostart'}
          onChange={(v) => save('autostart', v)}
        />
      </section>

      <section className="settings-card">
        <h2>Compte GitHub</h2>
        <div className="setting-row">
          <span className="setting-text">
            <span className={access ? (access.ok ? 'status-ok' : 'status-bad') : 'meta'}>
              {signingIn ? 'Connexion en cours : terminer dans le navigateur…' : testing ? 'Vérification…' : access ? `● ${access.message}` : ''}
            </span>
            {access?.remote && <span className="meta">Dépôt : {access.remote}</span>}
          </span>
          <span className="button-group">
            {access?.connected ? (
              <>
                <button className="ghost" onClick={signIn} disabled={signingIn || testing || !access.canSignIn}>
                  Changer de compte
                </button>
                <button className="ghost" onClick={signOut} disabled={signingIn || testing}>
                  Se déconnecter
                </button>
              </>
            ) : (
              <button className="primary" onClick={signIn} disabled={signingIn || testing || (access !== null && !access.canSignIn)}>
                Se connecter avec GitHub
              </button>
            )}
          </span>
        </div>
        {signError && <p className="git-error">{signError}</p>}
        <p className="meta">
          La connexion sert aux mises à jour et au bouton « Commit et push ». Elle s'ouvre dans le navigateur, sur la session GitHub déjà ouverte : il suffit
          d'autoriser l'accès. Windows la garde ensuite dans son Gestionnaire d'identifiants, jamais dans le dépôt.
          {access && !access.canSignIn && access.reason !== 'no-repo' && ' Git Credential Manager (fourni avec Git pour Windows) est nécessaire pour se connecter.'}
        </p>
      </section>
    </div>
  );
}
