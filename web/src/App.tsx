import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  Compass,
  Gamepad2,
  Inbox,
  LayoutGrid,
  Library,
  Search,
  Settings,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  api,
  formatBytes,
  subscribeEvents,
  type Game,
  type GameCreateResponse,
  type LookupGame,
  type QualityProfile,
  type ReleaseCandidate,
  type SystemStatus,
} from './lib/api';
import { AddGameModal } from './components/AddGameModal';
import { RequestGameModal } from './components/RequestGameModal';
import { PosterArtwork } from './components/PosterCard';
import { DiscoverPage } from './pages/DiscoverPage';
import { CatalogPage } from './pages/CatalogPage';
import { RequestsPage } from './pages/RequestsPage';
import { LibraryPage } from './pages/LibraryPage';
import { GameDetailPage } from './pages/GameDetailPage';
import { CalendarPage } from './pages/CalendarPage';
import { ActivityPage } from './pages/ActivityPage';
import { WantedPage } from './pages/WantedPage';
import { SettingsPage } from './pages/SettingsPage';

type Route =
  | 'discover'
  | 'catalog'
  | 'requests'
  | 'library'
  | 'calendar'
  | 'activity'
  | 'wanted'
  | 'settings';

interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'error';
}

export default function App() {
  const [route, setRoute] = useState<Route>('discover');
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);
  const [initialSearchResults, setInitialSearchResults] = useState<{
    releases: ReleaseCandidate[];
    indexerErrors: Array<{ indexerId: number; name: string; error: string }>;
  } | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [requestTarget, setRequestTarget] = useState<LookupGame | null>(null);
  const [catalogPreset, setCatalogPreset] = useState<{
    sort?: 'popular' | 'rating' | 'newest' | 'title';
    genre?: string;
  }>({});

  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [profiles, setProfiles] = useState<QualityProfile[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Global Seerr-style live search state
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<LookupGame[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const notify = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [st, gm, pr] = await Promise.all([
        api.getSystemStatus(),
        api.getGames(),
        api.getProfiles(),
      ]);
      setStatus(st);
      setGames(gm);
      setProfiles(pr);
      setRefreshTick((t) => t + 1);
    } catch {
      // ignore during startup
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    return subscribeEvents(
      (evt) => {
        if (
          evt.type === 'library_updated' ||
          evt.type === 'queue_updated' ||
          evt.type === 'scan_completed' ||
          evt.type === 'requests_updated'
        ) {
          refreshAll();
        }
      },
      (connected) => setWsConnected(connected)
    );
  }, [refreshAll]);

  // Debounced global search lookup
  useEffect(() => {
    const q = globalQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await api.lookupGames(q);
        if (active) setSearchResults(res.results.slice(0, 8));
      } catch {
        // ignore
      } finally {
        if (active) setSearchLoading(false);
      }
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [globalQuery]);

  // Close search dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await api.scanLibrary();
      notify(
        `Scan complete: ${res.watch.imported} imported, ${res.library.registered} registered`
      );
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scan failed', 'error');
    } finally {
      setScanning(false);
    }
  };

  const navItems: Array<{
    key: Route;
    label: string;
    icon: typeof Library;
    badge?: number;
    badgeAccent?: 'indigo' | 'slate';
  }> = [
    { key: 'discover', label: 'Discover', icon: Compass },
    { key: 'catalog', label: 'Catalog', icon: LayoutGrid },
    {
      key: 'requests',
      label: 'Requests',
      icon: Inbox,
      badge: status?.counts.pendingRequests || undefined,
      badgeAccent: 'indigo',
    },
    { key: 'library', label: 'Library', icon: Library, badge: status?.counts.games },
    { key: 'calendar', label: 'Calendar', icon: Calendar },
    {
      key: 'activity',
      label: 'Activity',
      icon: Activity,
      badge: status?.counts.activeQueue || undefined,
    },
    {
      key: 'wanted',
      label: 'Wanted',
      icon: AlertCircle,
      badge: status?.counts.wantedTotal || undefined,
    },
    { key: 'settings', label: 'Settings', icon: Settings },
  ];

  const openGame = (id: number) => {
    setInitialSearchResults(null);
    setSelectedGameId(id);
  };

  const handleAddedWithProwlarr = (created: GameCreateResponse) => {
    refreshAll();
    const ps = created.prowlarrSearch;
    if (ps?.autoGrabbed) {
      notify(
        `Added "${created.title}" & auto-grabbed "${ps.autoGrabbed.title}" via ${ps.autoGrabbed.clientName}`
      );
      setInitialSearchResults(null);
      setSelectedGameId(created.id);
      return;
    }
    if (ps?.searched) {
      notify(
        `Added "${created.title}" — Prowlarr found ${ps.releaseCount} release${ps.releaseCount === 1 ? '' : 's'}`
      );
      setInitialSearchResults({
        releases: ps.releases,
        indexerErrors: ps.indexerErrors,
      });
      setSelectedGameId(created.id);
      return;
    }
    notify(`Added "${created.title}". Connect Prowlarr in Settings → Indexers to auto-search.`);
  };

  const handleSelectSearchResult = (item: LookupGame) => {
    setSearchOpen(false);
    setGlobalQuery('');
    const existing = games.find(
      (g) =>
        (item.igdbId && g.igdbId === item.igdbId) ||
        (item.steamAppId && g.steamAppId === item.steamAppId) ||
        g.slug === item.slug
    );
    if (existing) {
      openGame(existing.id);
    } else {
      setRequestTarget(item);
    }
  };

  return (
    <div className="flex min-h-screen text-slate-100">
      {/* Sidebar */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-800/70 bg-[#0d1220]/90 backdrop-blur">
        <div className="flex items-center gap-2.5 border-b border-slate-800/70 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-lg shadow-indigo-600/30">
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">Playarr</div>
            <div className="text-[10px] text-indigo-300/70">Discover • Manage</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.key && selectedGameId === null;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setRoute(item.key);
                  setSelectedGameId(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600/25 to-sky-500/15 text-white ring-1 ring-inset ring-indigo-500/40'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? 'text-indigo-400' : ''}`} />
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      item.badgeAccent === 'indigo'
                        ? 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/50'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {status && (
          <div className="border-t border-slate-800/70 p-4 text-[11px] text-slate-400">
            <div className="flex justify-between">
              <span>Library size</span>
              <span className="text-slate-200">{formatBytes(status.storage.totalSizeBytes)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>Watch pending</span>
              <span className="text-slate-200">{status.watchFilesPending}</span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-800/70 bg-[#0b0f19]/80 px-6 backdrop-blur-md">
          {/* Seerr-style Global Search Bar */}
          <div ref={searchBoxRef} className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={globalQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setGlobalQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search & request games..."
              className="w-full rounded-full border border-slate-700/80 bg-slate-900/90 py-2 pl-9 pr-8 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {globalQuery && (
              <button
                onClick={() => {
                  setGlobalQuery('');
                  setSearchResults([]);
                }}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {searchOpen && globalQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-12 z-40 max-h-96 overflow-y-auto rounded-2xl border border-slate-700/90 bg-[#111827] p-2 shadow-2xl shadow-black/60">
                {searchLoading ? (
                  <div className="py-6 text-center text-xs text-slate-400">Searching...</div>
                ) : searchResults.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No games found.</div>
                ) : (
                  <div className="space-y-1">
                    {searchResults.map((item) => {
                      const inLib = games.some(
                        (g) =>
                          (item.igdbId && g.igdbId === item.igdbId) ||
                          (item.steamAppId && g.steamAppId === item.steamAppId) ||
                          g.slug === item.slug
                      );
                      const sourceLabel =
                        item.source === 'igdb'
                          ? 'IGDB'
                          : item.source === 'steam'
                            ? 'Steam'
                            : item.source === 'wikipedia'
                              ? 'Console'
                              : '';
                      return (
                        <button
                          key={item.igdbId ?? item.steamAppId ?? item.slug}
                          onClick={() => handleSelectSearchResult(item)}
                          className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-slate-800/80"
                        >
                          <div className="h-12 w-9 shrink-0 overflow-hidden rounded-md border border-white/10">
                            <PosterArtwork
                              title={item.title}
                              coverUrl={item.coverUrl}
                              fallbackCoverUrl={item.fallbackCoverUrl}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-white">
                              {item.title}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">
                              {item.releaseDate ? `${item.releaseDate.slice(0, 4)} • ` : ''}
                              {item.developer || item.genres[0] || sourceLabel || 'Game'}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              inLib
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-indigo-500/20 text-indigo-300'
                            }`}
                          >
                            {inLib ? 'In Library' : 'Request'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="hidden items-center gap-2.5 sm:flex">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                status?.metadataMode === 'igdb'
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                  : 'bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30'
              }`}
            >
              {status?.metadataMode === 'igdb' ? 'IGDB Live' : 'All Games Live'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                wsConnected
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {wsConnected ? 'Live' : 'Reconnecting'}
            </span>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {selectedGameId !== null ? (
            <GameDetailPage
              gameId={selectedGameId}
              profiles={profiles}
              initialSearchResults={initialSearchResults}
              onConsumedInitialSearch={() => setInitialSearchResults(null)}
              onBack={() => {
                setSelectedGameId(null);
                setInitialSearchResults(null);
              }}
              onDeleted={() => {
                setSelectedGameId(null);
                setInitialSearchResults(null);
                refreshAll();
              }}
              onNotify={notify}
            />
          ) : route === 'discover' ? (
            <DiscoverPage
              games={games}
              profiles={profiles}
              prowlarrEnabled={Boolean(status?.prowlarrEnabled)}
              refreshTick={refreshTick}
              onRequestGame={(item) => setRequestTarget(item)}
              onGameAdded={handleAddedWithProwlarr}
              onOpenGame={openGame}
              onGoRequests={() => setRoute('requests')}
              onBrowseCatalog={(opts) => {
                setCatalogPreset(opts || {});
                setRoute('catalog');
              }}
              onNotify={notify}
            />
          ) : route === 'catalog' ? (
            <CatalogPage
              profiles={profiles}
              prowlarrEnabled={Boolean(status?.prowlarrEnabled)}
              initialSort={catalogPreset.sort}
              initialGenre={catalogPreset.genre}
              onGameAdded={handleAddedWithProwlarr}
              onOpenGame={openGame}
              onNotify={notify}
            />
          ) : route === 'requests' ? (
            <RequestsPage
              refreshTick={refreshTick}
              onOpenGame={openGame}
              onRefreshGlobal={refreshAll}
              onNotify={notify}
            />
          ) : route === 'library' ? (
            <LibraryPage
              games={games}
              scanning={scanning}
              onAddGame={() => setShowAddModal(true)}
              onScan={handleScan}
              onSelectGame={openGame}
            />
          ) : route === 'calendar' ? (
            <CalendarPage onSelectGame={openGame} onNotify={(m) => notify(m)} />
          ) : route === 'activity' ? (
            <ActivityPage refreshTick={refreshTick} onNotify={notify} />
          ) : route === 'wanted' ? (
            <WantedPage refreshTick={refreshTick} onSelectGame={openGame} />
          ) : (
            <SettingsPage
              status={status}
              onRefreshGlobal={refreshAll}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {showAddModal && (
        <AddGameModal
          profiles={profiles}
          onClose={() => setShowAddModal(false)}
          onAdded={handleAddedWithProwlarr}
        />
      )}

      {requestTarget && (
        <RequestGameModal
          game={requestTarget}
          profiles={profiles}
          onClose={() => setRequestTarget(null)}
          onSubmitted={(title, reqStatus, createdGame) => {
            if (createdGame) {
              handleAddedWithProwlarr(createdGame);
              return;
            }
            notify(
              reqStatus === 'approved'
                ? `Auto-approved "${title}" and added to library`
                : `Requested "${title}"`
            );
            refreshAll();
          }}
        />
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border px-4 py-2.5 text-sm shadow-xl backdrop-blur ${
              t.kind === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
                : 'border-indigo-500/40 bg-slate-900/95 text-slate-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
