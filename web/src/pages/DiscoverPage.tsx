import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  LayoutGrid,
  Loader2,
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
  type GameCreateResponse,
  type QualityProfile,
} from '../lib/api';
import { DiscoverCard } from '../components/DiscoverCard';
import { PosterArtwork } from '../components/PosterCard';

interface DiscoverPageProps {
  games: Game[];
  profiles: QualityProfile[];
  prowlarrEnabled: boolean;
  refreshTick: number;
  onRequestGame: (item: DiscoverItem) => void;
  onGameAdded: (created: GameCreateResponse) => void;
  onOpenGame: (gameId: number) => void;
  onGoRequests: () => void;
  onBrowseCatalog: (opts?: {
    sort?: 'popular' | 'rating' | 'newest' | 'title';
    genre?: string;
  }) => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

const DEFAULT_VISIBLE_GENRES = 14;

function CarouselRow({
  section,
  addingKey,
  onAction,
  onQuickAdd,
  onSeeAll,
}: {
  section: DiscoverSection;
  addingKey: string | null;
  onAction: (item: DiscoverItem) => void;
  onQuickAdd: (item: DiscoverItem) => void;
  onSeeAll: (section: DiscoverSection) => void;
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
        <div className="flex items-center gap-2">
          {(section.browseSort || section.browseGenre) && (
            <button
              onClick={() => onSeeAll(section)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-900/70 px-3 py-1 text-xs font-medium text-indigo-300 transition hover:border-indigo-500/50 hover:text-white"
            >
              See All <ArrowRight className="h-3 w-3" />
            </button>
          )}
          <div className="hidden items-center gap-1 sm:flex">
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
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar flex gap-4 overflow-x-auto pb-2 scroll-smooth"
      >
        {section.items.map((item) => {
          const key = String(item.igdbId ?? item.steamAppId ?? item.slug);
          return (
            <DiscoverCard
              key={`${section.id}-${key}`}
              item={item}
              onAction={onAction}
              onQuickAdd={onQuickAdd}
              adding={addingKey === key}
              className="w-[155px] shrink-0 sm:w-[172px]"
            />
          );
        })}
      </div>
    </section>
  );
}

export function DiscoverPage({
  games,
  profiles,
  prowlarrEnabled,
  refreshTick,
  onRequestGame,
  onGameAdded,
  onOpenGame,
  onGoRequests,
  onBrowseCatalog,
  onNotify,
}: DiscoverPageProps) {
  const [feed, setFeed] = useState<DiscoverFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [heroIndex, setHeroIndex] = useState(0);
  const [addingKey, setAddingKey] = useState<string | null>(null);

  // Category explorer state (live paginated!)
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [showAllGenres, setShowAllGenres] = useState(false);
  const [genreSort, setGenreSort] = useState<'popular' | 'rating' | 'newest' | 'title'>('popular');
  const [genreItems, setGenreItems] = useState<DiscoverItem[]>([]);
  const [genreTotal, setGenreTotal] = useState(0);
  const [genrePage, setGenrePage] = useState(1);
  const [genreHasMore, setGenreHasMore] = useState(false);
  const [genreLoading, setGenreLoading] = useState(false);
  const [genreLoadingMore, setGenreLoadingMore] = useState(false);

  // Inline every-game search state
  const [liveQuery, setLiveQuery] = useState('');
  const [liveResults, setLiveResults] = useState<DiscoverItem[]>([]);
  const [liveSearching, setLiveSearching] = useState(false);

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

  // Rotate hero spotlight
  useEffect(() => {
    if (!feed || feed.featured.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIndex((i) => (i + 1) % feed.featured.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [feed]);

  // Live every-game search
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

  // Live category pagination
  const fetchGenrePage = useCallback(
    async (genre: string, sort: typeof genreSort, pageNum: number, append: boolean) => {
      if (append) setGenreLoadingMore(true);
      else setGenreLoading(true);
      try {
        const res = await api.browseCatalog({ genre, sort, page: pageNum, pageSize: 24 });
        setGenreItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setGenreTotal(res.totalCount);
        setGenrePage(res.page);
        setGenreHasMore(res.hasMore);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to load category', 'error');
      } finally {
        setGenreLoading(false);
        setGenreLoadingMore(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    if (!selectedGenre) return;
    fetchGenrePage(selectedGenre, genreSort, 1, false);
  }, [selectedGenre, genreSort, fetchGenrePage]);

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

  const handleQuickAdd = async (item: DiscoverItem) => {
    if (item.inLibrary && item.gameId) {
      onOpenGame(item.gameId);
      return;
    }
    const key = String(item.igdbId ?? item.steamAppId ?? item.slug);
    setAddingKey(key);
    try {
      const created = await api.createGame({
        igdbId: item.igdbId ?? null,
        steamAppId: item.steamAppId ?? null,
        slug: item.slug,
        title: item.title,
        releaseDate: item.releaseDate || null,
        summary: item.summary,
        developer: item.developer,
        genres: item.genres,
        platforms: item.platforms.length ? item.platforms : ['win64'],
        coverUrl: item.coverUrl,
        heroUrl: item.heroUrl,
        monitored: true,
        qualityProfileId: profiles[0]?.id ?? null,
        addons: item.addons,
        searchOnAdd: true,
      });
      onGameAdded(created);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add game', 'error');
    } finally {
      setAddingKey(null);
    }
  };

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
  const totalGames = feed.totalCatalogCount || 0;
  const visibleGenres = showAllGenres
    ? feed.genres
    : feed.genres.slice(0, DEFAULT_VISIBLE_GENRES);
  const hiddenCount = Math.max(0, feed.genres.length - DEFAULT_VISIBLE_GENRES);

  return (
    <div className="space-y-8">
      {/* Cinematic Hero Spotlight */}
      {spotlight && (
        <div className="relative overflow-hidden rounded-2xl border border-indigo-500/20 bg-slate-950 shadow-2xl shadow-indigo-950/40">
          <div className="relative min-h-[340px] w-full sm:min-h-[390px]">
            {(spotlight.heroUrl || spotlight.coverUrl) && (
              <img
                key={spotlight.igdbId ?? spotlight.steamAppId ?? spotlight.slug}
                src={spotlight.heroUrl || spotlight.coverUrl || ''}
                alt={spotlight.title}
                className="absolute inset-0 h-full w-full object-cover object-center transition duration-700"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0b0f19] via-[#0b0f19]/85 to-[#0b0f19]/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0f19] via-transparent to-[#0b0f19]/30" />

            <div className="relative flex min-h-[340px] flex-col justify-end gap-6 p-6 sm:min-h-[390px] sm:flex-row sm:items-end sm:p-8">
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
                  {totalGames > 0 && (
                    <button
                      onClick={() => onBrowseCatalog({ sort: 'popular' })}
                      className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200 backdrop-blur-sm transition hover:bg-white/20"
                    >
                      {totalGames.toLocaleString()}+ Games Available
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  {spotlight.rating && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-semibold text-amber-300 backdrop-blur-sm">
                      <Star className="h-3 w-3 fill-amber-300" /> {spotlight.rating}%
                    </span>
                  )}
                  {spotlight.releaseDate && (
                    <span className="text-slate-300">{spotlight.releaseDate.slice(0, 4)}</span>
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
                  {spotlight.inLibrary && spotlight.gameId ? (
                    <button
                      onClick={() => onOpenGame(spotlight.gameId!)}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/35 transition hover:from-indigo-500 hover:to-sky-400"
                    >
                      <Eye className="h-4 w-4" /> Open in Library
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => handleQuickAdd(spotlight)}
                        disabled={addingKey === String(spotlight.igdbId ?? spotlight.steamAppId ?? spotlight.slug)}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/35 transition hover:from-indigo-500 hover:to-sky-400 disabled:opacity-60"
                      >
                        <Plus className="h-4 w-4" />
                        {prowlarrEnabled ? 'Add & Search Prowlarr' : 'Add & Search'}
                      </button>
                      <button
                        onClick={() => handleAction(spotlight)}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-black/40 px-4 py-2.5 text-sm font-medium text-slate-100 backdrop-blur transition hover:bg-black/60"
                      >
                        <Clock className="h-4 w-4" />
                        {spotlight.requestStatus === 'pending' || spotlight.requestStatus === 'approved'
                          ? 'View Request'
                          : 'Request'}
                      </button>
                    </>
                  )}

                  <div className="flex items-center gap-1.5 pl-1">
                    {feed.featured.map((f, idx) => (
                      <button
                        key={f.igdbId ?? f.steamAppId ?? f.slug}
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

      {/* Search Bar + 36-Category Explorer */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-2xl">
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
          <button
            onClick={() => onBrowseCatalog({ sort: 'popular' })}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:text-white"
          >
            <LayoutGrid className="h-4 w-4 text-indigo-400" />
            Full Catalog
          </button>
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
          {visibleGenres.map((g) => (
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
              {g.name}
            </button>
          ))}
          {hiddenCount > 0 && (
            <button
              onClick={() => setShowAllGenres((s) => !s)}
              className="inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20"
            >
              {showAllGenres ? (
                <>
                  Show Less <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  +{hiddenCount} More Categories <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Live Search Results Grid OR Live Category Grid OR All Carousels */}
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
              {liveResults.map((item) => {
                const key = String(item.igdbId ?? item.steamAppId ?? item.slug);
                return (
                  <DiscoverCard
                    key={`live-${key}`}
                    item={item}
                    onAction={handleAction}
                    onQuickAdd={handleQuickAdd}
                    adding={addingKey === key}
                  />
                );
              })}
            </div>
          )}
        </section>
      ) : selectedGenre ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">
                {selectedGenre}
                {genreTotal > 0 && (
                  <span className="ml-2 text-sm font-normal text-slate-400">
                    ({genreTotal.toLocaleString()} games)
                  </span>
                )}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={genreSort}
                onChange={(e) => setGenreSort(e.target.value as typeof genreSort)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="popular">Most Popular</option>
                <option value="rating">Top Rated</option>
                <option value="newest">Newest Releases</option>
                <option value="title">Title (A–Z)</option>
              </select>
              <button
                onClick={() => onBrowseCatalog({ genre: selectedGenre, sort: genreSort })}
                className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
              >
                Open in Catalog
              </button>
              <button
                onClick={() => setSelectedGenre(null)}
                className="text-xs font-medium text-slate-400 hover:text-white"
              >
                Clear
              </button>
            </div>
          </div>

          {genreLoading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-slate-900/70" />
              ))}
            </div>
          ) : genreItems.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 py-12 text-center text-sm text-slate-400">
              No games found in {selectedGenre}.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {genreItems.map((item) => {
                  const key = String(item.igdbId ?? item.steamAppId ?? item.slug);
                  return (
                    <DiscoverCard
                      key={`genre-${key}`}
                      item={item}
                      onAction={handleAction}
                      onQuickAdd={handleQuickAdd}
                      adding={addingKey === key}
                    />
                  );
                })}
              </div>
              {genreHasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    onClick={() => fetchGenrePage(selectedGenre, genreSort, genrePage + 1, true)}
                    disabled={genreLoadingMore}
                    className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-600/20 px-6 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-600/30 disabled:opacity-50"
                  >
                    {genreLoadingMore ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                      </>
                    ) : (
                      `Load More ${selectedGenre} (${genreItems.length} / ${genreTotal.toLocaleString()})`
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <div className="space-y-9">
          {feed.sections.map((section) => (
            <CarouselRow
              key={section.id}
              section={section}
              addingKey={addingKey}
              onAction={handleAction}
              onQuickAdd={handleQuickAdd}
              onSeeAll={(s) =>
                onBrowseCatalog({ sort: s.browseSort, genre: s.browseGenre })
              }
            />
          ))}

          {/* Bottom Full Catalog Banner */}
          <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/60 via-slate-900/80 to-sky-950/60 p-6 text-center sm:flex-row sm:text-left">
            <div>
              <h3 className="text-lg font-bold text-white">
                Explore all {totalGames > 0 ? totalGames.toLocaleString() : '200,000+'} games
              </h3>
              <p className="mt-0.5 text-xs text-slate-300">
                Browse all {feed.genres.length} categories with sorting, platform filters, and one-click Prowlarr search on add.
              </p>
            </div>
            <button
              onClick={() => onBrowseCatalog({ sort: 'popular' })}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 hover:from-indigo-500 hover:to-sky-400"
            >
              Browse Full Catalog <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
