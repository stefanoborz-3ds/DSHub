import { useMemo, useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { useAssignments, useCompletions, useToggleCompletion } from '@/api/assignments';
import { useSubjects } from '@/api/subjects';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { can } from '@/lib/permissions';
import { CATEGORY_META } from '@/lib/categories';
import { addDays, dayKey, romeToDate, startOfWeek, todayKey } from '@/lib/dates';
import type { Assignment, AssignmentKind } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { AssignmentRow } from '@/components/AgendaRow';
import { AssignmentFormModal } from '@/components/forms/AssignmentFormModal';

type Tab = 'todo' | 'done' | 'past';

function groupTodo(list: Assignment[]): Array<{ label: string; items: Assignment[] }> {
  const today = todayKey();
  const endOfWeek = addDays(startOfWeek(today), 6);
  const groups: Record<string, Assignment[]> = { 'In ritardo': [], Oggi: [], Domani: [], 'Questa settimana': [], 'Più avanti': [] };
  for (const a of list) {
    const d = dayKey(a.due_at);
    if (d < today) groups['In ritardo'].push(a);
    else if (d === today) groups.Oggi.push(a);
    else if (d === addDays(today, 1)) groups.Domani.push(a);
    else if (d <= endOfWeek) groups['Questa settimana'].push(a);
    else groups['Più avanti'].push(a);
  }
  return Object.entries(groups)
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}

export default function AssignmentsPage() {
  const profile = useProfile();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('todo');
  const [kind, setKind] = useState<AssignmentKind | ''>('');
  const [subject, setSubject] = useState('');
  const [creating, setCreating] = useState(false);
  const today = todayKey();
  const todayStart = useMemo(() => romeToDate(today).toISOString(), [today]);

  const current = useAssignments({ from: romeToDate(addDays(today, -60)).toISOString() });
  const past = useAssignments({ to: todayStart, ascending: false, limit: 300 });
  const completions = useCompletions();
  const toggle = useToggleCompletion(profile.id);
  const { data: subjects = [] } = useSubjects();
  const done = completions.data ?? new Set<string>();

  const filter = (a: Assignment) => (!kind || a.kind === kind) && (!subject || a.subject_id === subject);
  const currentList = (current.data ?? []).filter(filter);
  const pastList = (past.data ?? []).filter(filter);

  const todo = currentList.filter((a) => !done.has(a.id) && (a.due_at >= todayStart || a.kind === 'homework'));
  const completed = [...new Map([...currentList, ...pastList].filter((a) => done.has(a.id)).map((a) => [a.id, a])).values()].sort(
    (x, y) => y.due_at.localeCompare(x.due_at),
  );

  // Riepilogo personale (finestra: ultimi 60 giorni e futuro)
  const homework = (current.data ?? []).filter((a) => a.kind === 'homework');
  const hwDone = homework.filter((a) => done.has(a.id)).length;
  const hwOverdue = homework.filter((a) => !done.has(a.id) && a.due_at < todayStart).length;
  const pct = homework.length ? Math.round((hwDone / homework.length) * 100) : 0;

  const loading = current.isPending || completions.isPending || (tab !== 'todo' && past.isPending);
  const error = current.error ?? past.error ?? completions.error;

  const onToggle = (a: Assignment) =>
    toggle.mutate(
      { id: a.id, done: !done.has(a.id) },
      {
        onSuccess: () => !done.has(a.id) && toast.success('Segnato come completato'),
        onError: (e) => toast.error(e),
      },
    );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Compiti"
        description="Compiti, verifiche e interrogazioni. Lo stato di completamento è visibile solo a te."
        actions={can(profile, 'content.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Nuovo</Button>}
      />

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">Il tuo andamento sui compiti</p>
            <p className="mt-1 text-3xl font-semibold text-zinc-900 tabular-nums dark:text-white">
              {hwDone}
              <span className="text-lg text-zinc-400">/{homework.length}</span>
            </p>
          </div>
          <dl className="flex gap-6 text-sm">
            <div>
              <dt className="text-zinc-500">Da fare</dt>
              <dd className="font-semibold tabular-nums">{homework.length - hwDone}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">In ritardo</dt>
              <dd className={`font-semibold tabular-nums ${hwOverdue ? 'text-red-600' : ''}`}>{hwOverdue}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">Completati</dt>
              <dd className="font-semibold text-emerald-600 tabular-nums">{pct}%</dd>
            </div>
          </dl>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Compiti completati">
          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
      </Card>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          label="Stato"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'todo', label: 'Da fare', count: todo.length },
            { value: 'done', label: 'Completati' },
            { value: 'past', label: 'Archivio' },
          ]}
        />
        <div className="flex gap-2">
          <Select aria-label="Filtra per categoria" value={kind} onChange={(e) => setKind(e.target.value as AssignmentKind | '')} className="w-auto">
            <option value="">Tutte le categorie</option>
            {(['homework', 'test', 'oral'] as const).map((k) => (
              <option key={k} value={k}>{CATEGORY_META[k].plural}</option>
            ))}
          </Select>
          <Select aria-label="Filtra per materia" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-auto">
            <option value="">Tutte le materie</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </div>
      </div>

      <Card className="p-3">
        {error ? (
          <ErrorState error={error} onRetry={() => { current.refetch(); past.refetch(); completions.refetch(); }} />
        ) : loading ? (
          <SkeletonList rows={5} className="p-2" />
        ) : tab === 'todo' ? (
          todo.length === 0 ? (
            <EmptyState icon={<BookOpen className="size-5" />} title="Tutto fatto!" description="Non hai compiti in sospeso con questi filtri." />
          ) : (
            <div className="space-y-4">
              {groupTodo(todo).map((g) => (
                <section key={g.label}>
                  <h3 className={`px-2 pt-1 pb-1 text-xs font-semibold tracking-wide uppercase ${g.label === 'In ritardo' ? 'text-red-600' : 'text-zinc-400'}`}>
                    {g.label} · {g.items.length}
                  </h3>
                  <ul>
                    {g.items.map((a) => (
                      <AssignmentRow key={a.id} assignment={a} done={false} onToggle={() => onToggle(a)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )
        ) : tab === 'done' ? (
          completed.length === 0 ? (
            <EmptyState title="Nessun compito completato" description="Spunta un compito per segnarlo come fatto: puoi sempre annullare." />
          ) : (
            <ul>
              {completed.map((a) => (
                <AssignmentRow key={a.id} assignment={a} done onToggle={() => onToggle(a)} />
              ))}
            </ul>
          )
        ) : pastList.length === 0 ? (
          <EmptyState title="Archivio vuoto" />
        ) : (
          <ul>
            {pastList.map((a) => (
              <AssignmentRow key={a.id} assignment={a} done={done.has(a.id)} onToggle={() => onToggle(a)} />
            ))}
          </ul>
        )}
      </Card>

      <AssignmentFormModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
