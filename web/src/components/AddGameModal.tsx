import { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import {
  ALL_PLATFORMS,
  api,
  formatPlatform,
  type GameCreateResponse,
  type LookupGame,
  type QualityProfile,
} from '../lib/api';
import { PosterArtwork } from './PosterCard';

interface AddGameModalProps {
  profiles: QualityProfile[];
  onClose: () => void;
  onAdded: (created: GameCreateResponse) => void;
}

export function AddGameModal({ profiles, onClose, onAdded }: AddGameModalProps) {
  const [mode, setMode] = useState<'search' | 'custom'>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LookupGame[]>([]);
  const [lookupMode, setLookupMode] = useState<'igdb' | 'live' | 'catalog'>('catalog');
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedProfile, setSelectedProfile] = useState<number>(profiles[0]?.id || 1);
  const [monitored, setMonitored] = useState(true);
  const [customTitle, setCustomTitle] = useState('');
  const [customDeveloper, setCustomDeveloper] = useState('');
  const [customDate, setCustomDate] = useState('');
  const [customPlatforms, setCustomPlatforms] = useState<string[]>(['win64']);

  useEffect(() => {
    if (mode !== 'search') return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.lookupGames(query);
        if (!active) return;
        setResults(res.results);
        setLookupMode(res.mode);
        setNote(res.note || null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Lookup failed');
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, mode]);

  const handleAddLookup = async (game: LookupGame) => {
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createGame({
        igdbId: game.igdbId ?? null,
        steamAppId: game.steamAppId ?? null,
        slug: game.slug,
        title: game.title,
        releaseDate: game.releaseDate || null,
        summary: game.summary,
        developer: game.developer,
        genres: game.genres,
        platforms: game.platforms,
        coverUrl: game.coverUrl,
        heroUrl: game.heroUrl,
        monitored,
        qualityProfileId: selectedProfile,
        addons: game.addons,
        searchOnAdd: true,
      });
      onAdded(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add game');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createGame({
        title: customTitle.trim(),
        developer: customDeveloper.trim(),
        releaseDate: customDate || null,
        platforms: customPlatforms.length ? customPlatforms : ['win64'],
        monitored,
        qualityProfileId: selectedProfile,
        searchOnAdd: true,
      });
      onAdded(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add game');
    } finally {
      setSubmitting(false);
    }
  };

  const togglePlatform = (p: string) => {
    setCustomPlatforms((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-white">Add Game</h2>
            <div className="flex rounded-lg bg-slate-800 p-0.5 text-xs">
              <button
                onClick={() => setMode('search')}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  mode === 'search' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Lookup
              </button>
              <button
                onClick={() => setMode('custom')}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  mode === 'custom' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Custom
              </button>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 border-b border-slate-800 bg-slate-950/40 px-5 py-3 text-xs">
          <label className="flex items-center gap-2 text-slate-300">
            <span>Profile:</span>
            <select
              value={selectedProfile}
              onChange={(e) => setSelectedProfile(Number(e.target.value))}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-slate-300">
            <input
              type="checkbox"
              checked={monitored}
              onChange={(e) => setMonitored(e.target.checked)}
              className="rounded border-slate-600 bg-slate-800 text-sky-500"
            />
            <span>Monitor for installers & updates</span>
          </label>
          {mode === 'search' && (
            <span className="ml-auto rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
              Source:{' '}
              {lookupMode === 'igdb'
                ? 'Live IGDB v4'
                : lookupMode === 'live'
                  ? 'Live Steam + Console'
                  : 'Built-in Catalog'}
            </span>
          )}
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </div>
        )}
        {note && mode === 'search' && (
          <div className="mx-5 mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {note}
          </div>
        )}

        {mode === 'search' ? (
          <>
            <div className="px-5 pt-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search games (e.g. Hollow Knight, Hades, Baldur's Gate, SNES)..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {loading ? (
                <div className="py-12 text-center text-sm text-slate-400">Searching...</div>
              ) : results.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  No matches found. Try the Custom tab to add it manually.
                </div>
              ) : (
                <div className="space-y-3">
                  {results.map((game) => (
                    <div
                      key={game.igdbId ?? game.steamAppId ?? game.slug}
                      className="flex items-start gap-4 rounded-xl border border-slate-800 bg-slate-950/50 p-3 hover:border-slate-700"
                    >
                      <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg">
                        <PosterArtwork
                          title={game.title}
                          coverUrl={game.coverUrl}
                          fallbackCoverUrl={game.fallbackCoverUrl}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate font-semibold text-white">{game.title}</h3>
                          {game.releaseDate && (
                            <span className="text-xs text-slate-400">
                              ({game.releaseDate.slice(0, 4)})
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {game.developer || 'Unknown developer'}
                        </p>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-300">{game.summary}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {game.platforms.map((p) => (
                            <span
                              key={p}
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300"
                            >
                              {formatPlatform(p)}
                            </span>
                          ))}
                          {game.addons.length > 0 && (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                              {game.addons.length} add-on{game.addons.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        disabled={submitting}
                        onClick={() => handleAddLookup(game)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={handleAddCustom} className="space-y-4 overflow-y-auto p-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Title *</label>
              <input
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Cave Story+"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Developer</label>
                <input
                  value={customDeveloper}
                  onChange={(e) => setCustomDeveloper(e.target.value)}
                  placeholder="Studio Pixel"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Release Date</label>
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-2 block text-xs font-medium text-slate-300">Target Platforms</label>
              <div className="flex flex-wrap gap-2">
                {ALL_PLATFORMS.map((p) => {
                  const active = customPlatforms.includes(p);
                  return (
                    <button
                      type="button"
                      key={p}
                      onClick={() => togglePlatform(p)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {formatPlatform(p)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                Add Custom Game
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
