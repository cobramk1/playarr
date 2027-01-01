import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FlaskConical,
  Pencil,
  Plus,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api, type DownloadClient } from '../lib/api';

const CLIENT_PRESETS: Array<{
  implementation: DownloadClient['implementation'];
  label: string;
  description: string;
  protocol: DownloadClient['protocol'];
  defaultPort: number;
  usesAuth: 'userpass' | 'apikey' | 'token' | 'none';
}> = [
  {
    implementation: 'qbittorrent',
    label: 'qBittorrent',
    description: 'Torrent client via Web UI API',
    protocol: 'torrent',
    defaultPort: 8080,
    usesAuth: 'userpass',
  },
  {
    implementation: 'transmission',
    label: 'Transmission',
    description: 'Torrent client via JSON-RPC',
    protocol: 'torrent',
    defaultPort: 9091,
    usesAuth: 'userpass',
  },
  {
    implementation: 'sabnzbd',
    label: 'SABnzbd',
    description: 'Usenet downloader via API key',
    protocol: 'usenet',
    defaultPort: 8080,
    usesAuth: 'apikey',
  },
  {
    implementation: 'nzbget',
    label: 'NZBGet',
    description: 'Usenet downloader via JSON-RPC',
    protocol: 'usenet',
    defaultPort: 6789,
    usesAuth: 'userpass',
  },
  {
    implementation: 'aria2',
    label: 'Aria2',
    description: 'HTTP / Torrent / Metalink RPC',
    protocol: 'http',
    defaultPort: 6800,
    usesAuth: 'token',
  },
  {
    implementation: 'blackhole',
    label: 'Blackhole / Watch Folder',
    description: 'Save .magnet / .torrent / .nzb / file to disk',
    protocol: 'torrent',
    defaultPort: 0,
    usesAuth: 'none',
  },
];

interface FormState {
  id?: number;
  name: string;
  protocol: DownloadClient['protocol'];
  implementation: DownloadClient['implementation'];
  host: string;
  port: number;
  useSsl: boolean;
  urlBase: string;
  username: string;
  password: string;
  apiKey: string;
  category: string;
  downloadDir: string;
  enabled: boolean;
  priority: number;
  removeCompleted: boolean;
}

const emptyForm = (preset = CLIENT_PRESETS[0]): FormState => ({
  name: '',
  protocol: preset.protocol,
  implementation: preset.implementation,
  host: 'localhost',
  port: preset.defaultPort,
  useSsl: false,
  urlBase: '',
  username: '',
  password: '',
  apiKey: '',
  category: 'playarr',
  downloadDir: '',
  enabled: true,
  priority: 1,
  removeCompleted: false,
});

