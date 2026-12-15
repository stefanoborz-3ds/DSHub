import { Check } from 'lucide-react';
import { CATEGORY_META } from '@/lib/categories';
import { cn } from '@/lib/cn';
import type { CalendarCategory, SubjectRef } from '@/types/db';
import { Badge } from './ui/Badge';

export function CategoryBadge({ category, className }: { category: CalendarCategory; className?: string }) {
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;
  return (
    <Badge className={cn(meta.badge, className)} icon={<Icon className="size-3" aria-hidden />}>
      {meta.label}
    </Badge>
  );
}

export function SubjectBadge({ subject }: { subject: SubjectRef | null | undefined }) {
  if (!subject) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
      <span className="size-2 rounded-full" style={{ backgroundColor: subject.color }} aria-hidden />
      {subject.name}
    </span>
  );
}

export function CategoryIcon({ category, className }: { category: CalendarCategory; className?: string }) {
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;
  return (
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset', meta.badge, className)}>
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

/** Casella di completamento personale (privata). */
export function CompletionCheck({
  done,
  onToggle,
  disabled,
  label,
}: {
  done: boolean;
  onToggle: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Segna "${label}" come da fare` : `Segna "${label}" come completato`}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-150 active:scale-90',
        done
          ? 'border-emerald-500 bg-emerald-500 text-white'
          : 'border-zinc-300 text-transparent hover:border-emerald-400 hover:text-emerald-400 dark:border-zinc-600',
      )}
    >
      <Check className="size-3.5" strokeWidth={3} aria-hidden />
    </button>
  );
}
