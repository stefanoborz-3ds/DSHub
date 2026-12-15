import { Link } from 'react-router';
import { Clock, MapPin } from 'lucide-react';
import { cn } from '@/lib/cn';
import { dayKey, formatDue, formatTime, relativeDay, todayKey } from '@/lib/dates';
import type { Assignment, ClassEvent } from '@/types/db';
import { CategoryIcon, CompletionCheck, SubjectBadge } from './Badges';

/** Riga di un compito/verifica/interrogazione con stato di completamento personale. */
export function AssignmentRow({
  assignment: a,
  done,
  onToggle,
  showDate = true,
}: {
  assignment: Assignment;
  done: boolean;
  onToggle?: () => void;
  showDate?: boolean;
}) {
  const overdue = !done && dayKey(a.due_at) < todayKey();
  return (
    <li>
      <Link
        to={`/compiti/${a.id}`}
        className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
      >
        <CategoryIcon category={a.kind} />
        <div className="min-w-0 flex-1">
          <p className={cn('truncate text-sm font-medium text-zinc-900 dark:text-zinc-100', done && 'text-zinc-400 line-through dark:text-zinc-500')}>
            {a.priority === 'high' && <span className="mr-1 text-red-500" title="Priorità alta">●</span>}
            {a.title}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            <SubjectBadge subject={a.subject} />
            {showDate && (
              <span className={cn(overdue && 'font-medium text-red-600 dark:text-red-400')}>
                {overdue ? 'In ritardo · ' : ''}
                {relativeDay(a.due_at)} · {formatDue(a.due_at, a.all_day)}
              </span>
            )}
          </div>
        </div>
        {onToggle && <CompletionCheck done={done} onToggle={onToggle} label={a.title} />}
      </Link>
    </li>
  );
}

export function EventRow({ event: e }: { event: ClassEvent }) {
  return (
    <li>
      <Link to={`/eventi/${e.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
        <CategoryIcon category={e.kind} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{e.title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3" aria-hidden />
              {relativeDay(e.starts_at)} · {formatDue(e.starts_at, e.all_day)}
              {e.ends_at && !e.all_day && dayKey(e.ends_at) === dayKey(e.starts_at) && ` – ${formatTime(e.ends_at)}`}
            </span>
            {e.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3" aria-hidden />
                {e.location}
              </span>
            )}
          </div>
        </div>
      </Link>
    </li>
  );
}
