import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { formatPlatform, type Game } from '../lib/api';

const GRADIENTS = [
  'from-sky-900 via-indigo-950 to-slate-950',
  'from-emerald-900 via-teal-950 to-slate-950',
  'from-violet-900 via-purple-950 to-slate-950',
  'from-amber-900 via-orange-950 to-slate-950',
  'from-rose-900 via-pink-950 to-slate-950',
  'from-cyan-900 via-slate-900 to-slate-950',
];

function hashTitle(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function StatusBadge({ status }: { status: Game['status'] }) {
  if (status === 'available') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-inset ring-emerald-500/30">
        Available
      </span>
    );
  }
  if (status === 'update_available') {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300 ring-1 ring-inset ring-amber-500/30">
        Update
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-300 ring-1 ring-inset ring-rose-500/30">
      Missing
    </span>
  );
}

export function PosterArtwork({
  title,
  coverUrl,
  fallbackCoverUrl = null,
  className = '',
}: {
  title: string;
  coverUrl: string | null;
  fallbackCoverUrl?: string | null;
  className?: string;
}) {
  const [stage, setStage] = useState<'primary' | 'fallback' | 'monogram'>(
    coverUrl ? 'primary' : fallbackCoverUrl ? 'fallback' : 'monogram'
  );

  useEffect(() => {
    setStage(coverUrl ? 'primary' : fallbackCoverUrl ? 'fallback' : 'monogram');
  }, [coverUrl, fallbackCoverUrl]);

  const grad = GRADIENTS[hashTitle(title) % GRADIENTS.length];
  const initials = title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  if (stage === 'primary' && coverUrl) {
    return (
      <img
        src={coverUrl}
        alt={title}
        onError={() => setStage(fallbackCoverUrl ? 'fallback' : 'monogram')}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  if (stage === 'fallback' && fallbackCoverUrl) {
    return (
      <img
        src={fallbackCoverUrl}
        alt={title}
        onError={() => setStage('monogram')}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${grad} p-4 text-center select-none ${className}`}
    >
      <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-xl bg-white/10 text-2xl font-bold tracking-wider text-white/90 ring-1 ring-white/15 backdrop-blur-sm">
        {initials || 'G'}
      </div>
      <div className="line-clamp-2 text-xs font-medium text-white/75">{title}</div>
    </div>
  );
}

export function PosterCard({ game, onClick }: { game: Game; onClick: () => void }) {
  const year = game.releaseDate ? game.releaseDate.slice(0, 4) : '';
  return (
    <button
      onClick={onClick}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 text-left transition hover:border-sky-500/60 hover:bg-slate-900"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-950">
        <PosterArtwork
          title={game.title}
          coverUrl={game.coverUrl}
          className="transition duration-300 group-hover:scale-105"
        />
        <div className="absolute left-2 top-2">
          <StatusBadge status={game.status} />
        </div>
        <div
          className="absolute right-2 top-2 rounded-full bg-slate-950/70 p-1 text-slate-300 backdrop-blur"
          title={game.monitored ? 'Monitored' : 'Unmonitored'}
        >
          {game.monitored ? <Eye className="h-3.5 w-3.5 text-sky-400" /> : <EyeOff className="h-3.5 w-3.5 text-slate-500" />}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="line-clamp-1 text-sm font-semibold text-slate-100 group-hover:text-sky-300">
          {game.title}
        </div>
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="truncate">{game.developer || 'Unknown studio'}</span>
          {year && <span className="ml-2 shrink-0">{year}</span>}
        </div>
        <div className="mt-auto flex flex-wrap gap-1 pt-1">
          {game.platforms.slice(0, 3).map((p) => (
            <span
              key={p}
              className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300"
            >
              {formatPlatform(p)}
            </span>
          ))}
          {game.platforms.length > 3 && (
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
              +{game.platforms.length - 3}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