export function DownloadClientsSettings({
  onRefreshGlobal,
  onNotify,
}: {
  onRefreshGlobal: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}) {
  const [clients, setClients] = useState<DownloadClient[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [testing, setTesting] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const data = await api.getDownloadClients();
    setClients(data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setForm(emptyForm(CLIENT_PRESETS[0]));
    setTestResult(null);
    setModalOpen(true);
  };

  const openEdit = (c: DownloadClient) => {
    setForm({
      id: c.id,
      name: c.name,
      protocol: c.protocol,
      implementation: c.implementation,
      host: c.host,
      port: c.port,
      useSsl: c.useSsl,
      urlBase: c.urlBase,
      username: c.username,
      password: c.password,
      apiKey: c.apiKey,
      category: c.category,
      downloadDir: c.downloadDir,
      enabled: c.enabled,
      priority: c.priority,
      removeCompleted: c.removeCompleted,
    });
    setTestResult(null);
    setModalOpen(true);
  };

  const handleTestForm = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testDownloadClient({ ...form });
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : 'Test failed' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        protocol: form.protocol,
        implementation: form.implementation,
        host: form.host.trim(),
        port: Number(form.port) || 0,
        useSsl: form.useSsl,
        urlBase: form.urlBase.trim(),
        username: form.username.trim(),
        password: form.password,
        apiKey: form.apiKey,
        category: form.category.trim(),
        downloadDir: form.downloadDir.trim(),
        enabled: form.enabled,
        priority: Number(form.priority) || 1,
        removeCompleted: form.removeCompleted,
      };
      if (form.id) {
        await api.updateDownloadClient(form.id, payload);
        onNotify(`Updated client "${payload.name}"`);
      } else {
        await api.createDownloadClient(payload);
        onNotify(`Added client "${payload.name}"`);
      }
      setModalOpen(false);
      await load();
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save client', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestSaved = async (c: DownloadClient) => {
    setTestingId(c.id);
    try {
      const res = await api.testSavedDownloadClient(c.id);
      onNotify(`${c.name}: ${res.message}`, res.ok ? 'info' : 'error');
      await load();
    } finally {
      setTestingId(null);
    }
  };

  const activePreset =
    CLIENT_PRESETS.find((p) => p.implementation === form.implementation) || CLIENT_PRESETS[0];
  const isBlackhole = form.implementation === 'blackhole';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Download Clients</h2>
          <p className="text-xs text-slate-400">
            Configure qBittorrent, Transmission, SABnzbd, NZBGet, Aria2, or a Blackhole watch folder.
          </p>
        </div>
        <button
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
        >
          <Plus className="h-4 w-4" /> Add Download Client
        </button>
      </div>

      {clients.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-12 text-center">
          <Download className="mb-3 h-7 w-7 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">No download clients configured</p>
          <p className="mt-1 max-w-sm text-xs text-slate-400">
            Add a download client so Playarr can send grabbed releases automatically.
          </p>
          <button
            onClick={openAdd}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" /> Add your first client
          </button>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {clients.map((c) => (
            <div
              key={c.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-white">{c.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
                      {c.implementation}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                      {c.protocol}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                    {c.implementation === 'blackhole'
                      ? c.downloadDir || '(default watch folder)'
                      : `${c.useSsl ? 'https' : 'http'}://${c.host}:${c.port}${c.urlBase ? `/${c.urlBase.replace(/^\/+/, '')}` : ''}`}
                  </div>
                </div>
                <span className="shrink-0 rounded bg-slate-950 px-2 py-0.5 text-[10px] text-slate-400 ring-1 ring-slate-800">
                  Priority {c.priority}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={async (e) => {
                      await api.updateDownloadClient(c.id, {
                        name: c.name,
                        protocol: c.protocol,
                        implementation: c.implementation,
                        host: c.host,
                        port: c.port,
                        useSsl: c.useSsl,
                        urlBase: c.urlBase,
                        username: c.username,
                        password: c.password,
                        apiKey: c.apiKey,
                        category: c.category,
                        downloadDir: c.downloadDir,
                        enabled: e.target.checked,
                        priority: c.priority,
                        removeCompleted: c.removeCompleted,
                      });
                      onNotify(`${c.name} ${e.target.checked ? 'enabled' : 'disabled'}`);
                      await load();
                    }}
                  />
                  Enabled
                </label>
                {c.category && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                    Category: {c.category}
                  </span>
                )}
                {c.lastTestOk !== null && (
                  <span
                    className={`ml-auto inline-flex items-center gap-1 ${
                      c.lastTestOk ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                    title={c.lastTestMessage || ''}
                  >
                    {c.lastTestOk ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    {c.lastTestOk ? 'Connected' : 'Error'}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-800/70 pt-2.5">
                <button
                  onClick={() => handleTestSaved(c)}
                  disabled={testingId === c.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  {testingId === c.id ? 'Testing...' : 'Test'}
                </button>
                <button
                  onClick={() => openEdit(c)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  onClick={async () => {
                    if (!window.confirm(`Delete download client "${c.name}"?`)) return;
                    await api.deleteDownloadClient(c.id);
                    onNotify(`Deleted download client "${c.name}"`);
                    await load();
                    onRefreshGlobal();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <h3 className="text-lg font-semibold text-white">
                {form.id ? 'Edit Download Client' : 'Add Download Client'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 overflow-y-auto p-5 text-sm">
              {!form.id && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {CLIENT_PRESETS.map((preset) => {
                    const active = form.implementation === preset.implementation;
                    return (
                      <button
                        type="button"
                        key={preset.implementation}
                        onClick={() =>
                          setForm({
                            ...form,
                            implementation: preset.implementation,
                            protocol: preset.protocol,
                            port: preset.defaultPort,
                          })
                        }
                        className={`rounded-xl border p-2.5 text-left transition ${
                          active
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white">{preset.label}</div>
                        <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">
                          {preset.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Name *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={activePreset.label}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Protocol</label>
                  <select
                    value={form.protocol}
                    onChange={(e) =>
                      setForm({ ...form, protocol: e.target.value as DownloadClient['protocol'] })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="torrent">Torrent</option>
                    <option value="usenet">Usenet</option>
                    <option value="http">HTTP / Direct</option>
                  </select>
                </div>
              </div>

              {!isBlackhole && (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs text-slate-300">Host</label>
                      <input
                        value={form.host}
                        onChange={(e) => setForm({ ...form, host: e.target.value })}
                        placeholder="192.168.1.x or qbittorrent"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
                      />
                      <p className="mt-1 text-[10px] text-slate-500">
                        In Docker/Portainer: use server LAN IP, <code className="text-slate-400">host.docker.internal</code>, or container name on a shared network (not <code className="text-slate-400">localhost</code>).
                      </p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-300">Port</label>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={form.port}
                        onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-slate-300">URL Base (optional)</label>
                      <input
                        value={form.urlBase}
                        onChange={(e) => setForm({ ...form, urlBase: e.target.value })}
                        placeholder="/qbittorrent"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
                      />
                    </div>
                    <label className="mt-5 flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={form.useSsl}
                        onChange={(e) => setForm({ ...form, useSsl: e.target.checked })}
                      />
                      Use SSL (HTTPS)
                    </label>
                  </div>
                </>
              )}

              {activePreset.usesAuth === 'userpass' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">Username</label>
                    <input
                      value={form.username}
                      onChange={(e) => setForm({ ...form, username: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">Password</label>
                    <input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              )}

              {(activePreset.usesAuth === 'apikey' || activePreset.usesAuth === 'token') && (
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    {activePreset.usesAuth === 'token' ? 'RPC Secret Token' : 'API Key'}
                  </label>
                  <input
                    type="password"
                    value={form.apiKey}
                    onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    {isBlackhole ? 'Folder Path (blank = watch dir)' : 'Save Path (optional)'}
                  </label>
                  <input
                    value={form.downloadDir}
                    onChange={(e) => setForm({ ...form, downloadDir: e.target.value })}
                    placeholder="/data/downloads/watch"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Category</label>
                  <input
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="playarr"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Priority</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 text-xs text-slate-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  />
                  Enabled
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.removeCompleted}
                    onChange={(e) => setForm({ ...form, removeCompleted: e.target.checked })}
                  />
                  Remove Completed Downloads
                </label>
              </div>

              {testResult && (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                    testResult.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{testResult.message}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={handleTestForm}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  {testing ? 'Testing...' : 'Test Connection'}
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Client'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
