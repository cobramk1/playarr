import { useEffect, useState } from 'react';
import { Plus, Send, Star, X } from 'lucide-react';
import {
  api,
  formatPlatform,
  type GameCreateResponse,
  type LookupGame,
  type QualityProfile,
} from '../lib/api';
import { PosterArtwork } from './PosterCard';

interface RequestGameModalProps {
  game: LookupGame;
  profiles: QualityProfile[];
  onClose: () => void;
  onSubmitted: (title: string, status: string, createdGame?: GameCreateResponse) => void;
}

export function RequestGameModal({
  game,
  profiles,
  onClose,
  onSubmitted,
}: RequestGameModalProps) {
  const [hydrated, setHydrated] = useState<LookupGame>(game);
  const [hydrating, setHydrating] = useState(false);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(
    game.platforms.length > 0 ? [...game.platforms] : ['win64']
  );
  const [qualityProfileId, setQualityProfileId] = useState<number>(profiles[0]?.id || 1);
  const [requestedBy, setRequestedBy] = useState<string>(() => {
    try {
      return localStorage.getItem('playarr_requester_name') || 'Admin';
    } catch {
      return 'Admin';
    }
  });
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(game);
    setSelectedPlatforms(game.platforms.length > 0 ? [...game.platforms] : ['win64']);
    if ((game.steamAppId || game.igdbId) && (!game.summary || !game.developer)) {
      let active = true;
      setHydrating(true);
      api
        .getMetadataDetails({
          steamAppId: game.steamAppId,
          igdbId: game.igdbId,
          slug: game.slug,
          title: game.title,
        })
        .then((details) => {
          if (!active) return;
          setHydrated(details);
          if (details.platforms.length > 0) setSelectedPlatforms(details.platforms);
        })
        .catch(() => {
          // keep initial metadata
        })
        .finally(() => {
          if (active) setHydrating(false);
        });
      return () => {
        active = false;
      };
    }
  }, [game]);

  const togglePlatform = (p: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(p) ? (prev.length > 1 ? prev.filter((x) => x !== p) : prev) : [...prev, p]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      try {
        localStorage.setItem('playarr_requester_name', requestedBy.trim() || 'Admin');
      } catch {
        // ignore storage errors
      }
      const created = await api.createRequest({
        igdbId: hydrated.igdbId ?? null,
        steamAppId: hydrated.steamAppId ?? null,
        slug: hydrated.slug,
        title: hydrated.title,
        releaseDate: hydrated.releaseDate || null,
        summary: hydrated.summary,
        developer: hydrated.developer,
        genres: hydrated.genres,
        platforms: hydrated.platforms,
        requestedPlatforms: selectedPlatforms,
        coverUrl: hydrated.coverUrl,
        heroUrl: hydrated.heroUrl,
        qualityProfileId,
        requestedBy: requestedBy.trim() || 'Admin',
        note: note.trim(),
        addons: hydrated.addons,
      });
      onSubmitted(hydrated.title, created.status);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectAdd = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createGame({
        igdbId: hydrated.igdbId ?? null,
        steamAppId: hydrated.steamAppId ?? null,
        slug: hydrated.slug,
        title: hydrated.title,
        releaseDate: hydrated.releaseDate || null,
        summary: hydrated.summary,
        developer: hydrated.developer,
        genres: hydrated.genres,
        platforms: selectedPlatforms,
        coverUrl: hydrated.coverUrl,
        heroUrl: hydrated.heroUrl,
        monitored: true,
        qualityProfileId,
        addons: hydrated.addons,
        searchOnAdd: true,
      });
      onSubmitted(hydrated.title, 'added', created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add game');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-indigo-500/30 bg-[#111827] shadow-2xl shadow-indigo-950/50">
        {/* Blurred Hero Header */}
        <div className="relative h-44 w-full overflow-hidden bg-slate-950">
          {(hydrated.heroUrl || hydrated.coverUrl) && (
            <img
              src={hydrated.heroUrl || hydrated.coverUrl || ''}
              alt=""
              className="h-full w-full object-cover opacity-50 blur-[2px] scale-105"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#111827] via-[#111827]/70 to-transparent" />
          <button
            onClick={onClose}
            className="absolute right-4 top-4 rounded-full bg-black/50 p-1.5 text-slate-200 backdrop-blur hover:bg-black/80"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 flex items-end gap-4">
            <div className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-xl">
              <PosterArtwork
                title={hydrated.title}
                coverUrl={hydrated.coverUrl}
                fallbackCoverUrl={hydrated.fallbackCoverUrl}
              />
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
                Request Game {hydrated.source === 'steam' ? '• Steam' : hydrated.source === 'wikipedia' ? '• Console / Retro' : ''}
              </div>
              <h2 className="truncate text-2xl font-bold text-white">{hydrated.title}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span>{hydrated.developer || (hydrating ? 'Loading details...' : 'Unknown developer')}</span>
                {hydrated.releaseDate && <span>• {hydrated.releaseDate.slice(0, 4)}</span>}
                {hydrated.rating && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
                    <Star className="h-3 w-3 fill-amber-300" />
                    {hydrated.rating}%
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5 text-sm">
          {hydrated.summary && (
            <p className="line-clamp-3 text-xs leading-relaxed text-slate-300">{hydrated.summary}</p>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-2 block text-xs font-medium text-slate-300">
              Select Platforms
            </label>
            <div className="flex flex-wrap gap-2">
              {hydrated.platforms.map((p) => {
                const active = selectedPlatforms.includes(p);
                return (
                  <button
                    type="button"
                    key={p}
                    onClick={() => togglePlatform(p)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/40 ring-1 ring-indigo-400/50'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {formatPlatform(p)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Quality Profile
              </label>
              <select
                value={qualityProfileId}
                onChange={(e) => setQualityProfileId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Requested By
              </label>
              <input
                value={requestedBy}
                onChange={(e) => setRequestedBy(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Note (optional)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Prefer DRM-free GOG edition with DLCs"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDirectAdd}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-600/30 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Directly
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-500 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-600/30 transition hover:from-indigo-500 hover:to-sky-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
