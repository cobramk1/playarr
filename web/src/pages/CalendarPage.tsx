import { useEffect, useState } from 'react';
import { Calendar as CalendarIcon, Copy } from 'lucide-react';
import { api, formatPlatform, type Game } from '../lib/api';
import { StatusBadge } from '../components/PosterCard';

export function CalendarPage({
  onSelectGame,
  onNotify,
}: {
  onSelectGame: (id: number) => void;
  onNotify: (msg: string) => void;
}) {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getCalendar()
      .then(setGames)
      .finally(() => setLoading(false));
  }, []);

  const icsUrl = `${window.location.origin}/api/v1/calendar.ics`;

  const copyIcs = async () => {
    try {
      await navigator.clipboard.writeText(icsUrl);
      onNotify('Copied iCalendar (.ics) URL');
    } catch {
      onNotify(icsUrl);
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = games.filter((g) => (g.releaseDate || '') >= today).reverse();
  const released = games.filter((g) => (g.releaseDate || '') < today);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Calendar</h1>
          <p className="text-sm text-slate-400">Release timeline for your tracked games</p>
        </div>
        <button
          onClick={copyIcs}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <Copy className="h-3.5 w-3.5" />
          Copy .ics Feed URL
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading calendar...</div>
      ) : games.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/40 py-14 text-center">
          <CalendarIcon className="mb-3 h-8 w-8 text-slate-500" />
          <p className="text-sm text-slate-400">Add games with release dates to populate the calendar.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {upcoming.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-sky-400">
                Upcoming ({upcoming.length})
              </h2>
              <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/60">
                {upcoming.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => onSelectGame(g.id)}
                    className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-slate-800/50"
                  >
                    <div className="flex items-center gap-4">
                      <span className="w-24 shrink-0 font-mono text-xs text-sky-300">
                        {g.releaseDate}
                      </span>
                      <div>
                        <div className="font-medium text-white">{g.title}</div>
                        <div className="text-xs text-slate-400">
                          {g.platforms.map(formatPlatform).join(', ')}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={g.status} />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
              Released ({released.length})
            </h2>
            <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/60">
              {released.map((g) => (
                <button
                  key={g.id}
                  onClick={() => onSelectGame(g.id)}
                  className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-slate-800/50"
                >
                  <div className="flex items-center gap-4">
                    <span className="w-24 shrink-0 font-mono text-xs text-slate-400">
                      {g.releaseDate}
                    </span>
                    <div>
                      <div className="font-medium text-white">{g.title}</div>
                      <div className="text-xs text-slate-400">
                        {g.platforms.map(formatPlatform).join(', ')}
                      </div>
                    </div>
                  </div>
                  <StatusBadge status={g.status} />
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
