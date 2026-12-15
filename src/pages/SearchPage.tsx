import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FileText, Megaphone, Search } from 'lucide-react';
import { useSearch } from '@/api/search';
import { useSubjects } from '@/api/subjects';
import { CATEGORY_META } from '@/lib/categories';
import { formatDate, romeToDate, addDays } from '@/lib/dates';
import { cn } from '@/lib/cn';
import type { CalendarCategory, SearchResult } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/Field';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';

const TYPES: Array<{ value: string; label: string }> = [
  { value: 'homework', label: 'Compiti' },
  { value: 'test', label: 'Verifiche' },
  { value: 'oral', label: 'Interrogazioni' },
  { value: 'event', label: 'Eventi' },
  { value: 'deadline', label: 'Scadenze' },
  { value: 'announcement', label: 'Comunicazioni' },
  { value: 'file', label: 'File' },
];

function href(r: SearchResult): string {
  switch (r.item_type) {
    case 'assignment':
      return `/compiti/${r.id}`;
    case 'event':
      return `/eventi/${r.id}`;
    case 'announcement':
      return `/comunicazioni/${r.id}`;
    default:
      return '/materiali';
  }
}

function ResultIcon({ r }: { r: SearchResult }) {
  if (r.item_type === 'file') return <FileText className="size-4" aria-hidden />;
  if (r.item_type === 'announcement') return <Megaphone className="size-4" aria-hidden />;
  const Icon = CATEGORY_META[r.category as CalendarCategory]?.icon ?? Search;
  return <Icon className="size-4" aria-hidden />;
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  const [types, setTypes] = useState<string[]>([]);
  const [subject, setSubject] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data: subjects = [] } = useSubjects();

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebounced(q);
      setParams(q ? { q } : {}, { replace: true });
    }, 300);
    return () => window.clearTimeout(t);
  }, [q, setParams]);

  // Le comunicazioni e i file usano il tipo "announcement"/"file"; compiti ed eventi la loro categoria
  const search = useSearch({
    q: debounced,
    types: types.length ? types : null,
    subject: subject || null,
    from: from ? romeToDate(from).toISOString() : null,
    to: to ? romeToDate(addDays(to, 1)).toISOString() : null,
  });
  const active = debounced.trim().length >= 2 || subject || from || to;

  return (
    <div className="animate-fade-in">
      <PageHeader title="Cerca" description="Compiti, verifiche, interrogazioni, eventi, comunicazioni e file." />
      <Card className="mb-4 space-y-4 p-4">
        <label className="relative block">
          <span className="sr-only">Testo da cercare</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-zinc-400" aria-hidden />
          <Input autoFocus type="search" className="h-12 pl-10 text-base" placeholder="Cosa stai cercando?" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tipi di contenuto">
          {TYPES.map((t) => {
            const on = types.includes(t.value);
            return (
              <button
                key={t.value}
                type="button"
                aria-pressed={on}
                onClick={() => setTypes((s) => (on ? s.filter((x) => x !== t.value) : [...s, t.value]))}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition',
                  on ? 'bg-brand-600 text-white ring-brand-600' : 'text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800',
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Materia">
            {(p) => (
              <Select {...p} value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="">Tutte</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Dal">{(p) => <Input {...p} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
          <Field label="Al">{(p) => <Input {...p} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
        </div>
      </Card>

      <Card className="p-2">
        {!active ? (
          <EmptyState icon={<Search className="size-5" />} title="Inizia a digitare" description="Scrivi almeno due caratteri oppure imposta un filtro." />
        ) : search.isPending ? (
          <SkeletonList rows={4} className="p-3" />
        ) : search.isError ? (
          <ErrorState error={search.error} onRetry={() => search.refetch()} />
        ) : (search.data ?? []).length === 0 ? (
          <EmptyState title="Nessun risultato" description="Prova con parole diverse o rimuovi qualche filtro." />
        ) : (
          <ul>
            {search.data!.map((r) => {
              const meta = r.item_type === 'file' ? null : CATEGORY_META[(r.item_type === 'announcement' ? 'announcement' : r.category) as CalendarCategory];
              return (
                <li key={`${r.item_type}-${r.id}`}>
                  <Link to={href(r)} className="flex items-start gap-3 rounded-xl p-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
                    <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', meta?.badge ?? 'bg-zinc-100 text-zinc-500 ring-zinc-200 dark:bg-zinc-800 dark:ring-zinc-700')}>
                      <ResultIcon r={r} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{r.title}</p>
                      {r.snippet && <p className="line-clamp-1 text-xs text-zinc-500">{r.snippet}</p>}
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {meta?.label ?? 'File'}
                        {r.subject_id && subjects.find((s) => s.id === r.subject_id) && ` · ${subjects.find((s) => s.id === r.subject_id)!.name}`} · {formatDate(r.item_date)}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
