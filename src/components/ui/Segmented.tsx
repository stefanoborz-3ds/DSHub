import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Selettore a schede compatto (es. Mese/Settimana, Da fare/Completati). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: ReactNode; count?: number }>;
  className?: string;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn('inline-flex max-w-full flex-wrap gap-0.5 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800/80', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-all',
            value === o.value
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200',
          )}
        >
          {o.label}
          {o.count !== undefined && o.count > 0 && (
            <span className="rounded-full bg-zinc-200 px-1.5 text-xs tabular-nums text-zinc-700 dark:bg-zinc-600 dark:text-zinc-200">{o.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
