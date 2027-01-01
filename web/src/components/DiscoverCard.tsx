import { Check, Clock, Eye, Loader2, Plus, Star } from 'lucide-react';
import type { DiscoverItem } from '../lib/api';
import { PosterArtwork } from './PosterCard';

interface DiscoverCardProps {
  item: DiscoverItem;
  onAction: (item: DiscoverItem) => void;
  onQuickAdd?: (item: DiscoverItem) => void;
  adding?: boolean;
  className?: string;
}

export function DiscoverCard({
  item,
  onAction,
  onQuickAdd,
  adding = false,
  className = '',
}: DiscoverCardProps) {
  const year = item.releaseDate ? item.releaseDate.slice(0, 4) : '';
  const isAvailable = item.libraryStatus === 'available';
  const isRequested =
    item.requestStatus === 'pending' || item.requestStatus === 'approved';
  const inLib = item.inLibrary;

  return (
    <div
      onClick={() => onAction(item)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onAction(item);
      }}
      className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/70 transition duration-200 hover:-translate-y-1 hover:border-indigo-500/70 hover:shadow-xl hover:shadow-indigo-950/50 ${className}`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-950">
        <PosterArtwork
          title={item.title}
          coverUrl={item.coverUrl}
          fallbackCoverUrl={item.fallbackCoverUrl}
          className="transition duration-300 group-hover:scale-105"
        />

        {/* Top-left year chip */}
        <div className="absolute left-2 top-2 flex items-center gap-1">
          {year && (
            <span className="rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur-sm">
              {year}
            </span>
          )}
        </div>

        {/* Top-right Seerr circular status badge */}
        <div className="absolute right-2 top-2">
          {isAvailable ? (
            <span
              title="Available in Library"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md ring-2 ring-emerald-300/40"
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </span>
          ) : isRequested ? (
            <span
              title={item.requestStatus === 'approved' ? 'Approved' : 'Pending Approval'}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500 text-white shadow-md ring-2 ring-indigo-300/40"
            >
              <Clock className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
          ) : inLib ? (
            <span
              title="Monitored in Library"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-white shadow-md ring-2 ring-sky-300/40"
            >
              <Eye className="h-3.5 w-3.5" />
            </span>
          ) : null}
        </div>

        {/* Hover overlay with quick CTA */}
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-[#0b0f19] via-[#0b0f19]/65 to-transparent p-3 opacity-0 transition duration-200 group-hover:opacity-100">
          {item.rating && (
            <div className="mb-1.5 inline-flex w-fit items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-sm">
              <Star className="h-2.5 w-2.5 fill-amber-300" />
              {item.rating}%
            </div>
          )}
          <div className="line-clamp-2 text-xs font-bold leading-snug text-white">
            {item.title}
          </div>
          <div className="mt-0.5 truncate text-[10px] text-slate-300">
            {item.developer || item.genres.slice(0, 2).join(', ') || (item.source === 'steam' ? 'Steam' : 'Game')}
          </div>
          <div className="mt-2.5 space-y-1.5">
            {inLib ? (
              <span className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-white/15 py-1.5 text-[11px] font-semibold text-white backdrop-blur hover:bg-white/25">
                <Eye className="h-3 w-3" /> Open in Library
              </span>
            ) : isRequested ? (
              <span className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-indigo-500/80 py-1.5 text-[11px] font-semibold text-white backdrop-blur">
                <Clock className="h-3 w-3" />{' '}
                {item.requestStatus === 'approved' ? 'Approved' : 'Requested'}
              </span>
            ) : onQuickAdd ? (
              <>
                <button
                  type="button"
                  disabled={adding}
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickAdd(item);
                  }}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-500 py-1.5 text-[11px] font-semibold text-white shadow-md hover:from-indigo-500 hover:to-sky-400 disabled:opacity-60"
                >
                  {adding ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" /> Adding...
                    </>
                  ) : (
                    <>
                      <Plus className="h-3 w-3" /> Add &amp; Search
                    </>
                  )}
                </button>
                <span className="block text-center text-[10px] text-slate-300 hover:text-white">
                  or click for Request / Details
                </span>
              </>
            ) : (
              <span className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-500 py-1.5 text-[11px] font-semibold text-white shadow-md">
                <Plus className="h-3 w-3" /> Request
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Footer caption */}
      <div className="p-2.5">
        <div className="line-clamp-1 text-xs font-semibold text-slate-100">{item.title}</div>
        <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
          <span className="truncate">{item.genres[0] || (item.source === 'steam' ? 'PC Game' : 'Game')}</span>
          {item.rating && (
            <span className="ml-1 inline-flex shrink-0 items-center gap-0.5 text-amber-300/90">
              <Star className="h-2.5 w-2.5 fill-amber-300/90" />
              {item.rating}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
