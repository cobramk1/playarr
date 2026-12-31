import { useMemo, useState } from 'react';
import { Gamepad2, Grid, List, Plus, RefreshCw, Search } from 'lucide-react';
import { ALL_PLATFORMS, formatBytes, formatPlatform, type Game } from '../lib/api';
import { PosterCard, StatusBadge } from '../components/PosterCard';

interface LibraryPageProps {
  games: Game[];
  scanning: boolean;
  onAddGame: () => void;
  onScan: () => void;
  onSelectGame: (id: number) => void;
}

export function LibraryPage({
  games,
  scanning,
  onAddGame,
  onScan,
  onSelectGame,
}: LibraryPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [view, setView] = useState<'grid' | 'table'>('grid');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (platformFilter !== 'all' && !g.platforms.includes(platformFilter)) return false;
      if (
        q &&
        !g.title.toLowerCase().includes(q) &&
        !(g.developer || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [games, search, statusFilter, platformFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Library</h1>
          <p className="text-sm text-slate-400">
            {games.length} game{games.length === 1 ? '' : 's'} tracked across your platforms
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onScan}
            disabled={scanning}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
            Scan Watch & Disk
          </button>
          <button
            onClick={onAddGame}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            <Plus className="h-4 w-4" />
            Add Game
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter library..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="available">Available</option>
          <option value="missing">Missing</option>
          <option value="update_available">Update Available</option>
        </select>
        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="all">All Platforms</option>
          {ALL_PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {formatPlatform(p)}
            </option>
          ))}
        </select>
        <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
          <button
            onClick={() => setView('grid')}
            className={`rounded-md p-1.5 ${view === 'grid' ? 'bg-slate-800 text-sky-400' : 'text-slate-400 hover:text-white'}`}
            title="Grid view"
          >
            <Grid className="h-4 w-4" />
          </button>
          <button
            onClick={() => setView('table')}
            className={`rounded-md p-1.5 ${view === 'table' ? 'bg-slate-800 text-sky-400' : 'text-slate-400 hover:text-white'}`}
            title="Table view"
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {games.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-16 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
            <Gamepad2 className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold text-white">Your game library is empty</h2>
          <p className="mt-1 max-w-md text-sm text-slate-400">
            Add games to monitor, then drop installers, patches, or ROMs into your watch folder
            to organize and SHA-256 verify them automatically.
          </p>
          <button
            onClick={onAddGame}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            <Plus className="h-4 w-4" />
            Add your first game
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 py-12 text-center text-sm text-slate-400">
          No games match your current filters.
        </div>
      ) : view === 'grid' ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {filtered.map((game) => (
            <PosterCard key={game.id} game={game} onClick={() => onSelectGame(game.id)} />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Platforms</th>
                <th className="px-4 py-3">Files</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Release</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((g) => (
                <tr
                  key={g.id}
                  onClick={() => onSelectGame(g.id)}
                  className="cursor-pointer hover:bg-slate-800/50"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-white">{g.title}</div>
                    <div className="text-xs text-slate-400">{g.developer}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={g.status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {g.platforms.map((p) => (
                        <span key={p} className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                          {formatPlatform(p)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{g.artifactCount ?? 0}</td>
                  <td className="px-4 py-3 text-slate-300">{formatBytes(g.totalSizeBytes)}</td>
                  <td className="px-4 py-3 text-slate-400">{g.releaseDate || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
