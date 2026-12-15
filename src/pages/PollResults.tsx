import { cn } from '@/lib/cn';
import type { PollOption } from '@/types/db';

/** Grafico a barre orizzontali dei risultati (aggiornato in tempo reale). */
export function PollResults({
  options,
  mine,
  votersByOption,
}: {
  options: PollOption[];
  mine: string[];
  votersByOption?: Map<string, string[]>;
}) {
  const total = options.reduce((s, o) => s + o.vote_count, 0);
  const max = Math.max(1, ...options.map((o) => o.vote_count));
  return (
    <ul className="space-y-3" aria-label="Risultati">
      {options.map((o) => {
        const pct = total ? Math.round((o.vote_count / total) * 100) : 0;
        const leading = o.vote_count === max && o.vote_count > 0;
        const voters = votersByOption?.get(o.id);
        return (
          <li key={o.id}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className={cn('font-medium text-zinc-800 dark:text-zinc-200', leading && 'text-brand-700 dark:text-brand-300')}>
                {o.label}
                {mine.includes(o.id) && <span className="ml-2 text-xs font-normal text-emerald-600">✓ il tuo voto</span>}
              </span>
              <span className="shrink-0 text-xs text-zinc-500 tabular-nums">
                {o.vote_count} · {pct}%
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div
                className={cn('h-full rounded-full transition-all duration-500', leading ? 'bg-brand-600' : 'bg-brand-300 dark:bg-brand-700')}
                style={{ width: `${(o.vote_count / max) * 100}%` }}
              />
            </div>
            {voters && voters.length > 0 && <p className="mt-1 text-xs text-zinc-500">{voters.join(', ')}</p>}
          </li>
        );
      })}
    </ul>
  );
}
