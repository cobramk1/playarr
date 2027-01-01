import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  Loader2,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  api,
  formatPlatform,
  type DiscoverItem,
  type GameCreateResponse,
  type QualityProfile,
} from '../lib/api';
import { PosterArtwork } from '../components/PosterCard';

interface CatalogPageProps {
  profiles: QualityProfile[];
  prowlarrEnabled: boolean;
  initialSort?: 'popular' | 'rating' | 'newest' | 'title';
  initialGenre?: string;
  onGameAdded: (created: GameCreateResponse) => void;
  onOpenGame: (gameId: number) => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

export function CatalogPage({
  profiles,
  prowlarrEnabled,
  initialSort = 'popular',
  initialGenre = '',
  onGameAdded,
  onOpenGame,
  onNotify,
}: CatalogPageProps) {
  const [items, setItems] = useState<DiscoverItem[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [mode, setMode] = useState<'live' | 'catalog'>('live');

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<'popular' | 'rating' | 'newest' | 'title'>(initialSort);
  const [genre, setGenre] = useState(initialGenre);
  const [platform, setPlatform] = useState('all');

  useEffect(() => {
    setSort(initialSort);
  }, [initialSort]);

  useEffect(() => {
    setGenre(initialGenre);
  }, [initialGenre]);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [addingKey, setAddingKey] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  const fetchPage = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await api.browseCatalog({
          page: pageNum,
          pageSize: 24,
          sort,
          genre,
          platform,
          q: debouncedQuery,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotalCount(res.totalCount);
        setHasMore(res.hasMore);
        setPage(res.page);
        setMode(res.mode);
        if (res.genres.length > 0) setGenres(res.genres);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to load catalog', 'error');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [sort, genre, platform, debouncedQuery, onNotify]
  );

  useEffect(() => {
    fetchPage(1, false);
  }, [fetchPage]);

  const itemKey = (item: DiscoverItem) => String(item.igdbId ?? item.steamAppId ?? item.slug);

  const handleAddAndSearch = async (item: DiscoverItem) => {
    if (item.inLibrary && item.gameId) {
      onOpenGame(item.gameId);
      return;
    }
    const key = itemKey(item);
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
      setItems((prev) =>
        prev.map((it) =>
          itemKey(it) === key
            ? { ...it, inLibrary: true, gameId: created.id, libraryStatus: created.status }
            : it
        )
      );
      onGameAdded(created);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add game', 'error');
    } finally {
      setAddingKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">All Games Catalog</h1>
          <p className="text-sm text-slate-400">
            Browse {totalCount.toLocaleString()} {mode === 'live' ? 'live games' : 'games'} — click{' '}
            <strong className="text-indigo-300">Add</strong> to monitor and{' '}
            {prowlarrEnabled ? 'auto-search Prowlarr' : 'search configured indexers'}.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            prowlarrEnabled
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
          }`}
        >
          {prowlarrEnabled
            ? 'Prowlarr Search-on-Add Active'
            : 'Tip: Connect Prowlarr in Settings → Indexers'}
        </span>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search catalog by title..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-8 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="popular">Most Popular</option>
            <option value="rating">Top Rated</option>
            <option value="newest">Newest Releases</option>
            <option value="title">Title (A–Z)</option>
          </select>
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Platforms</option>
            <option value="win64">Windows</option>
            <option value="linux">Linux</option>
            <option value="macos">macOS</option>
          </select>
        </div>

        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            onClick={() => setGenre('')}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
              genre === ''
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            All Genres
          </button>
          {genres.map((g) => (
            <button
              key={g}
              onClick={() => setGenre(genre === g ? '' : g)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                genre === g
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Poster Grid */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-slate-900/70" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 py-14 text-center text-sm text-slate-400">
          No games matched those filters.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {items.map((item) => {
              const key = itemKey(item);
              const isAdding = addingKey === key;
              const year = item.releaseDate ? item.releaseDate.slice(0, 4) : '';
              return (
                <div
                  key={key}
                  className="group flex flex-col overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/70 transition hover:border-indigo-500/60 hover:shadow-xl hover:shadow-indigo-950/40"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-950">
                    <PosterArtwork
                      title={item.title}
                      coverUrl={item.coverUrl}
                      fallbackCoverUrl={item.fallbackCoverUrl}
                      className="transition duration-300 group-hover:scale-105"
                    />
                    {year && (
                      <span className="absolute left-2 top-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur-sm">
                        {year}
                      </span>
                    )}
                    {item.inLibrary && (
                      <span
                        title={item.libraryStatus === 'available' ? 'Available' : 'In Library'}
                        className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-white shadow ${
                          item.libraryStatus === 'available' ? 'bg-emerald-500' : 'bg-sky-500'
                        }`}
                      >
                        {item.libraryStatus === 'available' ? (
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-2.5">
                    <div>
                      <div className="line-clamp-1 text-xs font-semibold text-white" title={item.title}>
                        {item.title}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="truncate">
                          {item.platforms.slice(0, 2).map(formatPlatform).join(', ')}
                        </span>
                        {item.rating && (
                          <span className="ml-1 inline-flex shrink-0 items-center gap-0.5 text-amber-300">
                            <Star className="h-2.5 w-2.5 fill-amber-300" />
                            {item.rating}%
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => handleAddAndSearch(item)}
                      disabled={isAdding}
                      className={`mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition disabled:opacity-60 ${
                        item.inLibrary
                          ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                          : 'bg-gradient-to-r from-indigo-600 to-sky-500 text-white hover:from-indigo-500 hover:to-sky-400'
                      }`}
                    >
                      {isAdding ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" /> Adding...
                        </>
                      ) : item.inLibrary ? (
                        <>
                          <Eye className="h-3 w-3" /> Open
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" /> Add &amp; Search
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                onClick={() => fetchPage(page + 1, true)}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-600/20 px-6 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-600/30 disabled:opacity-50"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading more games...
                  </>
                ) : (
                  `Load More Games (${items.length} / ${totalCount.toLocaleString()})`
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
