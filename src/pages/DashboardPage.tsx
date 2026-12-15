import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  ListChecks,
  Megaphone,
  Plus,
} from 'lucide-react';
import { useAssignments, useCompletions, useToggleCompletion } from '@/api/assignments';
import { useEvents } from '@/api/events';
import { useAnnouncements, useMyReads } from '@/api/announcements';
import { pollIsOpen, useMyVotes, usePolls } from '@/api/polls';
import { useUnreadCount } from '@/api/notifications';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { can } from '@/lib/permissions';
import { ANNOUNCEMENT_PRIORITY } from '@/lib/categories';
import { addDays, formatDateTime, formatLongDay, formatTime, greeting, romeToDate, timeAgo, todayKey } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { AssignmentRow, EventRow } from '@/components/AgendaRow';
import { AssignmentFormModal } from '@/components/forms/AssignmentFormModal';
import { AnnouncementFormModal } from '@/components/forms/AnnouncementFormModal';

function SeeAll({ to, label = 'Vedi tutto' }: { to: string; label?: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
      {label} <ArrowRight className="size-3" aria-hidden />
    </Link>
  );
}

export function DashboardPage() {
  const profile = useProfile();
  const toast = useToast();
  const today = todayKey();
  const firstName = profile.full_name.split(' ')[0];
  const [newAssignment, setNewAssignment] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState(false);

  const range = useMemo(
    () => ({ from: romeToDate(addDays(today, -14)).toISOString(), to: romeToDate(addDays(today, 31)).toISOString() }),
    [today],
  );
  const eventsRange = useMemo(() => ({ from: new Date().toISOString(), to: romeToDate(addDays(today, 31)).toISOString() }), [today]);

  const assignments = useAssignments(range);
  const completions = useCompletions();
  const toggle = useToggleCompletion(profile.id);
  const events = useEvents(eventsRange);
  const announcements = useAnnouncements(20);
  const reads = useMyReads();
  const polls = usePolls();
  const myVotes = useMyVotes();
  const { data: unread = 0 } = useUnreadCount();

  const done = completions.data ?? new Set<string>();
  const now = Date.now();
  const all = assignments.data ?? [];
  const upcomingHomework = all.filter((a) => a.kind === 'homework' && new Date(a.due_at).getTime() >= romeToDate(today).getTime()).slice(0, 6);
  const upcomingTests = all.filter((a) => a.kind !== 'homework' && new Date(a.due_at).getTime() >= now).slice(0, 6);
  const pending = all.filter((a) => a.kind === 'homework' && !done.has(a.id));
  const overdue = pending.filter((a) => new Date(a.due_at).getTime() < romeToDate(today).getTime());
  const homeworkWindow = all.filter((a) => a.kind === 'homework');
  const completedCount = homeworkWindow.filter((a) => done.has(a.id)).length;
  const urgent = (announcements.data ?? []).filter(
    (a) => a.priority === 'urgent' && (!reads.data?.has(a.id) || now - new Date(a.created_at).getTime() < 3 * 86400e3),
  );
  const recent = (announcements.data ?? []).slice(0, 4);
  const openPolls = (polls.data ?? []).filter((p) => pollIsOpen(p)).slice(0, 4);
  const updatedAt = assignments.dataUpdatedAt ? formatTime(assignments.dataUpdatedAt) : null;

  const onToggle = (id: string, isDone: boolean) =>
    toggle.mutate({ id, done: !isDone }, { onError: (e) => toast.error(e) });

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-zinc-500 capitalize dark:text-zinc-400">{formatLongDay(today)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl dark:text-white">
            {greeting()}, {firstName}
          </h1>
          {updatedAt && <p className="mt-1 text-xs text-zinc-400">Dati aggiornati alle {updatedAt}</p>}
        </div>
        {can(profile, 'content.manage') && (
          <div className="flex gap-2">
            <Button variant="secondary" icon={<Megaphone className="size-4" />} onClick={() => setNewAnnouncement(true)}>
              Comunicazione
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setNewAssignment(true)}>
              Nuovo compito
            </Button>
          </div>
        )}
      </div>

      {urgent.length > 0 && (
        <section aria-label="Comunicazioni urgenti" className="space-y-2">
          {urgent.slice(0, 3).map((a) => (
            <Link
              key={a.id}
              to={`/comunicazioni/${a.id}`}
              className="flex items-start gap-3 rounded-2xl bg-red-600 p-4 text-white shadow-sm shadow-red-600/20 transition hover:bg-red-700"
            >
              <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-wide uppercase opacity-90">
                  Urgente · {a.author?.full_name ?? 'Rappresentanti'} · {formatDateTime(a.created_at)}
                </p>
                <p className="mt-0.5 font-semibold">{a.title}</p>
                <p className="mt-1 line-clamp-2 text-sm opacity-90">{a.body}</p>
              </div>
              {!reads.data?.has(a.id) && <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">Da leggere</span>}
            </Link>
          ))}
        </section>
      )}

      {/* Riepilogo */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Compiti da fare', value: pending.length, icon: ListChecks, to: '/compiti', tone: 'text-sky-600 bg-sky-50 dark:bg-sky-500/10' },
          { label: 'In ritardo', value: overdue.length, icon: AlertTriangle, to: '/compiti', tone: overdue.length ? 'text-red-600 bg-red-50 dark:bg-red-500/10' : 'text-zinc-400 bg-zinc-100 dark:bg-zinc-800' },
          { label: 'Verifiche in arrivo', value: upcomingTests.length, icon: ClipboardCheck, to: '/calendario', tone: 'text-rose-600 bg-rose-50 dark:bg-rose-500/10' },
          { label: 'Notifiche non lette', value: unread, icon: Bell, to: '/notifiche', tone: 'text-brand-600 bg-brand-50 dark:bg-brand-500/10' },
        ].map((s) => (
          <Link key={s.label} to={s.to}>
            <Card className="flex items-center gap-3 p-4 transition hover:ring-zinc-300 dark:hover:ring-zinc-700">
              <span className={cn('flex size-10 items-center justify-center rounded-xl', s.tone)}>
                <s.icon className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-2xl font-semibold text-zinc-900 tabular-nums dark:text-white">
                  {assignments.isPending && s.label !== 'Notifiche non lette' ? '–' : s.value}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{s.label}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Prossimi compiti" icon={<BookOpen className="size-4" />} action={<SeeAll to="/compiti" />}
              description={homeworkWindow.length ? `${completedCount} completati su ${homeworkWindow.length} nelle ultime e prossime settimane` : undefined} />
            <CardBody className="pb-3">
              {assignments.isPending ? (
                <SkeletonList rows={3} />
              ) : assignments.isError ? (
                <ErrorState error={assignments.error} onRetry={() => assignments.refetch()} />
              ) : upcomingHomework.length === 0 && overdue.length === 0 ? (
                <EmptyState icon={<BookOpen className="size-5" />} title="Nessun compito in arrivo" description="Goditi il tempo libero!" className="py-6" />
              ) : (
                <ul className="-mx-2">
                  {[...overdue.slice(0, 3), ...upcomingHomework.filter((a) => !overdue.includes(a))].slice(0, 7).map((a) => (
                    <AssignmentRow key={a.id} assignment={a} done={done.has(a.id)} onToggle={() => onToggle(a.id, done.has(a.id))} />
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader title="Verifiche e interrogazioni" icon={<ClipboardCheck className="size-4" />} action={<SeeAll to="/calendario" label="Calendario" />} />
              <CardBody className="pb-3">
                {assignments.isPending ? (
                  <SkeletonList rows={2} />
                ) : upcomingTests.length === 0 ? (
                  <EmptyState title="Nessuna verifica in programma" className="py-6" />
                ) : (
                  <ul className="-mx-2">
                    {upcomingTests.map((a) => (
                      <AssignmentRow key={a.id} assignment={a} done={done.has(a.id)} />
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Eventi imminenti" icon={<CalendarDays className="size-4" />} action={<SeeAll to="/calendario" label="Calendario" />} />
              <CardBody className="pb-3">
                {events.isPending ? (
                  <SkeletonList rows={2} />
                ) : events.isError ? (
                  <ErrorState error={events.error} onRetry={() => events.refetch()} />
                ) : (events.data ?? []).length === 0 ? (
                  <EmptyState title="Nessun evento in programma" className="py-6" />
                ) : (
                  <ul className="-mx-2">
                    {(events.data ?? []).slice(0, 5).map((e) => (
                      <EventRow key={e.id} event={e} />
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Comunicazioni recenti" icon={<Megaphone className="size-4" />} action={<SeeAll to="/comunicazioni" />} />
            <CardBody className="pb-3">
              {announcements.isPending ? (
                <SkeletonList rows={3} />
              ) : recent.length === 0 ? (
                <EmptyState title="Nessuna comunicazione" className="py-6" />
              ) : (
                <ul className="-mx-2">
                  {recent.map((a) => (
                    <li key={a.id}>
                      <Link to={`/comunicazioni/${a.id}`} className="block rounded-xl px-2 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                        <div className="flex items-center gap-2">
                          {!reads.data?.has(a.id) && <span className="size-2 shrink-0 rounded-full bg-brand-500" aria-label="Da leggere" />}
                          <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{a.title}</p>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-zinc-500">
                          {a.priority !== 'normal' && <Badge className={ANNOUNCEMENT_PRIORITY[a.priority].badge}>{ANNOUNCEMENT_PRIORITY[a.priority].label}</Badge>}
                          <span>{timeAgo(a.created_at)}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Sondaggi aperti" icon={<BarChart3 className="size-4" />} action={<SeeAll to="/sondaggi" />} />
            <CardBody className="pb-3">
              {polls.isPending ? (
                <SkeletonList rows={2} />
              ) : openPolls.length === 0 ? (
                <EmptyState title="Nessun sondaggio aperto" className="py-6" />
              ) : (
                <ul className="-mx-2">
                  {openPolls.map((p) => {
                    const voted = myVotes.data?.has(p.id);
                    return (
                      <li key={p.id}>
                        <Link to={`/sondaggi/${p.id}`} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{p.title}</p>
                            <p className="text-xs text-zinc-500">
                              {p.voters_count} {p.voters_count === 1 ? 'voto' : 'voti'}
                              {p.closes_at && ` · chiude ${formatDateTime(p.closes_at)}`}
                            </p>
                          </div>
                          {voted ? (
                            <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300">Votato</Badge>
                          ) : (
                            <Badge className="bg-brand-50 text-brand-700 ring-brand-600/20 dark:bg-brand-500/10 dark:text-brand-300">Vota</Badge>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <AssignmentFormModal open={newAssignment} onClose={() => setNewAssignment(false)} />
      <AnnouncementFormModal open={newAnnouncement} onClose={() => setNewAnnouncement(false)} />
    </div>
  );
}
