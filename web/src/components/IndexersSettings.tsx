import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Pencil,
  Plus,
  RefreshCw,
  Rss,
  Save,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api, type DownloadClient, type Indexer, type ProwlarrSettings } from '../lib/api';

const PRESETS: Array<{
  implementation: Indexer['implementation'];
  label: string;
  description: string;
  protocol: Indexer['protocol'];
  categories: string;
  placeholderUrl: string;
}> = [
  {
    implementation: 'torznab',
    label: 'Torznab (Prowlarr / Jackett)',
    description: 'Standard XML torrent indexer API',
    protocol: 'torrent',
    categories: '1000,4050',
    placeholderUrl: 'http://prowlarr:9696/1/api',
  },
  {
    implementation: 'newznab',
    label: 'Newznab (Usenet)',
    description: 'Standard XML Usenet indexer API',
    protocol: 'usenet',
    categories: '1000,4050',
    placeholderUrl: 'https://nzb.example.com/api',
  },
  {
    implementation: 'rss',
    label: 'Generic RSS / Atom',
    description: 'Poll any RSS or Atom release feed',
    protocol: 'torrent',
    categories: '',
    placeholderUrl: 'https://example.com/games/rss.xml',
  },
  {
    implementation: 'json_api',
    label: 'Custom JSON API',
    description: 'HTTP endpoint returning JSON releases',
    protocol: 'http',
    categories: '',
    placeholderUrl: 'https://api.example.com/releases',
  },
];

interface FormState {
  id?: number;
  name: string;
  protocol: Indexer['protocol'];
  implementation: Indexer['implementation'];
  baseUrl: string;
  apiKey: string;
  categories: string;
  enableRss: boolean;
  enableSearch: boolean;
  priority: number;
  minimumSeeders: number;
  downloadClientId: number | null;
}

const emptyForm = (preset = PRESETS[0]): FormState => ({
  name: '',
  protocol: preset.protocol,
  implementation: preset.implementation,
  baseUrl: '',
  apiKey: '',
  categories: preset.categories,
  enableRss: true,
  enableSearch: true,
  priority: 25,
  minimumSeeders: 1,
  downloadClientId: null,
});

