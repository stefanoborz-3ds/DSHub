import { useState } from 'react';
import { Link } from 'react-router';
import { BarChart3, Lock, Plus, Users } from 'lucide-react';
import { pollIsOpen, useMyVotes, usePolls } from '@/api/polls';
import { useProfile } from '@/hooks/useAuth';
import { can } from '@/lib/permissions';
import { formatDateTime, timeAgo } from '@/lib/dates';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { PollFormModal } from '@/components/forms/PollFormModal';

export default function PollsPage() {
  const profile = useProfile();
  const { data, isPending, error, refetch } = usePolls();
  const { data: myVotes } = useMyVotes();
  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [creating, setCreating] = useState(false);

  const open = (data ?? []).filter((p) => pollIsOpen(p));
  const closed = (data ?? []).filter((p) => !pollIsOpen(p));
  const list = tab === 'open' ? open : closed;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Sondaggi"
        description="Vota e consulta i risultati in tempo reale."
        actions={can(profile, 'content.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Nuovo sondaggio</Button>}
      />
      <Segmented
        className="mb-4"
        label="Stato"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'open', label: 'Aperti', count: open.length },
          { value: 'closed', label: 'Chiusi' },
        ]}
      />
      {isPending ? (
        <Card className="p-5"><SkeletonList rows={3} /></Card>
      ) : error ? (
        <Card><ErrorState error={error} onRetry={() => refetch()} /></Card>
      ) : list.length === 0 ? (
        <Card><EmptyState icon={<BarChart3 className="size-5" />} title={tab === 'open' ? 'Nessun sondaggio aperto' : 'Nessun sondaggio chiuso'} /></Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((p) => {
            const voted = myVotes?.has(p.id);
            const isOpen = pollIsOpen(p);
            return (
              <li key={p.id}>
                <Link to={`/sondaggi/${p.id}`} className="block h-full rounded-2xl bg-white p-5 shadow-sm ring-1 ring-zinc-200/80 transition hover:shadow-md dark:bg-zinc-900 dark:ring-zinc-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {isOpen ? (
                      voted ? (
                        <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300">Hai votato</Badge>
                      ) : (
                        <Badge className="bg-brand-50 text-brand-700 ring-brand-600/20 dark:bg-brand-500/10 dark:text-brand-300">Da votare</Badge>
                      )
                    ) : (
                      <Badge icon={<Lock className="size-3" />}>Chiuso</Badge>
                    )}
                    {p.anonymous && <Badge>Anonimo</Badge>}
                    {p.allow_multiple && <Badge>Scelta multipla</Badge>}
                  </div>
                  <h2 className="mt-2 font-semibold text-zinc-900 dark:text-white">{p.title}</h2>
                  {p.description && <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{p.description}</p>}
                  <p className="mt-3 flex items-center gap-3 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1"><Users className="size-3.5" aria-hidden />{p.voters_count} partecipanti</span>
                    <span>{p.closes_at ? `${isOpen ? 'Chiude' : 'Chiuso'} ${formatDateTime(p.closes_at)}` : `Creato ${timeAgo(p.created_at)}`}</span>
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <PollFormModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
