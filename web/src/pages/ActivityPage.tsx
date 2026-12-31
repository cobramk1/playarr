import { useCallback, useEffect, useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import { api, formatPlatform, type HistoryEvent, type QueueJob } from '../lib/api';

export function ActivityPage({
  refreshTick,
  onNotify,
}: {
  refreshTick: number;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}) {
  const [tab, setTab] = useState<'queue' | 'history'>('queue');
  const [queue, setQueue] = useState<QueueJob[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);

  const load = useCallback(async () => {
    const [q, h] = await Promise.all([api.getQueue(), api.getHistory(100)]);
    setQueue(q);
    setHistory(h);
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Activity</h1>
          <p className="text-sm text-slate-400">Live import queue and audit history</p>
        </div>
        <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-sm">
          <button
            onClick={() => setTab('queue')}
            className={`rounded-md px-3.5 py-1.5 font-medium ${
              tab === 'queue' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Queue ({queue.length})
          </button>
          <button
            onClick={() => setTab('history')}
            className={`rounded-md px-3.5 py-1.5 font-medium ${
              tab === 'history' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            History ({history.length})
          </button>
        </div>
      </div>

      {tab === 'queue' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
          {queue.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">Queue is empty.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {queue.map((job) => (
                  <tr key={job.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{job.title}</div>
                      {job.errorMessage && (
                        <div className="text-[11px] text-rose-400">{job.errorMessage}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{formatPlatform(job.platform)}</td>
                    <td className="px-4 py-3 capitalize">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          job.status === 'completed'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : job.status === 'failed'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="w-40 px-4 py-3">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all ${
                            job.status === 'failed' ? 'bg-rose-500' : 'bg-sky-500'
                          }`}
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {new Date(job.updatedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {job.status === 'failed' && (
                          <button
                            onClick={async () => {
                              try {
                                await api.retryJob(job.id);
                                onNotify('Retry succeeded');
                                load();
                              } catch (err) {
                                onNotify(
                                  err instanceof Error ? err.message : 'Retry failed',
                                  'error'
                                );
                              }
                            }}
                            className="text-sky-400 hover:text-sky-300"
                            title="Retry"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            await api.deleteJob(job.id);
                            load();
                          }}
                          className="text-slate-500 hover:text-rose-400"
                          title="Delete job"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/60">
          {history.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-sm text-slate-400">
              <History className="mb-2 h-6 w-6 text-slate-500" />
              No activity logged yet.
            </div>
          ) : (
            history.map((event) => (
              <div key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
                    {event.eventType.replace(/_/g, ' ')}
                  </span>
                  <span className="text-slate-200">{event.message}</span>
                </div>
                <span className="text-xs text-slate-500">
                  {new Date(event.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