export function IndexersSettings({
  onRefreshGlobal,
  onNotify,
}: {
  onRefreshGlobal: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}) {
  const [indexers, setIndexers] = useState<Indexer[]>([]);
  const [clients, setClients] = useState<DownloadClient[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [testing, setTesting] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Prowlarr state
  const [prow, setProw] = useState<ProwlarrSettings>({
    url: '',
    apiKey: '',
    hasApiKey: false,
    categories: '1000,4050',
    enabled: false,
    searchOnAdd: true,
    autoGrabOnAdd: false,
  });
  const [prowTesting, setProwTesting] = useState(false);
  const [prowSyncing, setProwSyncing] = useState(false);
  const [prowSaving, setProwSaving] = useState(false);
  const [prowTestResult, setProwTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const load = useCallback(async () => {
    const [idxs, cls, pr] = await Promise.all([
      api.getIndexers(),
      api.getDownloadClients(),
      api.getProwlarr(),
    ]);
    setIndexers(idxs);
    setClients(cls);
    setProw(pr);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setForm(emptyForm(PRESETS[0]));
    setTestResult(null);
    setModalOpen(true);
  };

  const openEdit = (idx: Indexer) => {
    setForm({
      id: idx.id,
      name: idx.name,
      protocol: idx.protocol,
      implementation: idx.implementation,
      baseUrl: idx.baseUrl,
      apiKey: idx.apiKey,
      categories: idx.categories,
      enableRss: idx.enableRss,
      enableSearch: idx.enableSearch,
      priority: idx.priority,
      minimumSeeders: idx.minimumSeeders,
      downloadClientId: idx.downloadClientId,
    });
    setTestResult(null);
    setModalOpen(true);
  };

  const handleTestForm = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testIndexer({ ...form });
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : 'Test failed' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.baseUrl.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        protocol: form.protocol,
        implementation: form.implementation,
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey,
        categories: form.categories,
        enableRss: form.enableRss,
        enableSearch: form.enableSearch,
        priority: Number(form.priority) || 25,
        minimumSeeders: Number(form.minimumSeeders) || 0,
        downloadClientId: form.downloadClientId,
      };
      if (form.id) {
        await api.updateIndexer(form.id, payload);
        onNotify(`Updated indexer "${payload.name}"`);
      } else {
        await api.createIndexer(payload);
        onNotify(`Added indexer "${payload.name}"`);
      }
      setModalOpen(false);
      await load();
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save indexer', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestSaved = async (idx: Indexer) => {
    setTestingId(idx.id);
    try {
      const res = await api.testSavedIndexer(idx.id);
      onNotify(`${idx.name}: ${res.message}`, res.ok ? 'info' : 'error');
      await load();
    } finally {
      setTestingId(null);
    }
  };

  const activePreset = PRESETS.find((p) => p.implementation === form.implementation) || PRESETS[0];

  const handleSaveProwlarr = async () => {
    setProwSaving(true);
    try {
      const updated = await api.updateProwlarr({
        url: prow.url,
        apiKey: prow.apiKey,
        categories: prow.categories,
        enabled: prow.enabled,
        searchOnAdd: prow.searchOnAdd,
        autoGrabOnAdd: prow.autoGrabOnAdd,
      });
      setProw(updated);
      onNotify('Prowlarr settings saved');
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save Prowlarr settings', 'error');
    } finally {
      setProwSaving(false);
    }
  };

  const handleTestProwlarr = async () => {
    setProwTesting(true);
    setProwTestResult(null);
    try {
      const res = await api.testProwlarr({ url: prow.url, apiKey: prow.apiKey });
      setProwTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setProwTestResult({ ok: false, message: err instanceof Error ? err.message : 'Test failed' });
    } finally {
      setProwTesting(false);
    }
  };

  const handleSyncProwlarr = async () => {
    setProwSyncing(true);
    try {
      await api.updateProwlarr({
        url: prow.url,
        apiKey: prow.apiKey,
        categories: prow.categories,
        enabled: prow.enabled,
        searchOnAdd: prow.searchOnAdd,
        autoGrabOnAdd: prow.autoGrabOnAdd,
      });
      const res = await api.syncProwlarr();
      onNotify(`Synced ${res.synced} indexer(s) from Prowlarr (${res.created} added, ${res.updated} updated)`);
      await load();
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Prowlarr sync failed', 'error');
    } finally {
      setProwSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Native Prowlarr Integration Panel */}
      <div className="space-y-4 rounded-xl border border-indigo-500/30 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">Prowlarr Integration</h2>
            <p className="text-xs text-slate-400">
              Connect Prowlarr once to search all your indexers automatically whenever you click Add on a game.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              prow.enabled && prow.url && (prow.hasApiKey || prow.apiKey)
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {prow.enabled && prow.url ? 'Connected' : 'Disabled'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-slate-300">Prowlarr URL</label>
            <input
              value={prow.url}
              onChange={(e) => setProw({ ...prow, url: e.target.value })}
              placeholder="http://prowlarr:9696"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-slate-500">
              In Docker/Portainer: avoid <code className="text-slate-400">localhost</code> — use your server LAN IP (e.g.{' '}
              <code className="text-slate-400">http://192.168.1.x:9696</code>),{' '}
              <code className="text-slate-400">http://host.docker.internal:9696</code>, or the container name on a shared Docker network.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Categories</label>
            <input
              value={prow.categories}
              onChange={(e) => setProw({ ...prow, categories: e.target.value })}
              placeholder="1000,4050"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-300">Prowlarr API Key</label>
          <input
            type="password"
            value={prow.apiKey}
            onChange={(e) => setProw({ ...prow, apiKey: e.target.value })}
            placeholder="Paste API key from Prowlarr → Settings → General"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-5 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={prow.enabled}
              onChange={(e) => setProw({ ...prow, enabled: e.target.checked })}
            />
            Enable Prowlarr
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={prow.searchOnAdd}
              onChange={(e) => setProw({ ...prow, searchOnAdd: e.target.checked })}
            />
            Search Prowlarr automatically when adding a game
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={prow.autoGrabOnAdd}
              onChange={(e) => setProw({ ...prow, autoGrabOnAdd: e.target.checked })}
            />
            Auto-grab best release on add
          </label>
        </div>

        {prowTestResult && (
          <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              prowTestResult.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
            }`}
          >
            {prowTestResult.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{prowTestResult.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            onClick={handleTestProwlarr}
            disabled={prowTesting || !prow.url}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            {prowTesting ? 'Testing...' : 'Test Connection'}
          </button>
          <button
            onClick={handleSyncProwlarr}
            disabled={prowSyncing || !prow.url}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600/20 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-600/30 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${prowSyncing ? 'animate-spin' : ''}`} />
            {prowSyncing ? 'Syncing...' : 'Sync Indexers'}
          </button>
          <button
            onClick={handleSaveProwlarr}
            disabled={prowSaving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {prowSaving ? 'Saving...' : 'Save Prowlarr'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Indexers</h2>
          <p className="text-xs text-slate-400">
            Connect Prowlarr, Jackett, Torznab, Newznab, RSS feeds, or custom JSON APIs.
          </p>
        </div>
        <button
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
        >
          <Plus className="h-4 w-4" /> Add Indexer
        </button>
      </div>

      {indexers.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-12 text-center">
          <Rss className="mb-3 h-7 w-7 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">No indexers configured</p>
          <p className="mt-1 max-w-sm text-xs text-slate-400">
            Add a Torznab/Prowlarr, Newznab, RSS, or JSON API indexer to search releases from any game page.
          </p>
          <button
            onClick={openAdd}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" /> Add your first indexer
          </button>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {indexers.map((idx) => (
            <div
              key={idx.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-white">{idx.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
                      {idx.implementation}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                      {idx.protocol}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-slate-400" title={idx.baseUrl}>
                    {idx.baseUrl}
                  </div>
                </div>
                <span className="shrink-0 rounded bg-slate-950 px-2 py-0.5 text-[10px] text-slate-400 ring-1 ring-slate-800">
                  Priority {idx.priority}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`rounded px-2 py-0.5 ${
                    idx.enableSearch ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  Search {idx.enableSearch ? 'On' : 'Off'}
                </span>
                <span
                  className={`rounded px-2 py-0.5 ${
                    idx.enableRss ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  RSS {idx.enableRss ? 'On' : 'Off'}
                </span>
                {idx.protocol === 'torrent' && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                    Min {idx.minimumSeeders} seeders
                  </span>
                )}
                {idx.lastTestOk !== null && (
                  <span
                    className={`ml-auto inline-flex items-center gap-1 ${
                      idx.lastTestOk ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                    title={idx.lastTestMessage || ''}
                  >
                    {idx.lastTestOk ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    {idx.lastTestOk ? 'Healthy' : 'Error'}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-800/70 pt-2.5">
                <button
                  onClick={() => handleTestSaved(idx)}
                  disabled={testingId === idx.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  {testingId === idx.id ? 'Testing...' : 'Test'}
                </button>
                <button
                  onClick={() => openEdit(idx)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  onClick={async () => {
                    if (!window.confirm(`Delete indexer "${idx.name}"?`)) return;
                    await api.deleteIndexer(idx.id);
                    onNotify(`Deleted indexer "${idx.name}"`);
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
                {form.id ? 'Edit Indexer' : 'Add Indexer'}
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
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PRESETS.map((preset) => {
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
                            categories: preset.categories,
                          })
                        }
                        className={`rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white">{preset.label}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">{preset.description}</div>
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
                    placeholder="My Prowlarr Indexer"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Protocol</label>
                  <select
                    value={form.protocol}
                    onChange={(e) =>
                      setForm({ ...form, protocol: e.target.value as Indexer['protocol'] })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    <option value="torrent">Torrent</option>
                    <option value="usenet">Usenet</option>
                    <option value="http">HTTP / Direct</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-300">Base URL *</label>
                <input
                  required
                  value={form.baseUrl}
                  onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                  placeholder={activePreset.placeholderUrl}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">API Key</label>
                  <input
                    type="password"
                    value={form.apiKey}
                    onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                    placeholder="Optional for public feeds"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Categories</label>
                  <input
                    value={form.categories}
                    onChange={(e) => setForm({ ...form, categories: e.target.value })}
                    placeholder="1000,4050"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Min Seeders</label>
                  <input
                    type="number"
                    min={0}
                    value={form.minimumSeeders}
                    onChange={(e) => setForm({ ...form, minimumSeeders: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Download Client</label>
                  <select
                    value={form.downloadClientId ?? ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        downloadClientId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Any matching client</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.implementation})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 text-xs text-slate-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.enableSearch}
                    onChange={(e) => setForm({ ...form, enableSearch: e.target.checked })}
                  />
                  Enable Interactive Search
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.enableRss}
                    onChange={(e) => setForm({ ...form, enableRss: e.target.checked })}
                  />
                  Enable RSS Sync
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
                  disabled={testing || !form.baseUrl.trim()}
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
                    {saving ? 'Saving...' : 'Save Indexer'}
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
