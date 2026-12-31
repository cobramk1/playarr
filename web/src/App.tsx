import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  Gamepad2,
  Library,
  Settings,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  api,
  formatBytes,
  subscribeEvents,
  type Game,
  type QualityProfile,
  type SystemStatus,
} from './lib/api';
import { AddGameModal } from './components/AddGameModal';
import { LibraryPage } from './pages/LibraryPage';
import { GameDetailPage } from './pages/GameDetailPage';
import { CalendarPage } from './pages/CalendarPage';
import { ActivityPage } from './pages/ActivityPage';
import { WantedPage } from './pages/WantedPage';
import { SettingsPage } from './pages/SettingsPage';

type Route = 'library' | 'calendar' | 'activity' | 'wanted' | 'settings';

interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'error';
}

export default function App() {
  const [route, setRoute] = useState<Route>('library');
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [profiles, setProfiles] = useState<QualityProfile[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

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
          evt.type === 'scan_completed'
        ) {
          refreshAll();
        }
      },
      (connected) => setWsConnected(connected)
    );
  }, [refreshAll]);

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
  }> = [
    { key: 'library', label: 'Library', icon: Library, badge: status?.counts.games },
    { key: 'calendar', label: 'Calendar', icon: Calendar },
    { key: 'activity', label: 'Activity', icon: Activity, badge: status?.counts.activeQueue || undefined },
    { key: 'wanted', label: 'Wanted', icon: AlertCircle, badge: status?.counts.wantedTotal || undefined },
    { key: 'settings', label: 'Settings', icon: Settings },
  ];

  const openGame = (id: number) => {
    setSelectedGameId(id);
  };

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-800/80 bg-slate-950/90">
        <div className="flex items-center gap-2.5 border-b border-slate-800/80 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-white shadow">
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">Playarr</div>
            <div className="text-[10px] text-slate-500">v{status?.version || '1.0.0'}</div>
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
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-sky-600/20 text-sky-300 ring-1 ring-inset ring-sky-500/30'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {status && (
          <div className="border-t border-slate-800/80 p-4 text-[11px] text-slate-400">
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
        <header className="flex h-14 items-center justify-end gap-3 border-b border-slate-800/80 bg-slate-950/60 px-6 backdrop-blur">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              status?.igdbMode === 'live'
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Metadata: {status?.igdbMode === 'live' ? 'IGDB Live' : 'Built-in Catalog'}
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
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {selectedGameId !== null ? (
            <GameDetailPage
              gameId={selectedGameId}
              profiles={profiles}
              onBack={() => setSelectedGameId(null)}
              onDeleted={() => {
                setSelectedGameId(null);
                refreshAll();
              }}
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
          onAdded={(title) => {
            notify(`Added "${title}" to library`);
            refreshAll();
          }}
        />
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-lg border px-4 py-2.5 text-sm shadow-lg ${
              t.kind === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
                : 'border-sky-500/40 bg-slate-900/95 text-slate-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
