import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FolderInput,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  api,
  formatBytes,
  formatPlatform,
  type GameDetail,
  type QualityProfile,
  type ReleaseCandidate,
} from '../lib/api';
import { PosterArtwork, StatusBadge } from '../components/PosterCard';

interface GameDetailPageProps {
  gameId: number;
  profiles: QualityProfile[];
  initialSearchResults?: {
    releases: ReleaseCandidate[];
    indexerErrors: Array<{ indexerId: number; name: string; error: string }>;
  } | null;
  onConsumedInitialSearch?: () => void;
  onBack: () => void;
  onDeleted: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

export function GameDetailPage({
  gameId,
  profiles,
  initialSearchResults = null,
  onConsumedInitialSearch,
  onBack,
  onDeleted,
  onNotify,
}: GameDetailPageProps) {
  const [game, setGame] = useState<GameDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [importPath, setImportPath] = useState('');
  const [addonTitle, setAddonTitle] = useState('');
  const [addonKind, setAddonKind] = useState<'dlc' | 'expansion' | 'extra'>('dlc');
  const [releasesOpen, setReleasesOpen] = useState(false);
  const [releasesLoading, setReleasesLoading] = useState(false);
  const [releases, setReleases] = useState<ReleaseCandidate[]>([]);
  const [indexerErrors, setIndexerErrors] = useState<Array<{ indexerId: number; name: string; error: string }>>([]);
  const [grabbingGuid, setGrabbingGuid] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getGame(gameId);
      setGame(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load game', 'error');
    } finally {
      setLoading(false);
    }
  }, [gameId, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (initialSearchResults) {
      setReleases(initialSearchResults.releases);
      setIndexerErrors(initialSearchResults.indexerErrors);
      setReleasesLoading(false);
      setReleasesOpen(true);
      onConsumedInitialSearch?.();
    }
  }, [initialSearchResults, onConsumedInitialSearch]);

  if (loading && !game) {
    return <div className="py-12 text-center text-sm text-slate-400">Loading game details...</div>;
  }
  if (!game) {
    return (
      <div className="space-y-4">
        <button onClick={onBack} className="inline-flex items-center gap-2 text-sm text-sky-400">
          <ArrowLeft className="h-4 w-4" /> Back to Library
        </button>
        <div className="text-slate-400">Game not found.</div>
      </div>
    );
  }

  const toggleMonitored = async () => {
    const next = !game.monitored;
    await api.updateGame(game.id, { monitored: next });
    onNotify(`${game.title} is now ${next ? 'monitored' : 'unmonitored'}`);
    load();
  };

  const changeProfile = async (profileId: number) => {
    await api.updateGame(game.id, { qualityProfileId: profileId });
    onNotify('Updated quality profile');
    load();
  };

  const handleVerify = async () => {
    setBusy(true);
    try {
      const res = await api.verifyGame(game.id);
      onNotify(
        `Verified ${res.verifiedCount}/${res.total} artifacts${
          res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''
        }`,
        res.failedCount > 0 ? 'error' : 'info'
      );
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Verification failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleScan = async () => {
    setBusy(true);
    try {
      const res = await api.scanGame(game.id);
      onNotify(`Scan done: ${res.watch.imported} imported, ${res.library.registered} registered`);
      load();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Remove "${game.title}" from Playarr? (Files on disk are kept.)`)) return;
    await api.deleteGame(game.id);
    onNotify(`Removed "${game.title}"`);
    onDeleted();
  };

  const handleManualImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importPath.trim()) return;
    setBusy(true);
    try {
      await api.importFile({ filePath: importPath.trim(), gameId: game.id });
      setImportPath('');
      onNotify('File imported and SHA-256 verified');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addonTitle.trim()) return;
    await api.addAddon(game.id, { kind: addonKind, title: addonTitle.trim() });
    setAddonTitle('');
    onNotify('Add-on added');
    load();
  };

  const openReleaseSearch = async () => {
    setReleasesOpen(true);
    setReleasesLoading(true);
    setReleases([]);
    setIndexerErrors([]);
    try {
      const res = await api.searchGameReleases(game.id);
      setReleases(res.releases);
      setIndexerErrors(res.indexerErrors);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Release search failed', 'error');
    } finally {
      setReleasesLoading(false);
    }
  };

  const handleGrab = async (rel: ReleaseCandidate) => {
    setGrabbingGuid(rel.guid);
    try {
      const res = await api.grabRelease({
        gameId: game.id,
        indexerId: rel.indexerId,
        downloadClientId: rel.downloadClientId,
        title: rel.title,
        downloadUrl: rel.downloadUrl,
        protocol: rel.protocol,
        platform: rel.platform,
        version: rel.version,
        sizeBytes: rel.sizeBytes,
      });
      onNotify(`Sent "${rel.title}" to ${res.clientName}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to grab release', 'error');
    } finally {
      setGrabbingGuid(null);
    }
  };

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Library
      </button>

      {/* Header card with Seerr blurred hero backdrop */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-2xl">
        {(game.heroUrl || game.coverUrl) && (
          <img
            src={game.heroUrl || game.coverUrl || ''}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30 blur-[2px] scale-105"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b0f19]/95 via-[#0b0f19]/85 to-[#0b0f19]/60" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0f19] via-transparent to-transparent" />
        <div className="relative flex flex-col gap-6 p-6 md:flex-row">
        <div className="h-60 w-44 shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-2xl">
          <PosterArtwork title={game.title} coverUrl={game.coverUrl} />
        </div>
        <div className="flex flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold text-white">{game.title}</h1>
                <StatusBadge status={game.status} />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-slate-400">
                <span>{game.developer || 'Unknown developer'}</span>
                {game.releaseDate && <span>• {game.releaseDate}</span>}
                {game.igdbId && <span>• IGDB #{game.igdbId}</span>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={openReleaseSearch}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Search className="h-3.5 w-3.5" />
                Search Releases
              </button>
              <button
                onClick={toggleMonitored}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  game.monitored
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                {game.monitored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {game.monitored ? 'Monitored' : 'Unmonitored'}
              </button>
              <button
                onClick={handleVerify}
                disabled={busy || game.artifacts.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Verify Checksums
              </button>
              <button
                onClick={handleScan}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                Scan Disk
              </button>
              <button
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>

          <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
            {game.summary || 'No summary available for this title.'}
          </p>

          <div className="mt-auto flex flex-wrap items-center gap-4 pt-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {game.platforms.map((p) => (
                <span
                  key={p}
                  className="rounded-md bg-slate-800 px-2 py-1 font-medium text-slate-200"
                >
                  {formatPlatform(p)}
                </span>
              ))}
              {game.genres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-md bg-slate-950 px-2 py-1 text-slate-400 ring-1 ring-slate-800"
                >
                  {genre}
                </span>
              ))}
            </div>
            <label className="ml-auto flex items-center gap-2 text-slate-400">
              <span>Profile:</span>
              <select
                value={game.qualityProfileId || ''}
                onChange={(e) => changeProfile(Number(e.target.value))}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        </div>
      </div>

      {/* Artifacts Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
          <h2 className="text-base font-semibold text-white">
            Installed Artifacts ({game.artifacts.length})
          </h2>
          <form onSubmit={handleManualImport} className="flex items-center gap-2">
            <input
              value={importPath}
              onChange={(e) => setImportPath(e.target.value)}
              placeholder="/data/downloads/watch/file.exe"
              className="w-64 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !importPath.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              <FolderInput className="h-3.5 w-3.5" />
              Import Path
            </button>
          </form>
        </div>

        {game.artifacts.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-400">
            No files imported yet. Drop an installer, patch, or ROM into your watch folder or import a path above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Platform</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Path</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Format</th>
                  <th className="px-4 py-2.5">Size</th>
                  <th className="px-4 py-2.5">SHA-256</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {game.artifacts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-medium text-slate-200">{formatPlatform(a.platform)}</td>
                    <td className="px-4 py-2.5 capitalize text-slate-300">{a.artifactType}</td>
                    <td className="max-w-xs truncate px-4 py-2.5 font-mono text-slate-300" title={a.relativePath}>
                      {a.relativePath}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{a.version || '—'}</td>
                    <td className="px-4 py-2.5 uppercase text-slate-400">{a.format}</td>
                    <td className="px-4 py-2.5 text-slate-300">{formatBytes(a.sizeBytes)}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-400" title={a.sha256}>
                      {a.sha256.slice(0, 12)}…
                    </td>
                    <td className="px-4 py-2.5">
                      {a.verified ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-400">
                          <XCircle className="h-3.5 w-3.5" /> Unverified
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Addons / DLCs */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">DLCs, Expansions & Extras</h2>
          <form onSubmit={handleAddAddon} className="flex items-center gap-2">
            <select
              value={addonKind}
              onChange={(e) => setAddonKind(e.target.value as 'dlc' | 'expansion' | 'extra')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
            >
              <option value="dlc">DLC</option>
              <option value="expansion">Expansion</option>
              <option value="extra">Extra / OST</option>
            </select>
            <input
              value={addonTitle}
              onChange={(e) => setAddonTitle(e.target.value)}
              placeholder="Add-on title..."
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
        </div>

        {game.addons.length === 0 ? (
          <p className="text-sm text-slate-400">No add-ons tracked for this game.</p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {game.addons.map((addon) => (
              <div key={addon.id} className="flex items-center justify-between py-2.5 text-sm">
                <div className="flex items-center gap-2.5">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                    {addon.kind}
                  </span>
                  <span className="text-slate-200">{addon.title}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    onClick={async () => {
                      await api.updateAddon(game.id, addon.id, { monitored: !addon.monitored });
                      load();
                    }}
                    className={addon.monitored ? 'text-sky-400' : 'text-slate-500'}
                  >
                    {addon.monitored ? 'Monitored' : 'Ignored'}
                  </button>
                  <button
                    onClick={async () => {
                      await api.updateAddon(game.id, addon.id, { installed: !addon.installed });
                      load();
                    }}
                    className={`rounded px-2 py-0.5 ${
                      addon.installed
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {addon.installed ? 'Installed' : 'Missing'}
                  </button>
                  <button
                    onClick={async () => {
                      await api.deleteAddon(game.id, addon.id);
                      load();
                    }}
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {releasesOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Releases for {game.title}
                </h2>
                <p className="text-xs text-slate-400">
                  Searched across all enabled indexers and scored by your quality profile
                </p>
              </div>
              <button
                onClick={() => setReleasesOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {indexerErrors.length > 0 && (
              <div className="mx-5 mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {indexerErrors.map((e) => `${e.name}: ${e.error}`).join(' · ')}
              </div>
            )}

            <div className="flex-1 overflow-auto p-5">
              {releasesLoading ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  Searching enabled indexers...
                </div>
              ) : releases.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  No releases found. Configure indexers under Settings → Indexers.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Release</th>
                      <th className="px-3 py-2">Indexer</th>
                      <th className="px-3 py-2">Platform / Format</th>
                      <th className="px-3 py-2">Size</th>
                      <th className="px-3 py-2">Peers</th>
                      <th className="px-3 py-2">Score</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {releases.map((rel) => (
                      <tr key={`${rel.indexerId}-${rel.guid}`} className="hover:bg-slate-800/40">
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-white">{rel.title}</div>
                          <div className="mt-0.5 text-[10px] uppercase text-slate-400">
                            {rel.protocol}
                            {rel.version ? ` · v${rel.version}` : ''}
                            {rel.artifactType ? ` · ${rel.artifactType}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-300">{rel.indexerName}</td>
                        <td className="px-3 py-2.5">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200">
                            {formatPlatform(rel.platform)}
                          </span>{' '}
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-sky-300">
                            {rel.format}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-300">
                          {rel.sizeBytes > 0 ? formatBytes(rel.sizeBytes) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-300">
                          {rel.seeders !== null ? (
                            <span className="text-emerald-400">{rel.seeders}</span>
                          ) : (
                            '—'
                          )}
                          {rel.peers !== null ? ` / ${rel.peers}` : ''}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-sky-300">{rel.score}</td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            onClick={() => handleGrab(rel)}
                            disabled={grabbingGuid === rel.guid}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {grabbingGuid === rel.guid ? 'Sending...' : 'Grab'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
