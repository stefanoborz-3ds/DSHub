import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarPlus, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useCalendarItems, type CalendarItem } from '@/api/calendar';
import { useCompletions } from '@/api/assignments';
import { useProfile } from '@/hooks/useAuth';
import { can } from '@/lib/permissions';
import { CALENDAR_CATEGORIES, CATEGORY_META } from '@/lib/categories';
import {
  addDays,
  addMonths,
  formatLongDay,
  formatMonthYear,
  formatShortDay,
  monthGrid,
  startOfMonth,
  startOfWeek,
  todayKey,
  weekDays,
  weekdayShort,
  type DayKey,
} from '@/lib/dates';
import { cn } from '@/lib/cn';
import type { AssignmentKind, CalendarCategory, EventKind } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { AssignmentFormModal } from '@/components/forms/AssignmentFormModal';
import { EventFormModal } from '@/components/forms/EventFormModal';

type View = 'mese' | 'settimana';

function ItemChip({ item, done }: { item: CalendarItem; done: boolean }) {
  const meta = CATEGORY_META[item.category];
  const Icon = meta.icon;
  return (
    <Link
      to={item.href}
      title={`${meta.label}: ${item.title}`}
      className={cn(
        'flex items-center gap-1 truncate rounded-md border-l-[3px] px-1.5 py-0.5 text-[11px] leading-4 font-medium transition hover:brightness-95',
        meta.chip,
        done && 'opacity-50 line-through',
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      {item.time && <span className="hidden shrink-0 tabular-nums opacity-70 2xl:inline">{item.time}</span>}
      <span className="truncate">{item.title}</span>
    </Link>
  );
}

function AgendaItem({ item, done }: { item: CalendarItem; done: boolean }) {
  const meta = CATEGORY_META[item.category];
  const Icon = meta.icon;
  return (
    <li>
      <Link to={item.href} className="flex items-start gap-3 rounded-xl p-2.5 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
        <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', meta.badge)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn('text-sm font-medium text-zinc-900 dark:text-zinc-100', done && 'text-zinc-400 line-through')}>
            {item.highPriority && <span className="mr-1 text-red-500">●</span>}
            {item.title}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {meta.label}
            {item.subject && ` · ${item.subject.name}`}
            {item.time ? ` · ${item.time}` : ' · tutto il giorno'}
            {item.span && ` · giorno ${item.span.index} di ${item.span.total}`}
            {done && ' · completato'}
          </p>
        </div>
      </Link>
    </li>
  );
}

export default function CalendarPage() {
  const profile = useProfile();
  const [params, setParams] = useSearchParams();
  const view: View = params.get('vista') === 'settimana' ? 'settimana' : 'mese';
  const anchor: DayKey = /^\d{4}-\d{2}-\d{2}$/.test(params.get('data') ?? '') ? params.get('data')! : todayKey();
  const [selected, setSelected] = useState<DayKey>(anchor);
  const [hidden, setHidden] = useState<Set<CalendarCategory>>(new Set());
  const [creating, setCreating] = useState<null | 'menu' | AssignmentKind | EventKind>(null);
  const today = todayKey();
  const canManage = can(profile, 'content.manage');

  const days = useMemo(() => (view === 'mese' ? monthGrid(anchor) : weekDays(anchor)), [view, anchor]);
  const from = days[0];
  const to = days[days.length - 1];
  const { data: items, isPending, isError, error, refetch, isFetching } = useCalendarItems(from, to);
  const { data: completions } = useCompletions();

  const byDay = useMemo(() => {
    const map = new Map<DayKey, CalendarItem[]>();
    for (const it of items ?? []) {
      if (hidden.has(it.category)) continue;
      map.set(it.day, [...(map.get(it.day) ?? []), it]);
    }
    return map;
  }, [items, hidden]);

  const isDone = (it: CalendarItem) => it.type === 'assignment' && Boolean(completions?.has(it.id));

  function go(next: DayKey, nextView: View = view) {
    setParams({ vista: nextView, data: next }, { replace: true });
    setSelected(next);
  }
  const step = (dir: 1 | -1) => go(view === 'mese' ? addMonths(startOfMonth(anchor), dir) : addDays(startOfWeek(anchor), 7 * dir));

  const title =
    view === 'mese'
      ? formatMonthYear(anchor)
      : `${formatShortDay(startOfWeek(anchor))} – ${formatShortDay(addDays(startOfWeek(anchor), 6))}`;

  const toggleCategory = (c: CalendarCategory) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  const selectedItems = byDay.get(selected) ?? [];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Calendario"
        description="Tutte le attività della classe, aggiornate in tempo reale."
        actions={
          canManage && (
            <Button icon={<Plus className="size-4" />} onClick={() => setCreating('menu')}>
              Nuovo
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="icon" onClick={() => step(-1)} aria-label={view === 'mese' ? 'Mese precedente' : 'Settimana precedente'}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="secondary" size="icon" onClick={() => step(1)} aria-label={view === 'mese' ? 'Mese successivo' : 'Settimana successiva'}>
            <ChevronRight className="size-4" />
          </Button>
          <Button variant="secondary" size="sm" className="h-9" onClick={() => go(today)}>
            Oggi
          </Button>
          <h2 className="ml-1 text-lg font-semibold text-zinc-900 capitalize dark:text-white" aria-live="polite">
            {title}
            {isFetching && !isPending && <span className="ml-2 inline-block size-1.5 animate-pulse rounded-full bg-brand-500 align-middle" />}
          </h2>
        </div>
        <Segmented
          label="Visualizzazione"
          value={view}
          onChange={(v) => go(anchor, v)}
          options={[
            { value: 'mese', label: 'Mese' },
            { value: 'settimana', label: 'Settimana' },
          ]}
        />
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtra per categoria">
        {CALENDAR_CATEGORIES.map((c) => {
          const meta = CATEGORY_META[c];
          const active = !hidden.has(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={active}
              onClick={() => toggleCategory(c)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition',
                active ? meta.badge : 'text-zinc-400 ring-zinc-200 line-through dark:ring-zinc-700',
              )}
            >
              <span className={cn('size-2 rounded-full', active ? meta.dot : 'bg-zinc-300 dark:bg-zinc-600')} aria-hidden />
              {meta.plural}
            </button>
          );
        })}
      </div>

      {isError ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} />
        </Card>
      ) : view === 'mese' ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <Card className="overflow-hidden">
            <div className="grid grid-cols-7 border-b border-zinc-100 bg-zinc-50/60 dark:border-zinc-800 dark:bg-zinc-900">
              {days.slice(0, 7).map((d) => (
                <div key={d} className="py-2 text-center text-xs font-medium text-zinc-500 capitalize">
                  {weekdayShort(d)}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {days.map((d) => {
                const list = byDay.get(d) ?? [];
                const outside = d.slice(0, 7) !== anchor.slice(0, 7);
                const isToday = d === today;
                const isSelected = d === selected;
                return (
                  <div
                    key={d}
                    role="button"
                    tabIndex={0}
                    aria-label={`${formatLongDay(d)}: ${list.length} elementi`}
                    aria-pressed={isSelected}
                    onClick={() => setSelected(d)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSelected(d))}
                    className={cn(
                      'min-h-16 cursor-pointer border-r border-b border-zinc-100 p-1 transition-colors sm:min-h-28 sm:p-1.5 dark:border-zinc-800',
                      outside && 'bg-zinc-50/70 dark:bg-zinc-950/40',
                      isSelected && 'bg-brand-50/60 dark:bg-brand-500/5',
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span
                        className={cn(
                          'flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums',
                          isToday ? 'bg-brand-600 text-white' : outside ? 'text-zinc-400' : 'text-zinc-700 dark:text-zinc-300',
                        )}
                      >
                        {Number(d.slice(8))}
                      </span>
                    </div>
                    {isPending ? (
                      <Skeleton className="hidden h-4 w-full sm:block" />
                    ) : (
                      <>
                        {/* Smartphone: pallini colorati */}
                        <div className="flex flex-wrap gap-0.5 sm:hidden">
                          {list.slice(0, 4).map((it) => (
                            <span key={it.key} className={cn('size-1.5 rounded-full', CATEGORY_META[it.category].dot)} />
                          ))}
                        </div>
                        {/* Tablet/desktop: etichette */}
                        <div className="hidden space-y-0.5 sm:block">
                          {list.slice(0, 3).map((it) => (
                            <ItemChip key={it.key} item={it} done={isDone(it)} />
                          ))}
                          {list.length > 3 && <p className="px-1 text-[11px] font-medium text-zinc-500">+{list.length - 3} altri</p>}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="h-fit p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-900 capitalize dark:text-white">{formatLongDay(selected)}</h3>
              {canManage && (
                <Button variant="ghost" size="sm" icon={<CalendarPlus className="size-4" />} onClick={() => setCreating('menu')}>
                  Aggiungi
                </Button>
              )}
            </div>
            {selectedItems.length === 0 ? (
              <p className="py-6 text-center text-sm text-zinc-500">Nessuna attività in questo giorno.</p>
            ) : (
              <ul className="-mx-2">
                {selectedItems.map((it) => (
                  <AgendaItem key={it.key} item={it} done={isDone(it)} />
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-7">
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const isToday = d === today;
            return (
              <Card key={d} className={cn('p-3 md:min-h-64', isToday && 'ring-2 ring-brand-500 dark:ring-brand-500')}>
                <div className="mb-2 flex items-baseline justify-between md:block">
                  <p className={cn('text-xs font-medium text-zinc-500 uppercase', isToday && 'text-brand-600 dark:text-brand-400')}>{weekdayShort(d)}</p>
                  <p className={cn('text-lg font-semibold text-zinc-900 tabular-nums dark:text-white', isToday && 'text-brand-600 dark:text-brand-400')}>
                    {Number(d.slice(8))}
                    {isToday && <span className="ml-2 text-xs font-medium md:hidden">Oggi</span>}
                  </p>
                </div>
                {isPending ? (
                  <Skeleton className="h-5 w-full" />
                ) : list.length === 0 ? (
                  <p className="text-xs text-zinc-400 md:hidden">Nessuna attività</p>
                ) : (
                  <>
                    <ul className="-mx-1.5 md:hidden">
                      {list.map((it) => (
                        <AgendaItem key={it.key} item={it} done={isDone(it)} />
                      ))}
                    </ul>
                    <ul className="hidden space-y-1 md:block">
                      {list.map((it) => (
                        <li key={it.key}>
                          <ItemChip item={it} done={isDone(it)} />
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={creating === 'menu'} onClose={() => setCreating(null)} title="Cosa vuoi aggiungere?" description={`Per ${formatLongDay(selected)}`} size="sm">
        <div className="grid grid-cols-2 gap-2">
          {(['homework', 'test', 'oral', 'event', 'deadline'] as const).map((k) => {
            const meta = CATEGORY_META[k];
            const Icon = meta.icon;
            return (
              <button
                key={k}
                onClick={() => setCreating(k)}
                className={cn('flex items-center gap-2 rounded-xl p-3 text-sm font-medium ring-1 ring-inset transition hover:brightness-95', meta.badge)}
              >
                <Icon className="size-4" aria-hidden /> {meta.label}
              </button>
            );
          })}
        </div>
      </Modal>
      <AssignmentFormModal
        open={creating === 'homework' || creating === 'test' || creating === 'oral'}
        onClose={() => setCreating(null)}
        defaultKind={creating === 'test' || creating === 'oral' ? creating : 'homework'}
        defaultDate={selected}
      />
      <EventFormModal
        open={creating === 'event' || creating === 'deadline'}
        onClose={() => setCreating(null)}
        defaultKind={creating === 'deadline' ? 'deadline' : 'event'}
        defaultDate={selected}
      />
    </div>
  );
}
