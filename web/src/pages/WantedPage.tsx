import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { api, formatPlatform, type Artifact, type Game } from '../lib/api';
import { StatusBadge } from '../components/PosterCard';

export function WantedPage({
  refreshTick,
  onSelectGame,
}: {
  refreshTick: number;
  onSelectGame: (id: number) => void;
}) {
  const [tab, setTab] = useState<'missing' | 'updates' | 'unverified'>('missing');
  const [items, setItems] = useState<Array<Game | Artifact>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getWanted(tab);
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Wanted</h1>
          <p className="text-sm text-slate-400">Missing titles, available updates, and unverified files</p>
        </div>
        <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-sm">
          {(
            [
              ['missing', 'Missing'],
              ['updates', 'Updates'],
              ['unverified', 'Unverified'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`rounded-md px-3.5 py-1.5 font-medium ${
                tab === key ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading...</div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            Nothing in {tab}. You're all caught up!
          </div>
        ) : tab === 'unverified' ? (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Game</th>
                <th className="px-4 py-3">Path</th>
                <th className="px-4 py-3">Platform</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(items as Artifact[]).map((a) => (
                <tr
                  key={a.id}
                  onClick={() => onSelectGame(a.gameId)}
                  className="cursor-pointer hover:bg-slate-800/50"
                >
                  <td className="px-4 py-3 font-medium text-white">{a.gameTitle || `#${a.gameId}`}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">{a.relativePath}</td>
                  <td className="px-4 py-3 text-slate-300">{formatPlatform(a.platform)}</td>
                  <td className="px-4 py-3 text-rose-400">
                    <span className="inline-flex items-center gap-1">
                      <ShieldAlert className="h-3.5 w-3.5" /> Failed / Missing
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Platforms</th>
                <th className="px-4 py-3">Release Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(items as Game[]).map((g) => (
                <tr
                  key={g.id}
                  onClick={() => onSelectGame(g.id)}
                  className="cursor-pointer hover:bg-slate-800/50"
                >
                  <td className="px-4 py-3 font-medium text-white">{g.title}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={g.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {g.platforms.map(formatPlatform).join(', ')}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{g.releaseDate || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
