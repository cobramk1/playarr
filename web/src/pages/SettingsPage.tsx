import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import {
  ALL_PLATFORMS,
  api,
  formatPlatform,
  type Provider,
  type QualityProfile,
  type SystemStatus,
} from '../lib/api';
import { IndexersSettings } from '../components/IndexersSettings';
import { DownloadClientsSettings } from '../components/DownloadClientsSettings';

export function SettingsPage({
  status,
  onRefreshGlobal,
  onNotify,
}: {
  status: SystemStatus | null;
  onRefreshGlobal: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}) {
  const [section, setSection] = useState<
    'general' | 'metadata' | 'profiles' | 'indexers' | 'download_clients' | 'providers'
  >('general');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [profiles, setProfiles] = useState<QualityProfile[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfilePlatforms, setNewProfilePlatforms] = useState<string[]>(['win64', 'linux']);
  const [newProfileFormats, setNewProfileFormats] = useState('gog, itch, zip, 7z');

  const load = useCallback(async () => {
    const [s, profs, provs] = await Promise.all([
      api.getSettings(),
      api.getProfiles(),
      api.getProviders(),
    ]);
    const stringified: Record<string, string> = {};
    for (const [k, v] of Object.entries(s)) {
      stringified[k] = String(v ?? '');
    }
    setSettings(stringified);
    setProfiles(profs);
    setProviders(provs);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async (patch: Record<string, unknown>) => {
    try {
      await api.updateSettings(patch);
      onNotify('Settings saved');
      await load();
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    }
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    try {
      await api.createProfile({
        name: newProfileName.trim(),
        platformPriority: newProfilePlatforms.length ? newProfilePlatforms : ['win64'],
        formatPriority: newProfileFormats
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        preferCompleteEdition: true,
        autoTrackPatches: true,
      });
      setNewProfileName('');
      onNotify('Profile created');
      await load();
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create profile', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-sm text-slate-400">Configure metadata, profiles, providers, and library paths</p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {(
          [
            ['general', 'General & Media'],
            ['metadata', 'Metadata (IGDB)'],
            ['profiles', 'Quality Profiles'],
            ['indexers', 'Indexers'],
            ['download_clients', 'Download Clients'],
            ['providers', 'Providers'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setSection(key)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
              section === key
                ? 'bg-sky-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === 'general' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-base font-semibold text-white">Media Management</h2>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Naming Template</label>
              <input
                value={settings.naming_template || ''}
                onChange={(e) => setSettings({ ...settings, naming_template: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Watch Folder Scan Interval (seconds)</label>
              <input
                type="number"
                min={10}
                value={settings.watch_scan_interval_sec || '60'}
                onChange={(e) =>
                  setSettings({ ...settings, watch_scan_interval_sec: e.target.value })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={settings.auto_create_on_watch === 'true'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    auto_create_on_watch: e.target.checked ? 'true' : 'false',
                  })
                }
              />
              Auto-create game entries for unknown watch-folder files
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={settings.auto_approve_requests === 'true'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    auto_approve_requests: e.target.checked ? 'true' : 'false',
                  })
                }
              />
              Auto-approve new game requests (add directly to Library)
            </label>
            <button
              onClick={() =>
                saveSettings({
                  naming_template: settings.naming_template,
                  watch_scan_interval_sec: settings.watch_scan_interval_sec,
                  auto_create_on_watch: settings.auto_create_on_watch,
                  auto_approve_requests: settings.auto_approve_requests,
                })
              }
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
            >
              <Save className="h-4 w-4" /> Save
            </button>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-base font-semibold text-white">API Key & Paths</h2>
            <div>
              <label className="mb-1 block text-xs text-slate-400">API Key</label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={settings.api_key || ''}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200"
                />
                <button
                  onClick={() => saveSettings({ regenerate_api_key: true })}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200 hover:bg-slate-700"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Rotate
                </button>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={settings.auth_enabled === 'true'}
                onChange={(e) => saveSettings({ auth_enabled: e.target.checked ? 'true' : 'false' })}
              />
              Require X-Api-Key header on /api/v1 requests
            </label>
            {status && (
              <div className="space-y-1.5 rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-400">
                <div>Config: {status.storage.configDir}</div>
                <div>Watch:  {status.storage.watchDir}</div>
                <div>Library: {status.storage.libraryDir}</div>
                <div>DATs:   {status.storage.datsDir}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'metadata' && (
        <div className="max-w-2xl space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">IGDB v4 & SteamGridDB</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                status?.igdbMode === 'live'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {status?.igdbMode === 'live' ? 'Live IGDB Active' : 'Built-in Catalog Mode'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Register a free Twitch Developer app to enable live IGDB v4 metadata lookup. Without keys,
            Playarr uses its built-in catalog of popular PC & retro games.
          </p>
          <div>
            <label className="mb-1 block text-xs text-slate-400">IGDB Client ID</label>
            <input
              value={settings.igdb_client_id || ''}
              onChange={(e) => setSettings({ ...settings, igdb_client_id: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">IGDB Client Secret</label>
            <input
              type="password"
              value={settings.igdb_client_secret || ''}
              onChange={(e) => setSettings({ ...settings, igdb_client_secret: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">SteamGridDB API Key</label>
            <input
              type="password"
              value={settings.steamgriddb_api_key || ''}
              onChange={(e) => setSettings({ ...settings, steamgriddb_api_key: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
            />
          </div>
          <button
            onClick={() =>
              saveSettings({
                igdb_client_id: settings.igdb_client_id,
                igdb_client_secret: settings.igdb_client_secret,
                steamgriddb_api_key: settings.steamgriddb_api_key,
              })
            }
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            <Save className="h-4 w-4" /> Save Metadata Keys
          </button>
        </div>
      )}

      {section === 'profiles' && (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {profiles.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-start justify-between">
                  <h3 className="font-semibold text-white">{p.name}</h3>
                  <button
                    onClick={async () => {
                      await api.deleteProfile(p.id);
                      onNotify(`Deleted profile "${p.name}"`);
                      load();
                      onRefreshGlobal();
                    }}
                    className="text-slate-500 hover:text-rose-400"
                    title="Delete profile"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 text-xs text-slate-400">Platform Priority</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {p.platformPriority.map((pl) => (
                    <span key={pl} className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200">
                      {formatPlatform(pl)}
                    </span>
                  ))}
                </div>
                <div className="mt-3 text-xs text-slate-400">Formats</div>
                <div className="mt-1 text-xs uppercase text-slate-300">
                  {p.formatPriority.join(' > ')}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleCreateProfile}
            className="max-w-xl space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5"
          >
            <h3 className="text-sm font-semibold text-white">Create Quality Profile</h3>
            <input
              required
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder="Profile name (e.g. Linux Native First)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <div className="flex flex-wrap gap-1.5">
              {ALL_PLATFORMS.map((pl) => {
                const active = newProfilePlatforms.includes(pl);
                return (
                  <button
                    type="button"
                    key={pl}
                    onClick={() =>
                      setNewProfilePlatforms((prev) =>
                        prev.includes(pl) ? prev.filter((x) => x !== pl) : [...prev, pl]
                      )
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      active ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {formatPlatform(pl)}
                  </button>
                );
              })}
            </div>
            <input
              value={newProfileFormats}
              onChange={(e) => setNewProfileFormats(e.target.value)}
              placeholder="Preferred formats (comma separated)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add Profile
            </button>
          </form>
        </div>
      )}

      {section === 'indexers' && (
        <IndexersSettings onRefreshGlobal={onRefreshGlobal} onNotify={onNotify} />
      )}

      {section === 'download_clients' && (
        <DownloadClientsSettings onRefreshGlobal={onRefreshGlobal} onNotify={onNotify} />
      )}

      {section === 'providers' && (
        <div className="space-y-3">
          {providers.map((prov) => (
            <div
              key={prov.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white">{prov.name}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    {prov.type}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  Last sync: {prov.lastSyncAt ? new Date(prov.lastSyncAt).toLocaleString() : 'Never'}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={prov.enabled}
                    onChange={async (e) => {
                      await api.updateProvider(prov.id, { enabled: e.target.checked });
                      onNotify(`${prov.name} ${e.target.checked ? 'enabled' : 'disabled'}`);
                      load();
                    }}
                  />
                  Enabled
                </label>
                <button
                  onClick={async () => {
                    const res = await api.syncProvider(prov.id);
                    onNotify(
                      res.message ||
                        `Synced ${prov.name}: ${res.imported ?? 0} imported, ${res.skipped ?? 0} skipped`
                    );
                    load();
                    onRefreshGlobal();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Sync Now
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
