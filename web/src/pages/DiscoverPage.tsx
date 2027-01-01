import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  api,
  formatPlatform,
  type DiscoverFeed,
  type DiscoverItem,
  type DiscoverSection,
  type Game,
} from '../lib/api';
import { DiscoverCard } from '../components/DiscoverCard';
import { PosterArtwork } from '../components/PosterCard';

interface DiscoverPageProps {
  games: Game[];
  refreshTick: number;
  onRequestGame: (item: DiscoverItem) => void;
  onOpenGame: (gameId: number) => void;
  onGoRequests: () => void;
}

function CarouselRow({
  section,
  onAction,
}: {
  section: DiscoverSection;
  onAction: (item: DiscoverItem) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const scroll = (dir: -1 | 1) => {
    if (!scrollerRef.current) return;
    scrollerRef.current.scrollBy({
      left: dir * scrollerRef.current.clientWidth * 0.75,
      behavior: 'smooth',
    });
  };

  if (section.items.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white">{section.title}</h2>
          <p className="text-xs text-slate-400">{section.subtitle}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => scroll(-1)}
            className="rounded-full border border-slate-800 bg-slate-900/80 p-1.5 text-slate-300 transition hover:border-indigo-500/50 hover:text-white"
            aria-label={`Scroll ${section.title} left`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => scroll(1)}
            className="rounded-full border border-slate-800 bg-slate-900/80 p-1.5 text-slate-300 transition hover:border-indigo-500/50 hover:text-white"
            aria-label={`Scroll ${section.title} right`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar flex gap-4 overflow-x-auto pb-2 scroll-smooth"
      >
        {section.items.map((item) => (
          <DiscoverCard
            key={`${section.id}-${item.igdbId ?? item.steamAppId ?? item.slug}`}
            item={item}
            onAction={onAction}
            className="w-[155px] shrink-0 sm:w-[172px]"
          />
        ))}
      </div>
    </section>
  );
}

export function DiscoverPage({
  games,
  refreshTick,
  onRequestGame,
  onOpenGame,
  onGoRequests,
}: DiscoverPageProps) {
  const [feed, setFeed] = useState<DiscoverFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [heroIndex, setHeroIndex] = useState(0);
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [liveQuery, setLiveQuery] = useState('');
  const [liveResults, setLiveResults] = useState<DiscoverItem[]>([]);
  const [liveSearching, setLiveSearching] = useState(false);

  useEffect(() => {
    const q = liveQuery.trim();
    if (q.length < 2) {
      setLiveResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setLiveSearching(true);
      try {
        const res = await api.lookupGames(q);
        if (!active) return;
        const enriched: DiscoverItem[] = res.results.map((r) => {
          const match = games.find(
            (g) =>
              (r.igdbId && g.igdbId === r.igdbId) ||
              (r.steamAppId && g.steamAppId === r.steamAppId) ||
              g.slug === r.slug
          );
          return {
            ...r,
            inLibrary: Boolean(match),
            gameId: match?.id ?? null,
            libraryStatus: match?.status ?? null,
            requestStatus: null,
            requestId: null,
          };
        });
        setLiveResults(enriched);
      } finally {
        if (active) setLiveSearching(false);
      }
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [liveQuery, games]);

  useEffect(() => {
    let active = true;
    api
      .getDiscover()
      .then((data) => {
        if (active) setFeed(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  // Rotate featured spotlight every 8 seconds
  useEffect(() => {
    if (!feed || feed.featured.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIndex((i) => (i + 1) % feed.featured.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [feed]);

  const handleAction = (item: DiscoverItem) => {
    if (item.inLibrary && item.gameId) {
      onOpenGame(item.gameId);
      return;
    }
    if (item.requestStatus === 'pending' || item.requestStatus === 'approved') {
      onGoRequests();
      return;
    }
    onRequestGame(item);
  };

  const allUniqueItems = useMemo(() => {
    if (!feed) return [];
    const map = new Map<string, DiscoverItem>();
    for (const s of feed.sections) {
      for (const item of s.items) {
        map.set(item.slug, item);
      }
    }
    return Array.from(map.values());
  }, [feed]);

  const genreFiltered = useMemo(() => {
    if (!selectedGenre) return [];
    return allUniqueItems.filter((i) => i.genres.includes(selectedGenre));
  }, [allUniqueItems, selectedGenre]);

  if (loading && !feed) {
    return (
      <div className="space-y-6">
        <div className="h-[340px] animate-pulse rounded-2xl bg-slate-900/70" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-slate-900/70" />
          ))}
        </div>
      </div>
    );
  }

  if (!feed) return null;

  const spotlight = feed.featured[heroIndex] || feed.featured[0];

  return (
    <div className="space-y-8">
      {/* Cinematic Hero Spotlight */}
      {spotlight && (
        <div className="relative overflow-hidden rounded-2xl border border-indigo-500/20 bg-slate-950 shadow-2xl shadow-indigo-950/40">
          <div className="relative min-h-[340px] w-full sm:min-h-[380px]">
            {(spotlight.heroUrl || spotlight.coverUrl) && (
              <img
                key={spotlight.igdbId}
                src={spotlight.heroUrl || spotlight.coverUrl || ''}
                alt={spotlight.title}
                className="absolute inset-0 h-full w-full object-cover object-center transition duration-700"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0b0f19] via-[#0b0f19]/85 to-[#0b0f19]/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0f19] via-transparent to-[#0b0f19]/30" />

            <div className="relative flex min-h-[340px] flex-col justify-end gap-6 p-6 sm:min-h-[380px] sm:flex-row sm:items-end sm:p-8">
              <div className="hidden h-52 w-36 shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-2xl sm:block">
                <PosterArtwork
                  title={spotlight.title}
                  coverUrl={spotlight.coverUrl}
                  fallbackCoverUrl={spotlight.fallbackCoverUrl}
                />
              </div>

              <div className="max-w-2xl flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/25 px-2.5 py-0.5 font-semibold text-indigo-200 ring-1 ring-indigo-400/40 backdrop-blur-sm">
                    <Sparkles className="h-3 w-3" /> Spotlight
                  </span>
                  {spotlight.rating && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-semibold text-amber-300 backdrop-blur-sm">
                      <Star className="h-3 w-3 fill-amber-300" /> {spotlight.rating}%
                    </span>
                  )}
                  {spotlight.releaseDate && (
                    <span className="text-slate-300">{spotlight.releaseDate.slice(0, 4)}</span>
                  )}
                  {spotlight.developer && (
                    <span className="text-slate-400">• {spotlight.developer}</span>
                  )}
                </div>

                <h1 className="text-3xl font-extrabold tracking-tight text-white drop-shadow sm:text-4xl">
                  {spotlight.title}
                </h1>

                <p className="line-clamp-3 text-sm leading-relaxed text-slate-200/90">
                  {spotlight.summary}
                </p>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {spotlight.genres.map((g) => (
                    <span
                      key={g}
                      className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200 backdrop-blur-sm"
                    >
                      {g}
                    </span>
                  ))}
                  {spotlight.platforms.slice(0, 4).map((p) => (
                    <span
                      key={p}
                      className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] text-slate-300"
                    >
                      {formatPlatform(p)}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    onClick={() => handleAction(spotlight)}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/35 transition hover:from-indigo-500 hover:to-sky-400"
                  >
                    {spotlight.inLibrary ? (
                      <>
                        <Eye className="h-4 w-4" /> Open in Library
                      </>
                    ) : spotlight.requestStatus === 'pending' ||
                      spotlight.requestStatus === 'approved' ? (
                      <>
                        <Clock className="h-4 w-4" /> View Request
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" /> Request Game
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 pl-1">
                    {feed.featured.map((f, idx) => (
                      <button
                        key={f.igdbId}
                        onClick={() => setHeroIndex(idx)}
                        aria-label={`Spotlight ${f.title}`}
                        className={`h-2 rounded-full transition-all ${
                          idx === heroIndex
                            ? 'w-7 bg-indigo-400'
                            : 'w-2 bg-white/30 hover:bg-white/60'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Every-Game Search Bar + Browse by Genre */}
      <div className="space-y-4">
        <div className="relative max-w-xl">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-indigo-400" />
          <input
            value={liveQuery}
            onChange={(e) => setLiveQuery(e.target.value)}
            placeholder="Search every game (Steam PC, Nintendo, PlayStation, Retro)..."
            className="w-full rounded-xl border border-indigo-500/30 bg-slate-900/90 py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-400 shadow-inner focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          {liveQuery && (
            <button
              onClick={() => {
                setLiveQuery('');
                setLiveResults([]);
              }}
              className="absolute right-3 top-3 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setSelectedGenre(null);
              setLiveQuery('');
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              selectedGenre === null && !liveQuery
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/40'
                : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            All Discover
          </button>
          {feed.genres.slice(0, 10).map((g) => (
            <button
              key={g.name}
              onClick={() => {
                setLiveQuery('');
                setSelectedGenre(selectedGenre === g.name ? null : g.name);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                selectedGenre === g.name
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/40'
                  : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
              }`}
            >
              {g.name} <span className="ml-1 text-[10px] opacity-60">{g.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Live Search Results Grid OR Filtered Genre Grid OR Horizontal Carousels */}
      {liveQuery.trim().length >= 2 ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">
              {liveSearching
                ? `Searching for "${liveQuery.trim()}"...`
                : `Results for "${liveQuery.trim()}" (${liveResults.length})`}
            </h2>
            <button
              onClick={() => setLiveQuery('')}
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              Clear search
            </button>
          </div>
          {liveSearching ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-slate-900/70" />
              ))}
            </div>
          ) : liveResults.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 py-12 text-center text-sm text-slate-400">
              No games found for "{liveQuery.trim()}".
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {liveResults.map((item) => (
                <DiscoverCard
                  key={`live-${item.igdbId ?? item.steamAppId ?? item.slug}`}
                  item={item}
                  onAction={handleAction}
                />
              ))}
            </div>
          )}
        </section>
      ) : selectedGenre ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">
              {selectedGenre} ({genreFiltered.length})
            </h2>
            <button
              onClick={() => setSelectedGenre(null)}
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              Clear filter
            </button>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {genreFiltered.map((item) => (
              <DiscoverCard
                key={item.igdbId ?? item.steamAppId ?? item.slug}
                item={item}
                onAction={handleAction}
              />
            ))}
          </div>
        </section>
      ) : (
        <div className="space-y-8">
          {feed.sections.map((section) => (
            <CarouselRow key={section.id} section={section} onAction={handleAction} />
          ))}
        </div>
      )}
    </div>
  );
}
