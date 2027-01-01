import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  ExternalLink,
  Inbox,
  Trash2,
  X,
} from 'lucide-react';
import { api, formatPlatform, type GameRequest } from '../lib/api';
import { PosterArtwork } from '../components/PosterCard';

const STATUS_BADGE: Record<GameRequest['status'], { label: string; cls: string }> = {
  pending: {
    label: 'Pending Approval',
    cls: 'bg-amber-500/20 text-amber-300 ring-amber-500/30',
  },
  approved: {
    label: 'Processing',
    cls: 'bg-indigo-500/20 text-indigo-300 ring-indigo-500/30',
  },
  available: {
    label: 'Available',
    cls: 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/30',
  },
  declined: {
    label: 'Declined',
    cls: 'bg-rose-500/20 text-rose-300 ring-rose-500/30',
  },
};

export function RequestsPage({
  refreshTick,
  onOpenGame,
  onRefreshGlobal,
  onNotify,
}: {
  refreshTick: number;
  onOpenGame: (gameId: number) => void;
  onRefreshGlobal: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}) {
  const [filter, setFilter] = useState<'all' | GameRequest['status']>('all');
  const [requests, setRequests] = useState<GameRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getRequests(filter);
      setRequests(data);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const handleApprove = async (req: GameRequest) => {
    setBusyId(req.id);
    try {
      await api.approveRequest(req.id);
      onNotify(`Approved "${req.title}" and added to library`);
      await load();
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approve failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (req: GameRequest) => {
    const reason = window.prompt(`Optional reason for declining "${req.title}":`, '') ?? null;
    if (reason === null) return;
    setBusyId(req.id);
    try {
      await api.declineRequest(req.id, reason);
      onNotify(`Declined "${req.title}"`);
      await load();
      onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Decline failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (req: GameRequest) => {
    await api.deleteRequest(req.id);
    onNotify(`Removed request for "${req.title}"`);
    await load();
    onRefreshGlobal();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Requests</h1>
          <p className="text-sm text-slate-400">
            Review, approve, or decline game requests from Discover
          </p>
        </div>

        <div className="flex flex-wrap rounded-xl border border-slate-800 bg-slate-900/80 p-1 text-xs">
          {(
            [
              ['all', 'All'],
              ['pending', 'Pending'],
              ['approved', 'Approved'],
              ['available', 'Available'],
              ['declined', 'Declined'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                filter === key
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading && requests.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading requests...</div>
      ) : requests.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 py-16 text-center">
          <Inbox className="mb-3 h-8 w-8 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">No requests yet</p>
          <p className="mt-1 text-xs text-slate-400">
            Head to Discover or use the search bar above to request games.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => {
            const badge = STATUS_BADGE[req.status];
            return (
              <div
                key={req.id}
                className="relative overflow-hidden rounded-xl border border-slate-800/90 bg-slate-900/70 transition hover:border-slate-700"
              >
                {(req.heroUrl || req.coverUrl) && (
                  <img
                    src={req.heroUrl || req.coverUrl || ''}
                    alt=""
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15 blur-sm"
                  />
                )}
                <div className="relative flex flex-col gap-4 bg-gradient-to-r from-[#0f172a]/95 via-[#0f172a]/85 to-[#0f172a]/70 p-4 sm:flex-row sm:items-center">
                  <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg border border-white/10 shadow-md">
                    <PosterArtwork title={req.title} coverUrl={req.coverUrl} />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-base font-bold text-white">{req.title}</span>
                      {req.releaseDate && (
                        <span className="text-xs text-slate-400">
                          ({req.releaseDate.slice(0, 4)})
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${badge.cls}`}
                      >
                        {req.status === 'pending' && <Clock className="h-3 w-3" />}
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>
                        Requested by <strong className="text-slate-200">{req.requestedBy}</strong>
                      </span>
                      <span>• {new Date(req.createdAt).toLocaleDateString()}</span>
                      <div className="flex flex-wrap gap-1 pl-1">
                        {req.requestedPlatforms.map((p) => (
                          <span
                            key={p}
                            className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-300"
                          >
                            {formatPlatform(p)}
                          </span>
                        ))}
                      </div>
                    </div>

                    {req.note && (
                      <div className="text-xs italic text-slate-300">“{req.note}”</div>
                    )}
                    {req.declineReason && (
                      <div className="text-xs text-rose-300">
                        Decline reason: {req.declineReason}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    {req.status === 'pending' && (
                      <>
                        <button
                          onClick={() => handleApprove(req)}
                          disabled={busyId === req.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => handleDecline(req)}
                          disabled={busyId === req.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" /> Decline
                        </button>
                      </>
                    )}
                    {req.gameId && (
                      <button
                        onClick={() => onOpenGame(req.gameId!)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(req)}
                      className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                      title="Delete request"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
