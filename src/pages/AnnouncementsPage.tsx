import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CalendarDays, Megaphone, Plus } from 'lucide-react';
import { useAnnouncements, useMyReads } from '@/api/announcements';
import { useProfile } from '@/hooks/useAuth';
import { can } from '@/lib/permissions';
import { ANNOUNCEMENT_PRIORITY } from '@/lib/categories';
import { formatDateTime, formatDayKey } from '@/lib/dates';
import { cn } from '@/lib/cn';
import type { AnnouncementPriority } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { AnnouncementFormModal } from '@/components/forms/AnnouncementFormModal';

type Filter = 'all' | 'unread' | AnnouncementPriority;

export default function AnnouncementsPage() {
  const profile = useProfile();
  const { data, isPending, error, refetch } = useAnnouncements(200);
  const { data: reads } = useMyReads();
  const [filter, setFilter] = useState<Filter>('all');
  const [creating, setCreating] = useState(false);

  const unreadCount = (data ?? []).filter((a) => !reads?.has(a.id)).length;
  const list = (data ?? []).filter((a) =>
    filter === 'all' ? true : filter === 'unread' ? !reads?.has(a.id) : a.priority === filter,
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Comunicazioni"
        description="Avvisi dei rappresentanti di classe. Conferma la lettura delle comunicazioni importanti."
        actions={can(profile, 'content.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Nuova comunicazione</Button>}
      />
      <div className="mb-4 overflow-x-auto">
        <Segmented
          label="Filtro"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'Tutte' },
            { value: 'unread', label: 'Da leggere', count: unreadCount },
            { value: 'urgent', label: 'Urgenti' },
            { value: 'important', label: 'Importanti' },
          ]}
        />
      </div>
      {isPending ? (
        <Card className="p-5"><SkeletonList rows={4} /></Card>
      ) : error ? (
        <Card><ErrorState error={error} onRetry={() => refetch()} /></Card>
      ) : list.length === 0 ? (
        <Card><EmptyState icon={<Megaphone className="size-5" />} title="Nessuna comunicazione" description={filter === 'unread' ? 'Hai letto tutto.' : undefined} /></Card>
      ) : (
        <ul className="space-y-3">
          {list.map((a) => {
            const read = reads?.has(a.id);
            const urgent = a.priority === 'urgent';
            return (
              <li key={a.id}>
                <Link
                  to={`/comunicazioni/${a.id}`}
                  className={cn(
                    'block rounded-2xl bg-white p-4 shadow-sm ring-1 transition hover:shadow-md sm:p-5 dark:bg-zinc-900',
                    urgent ? 'ring-2 ring-red-500/70' : a.priority === 'important' ? 'ring-amber-300 dark:ring-amber-500/40' : 'ring-zinc-200/80 dark:ring-zinc-800',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl',
                        urgent ? 'bg-red-600 text-white' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800',
                      )}
                    >
                      {urgent ? <AlertTriangle className="size-4" aria-hidden /> : <Megaphone className="size-4" aria-hidden />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {a.priority !== 'normal' && <Badge className={ANNOUNCEMENT_PRIORITY[a.priority].badge}>{ANNOUNCEMENT_PRIORITY[a.priority].label}</Badge>}
                        {!read && <Badge className="bg-brand-50 text-brand-700 ring-brand-600/20 dark:bg-brand-500/10 dark:text-brand-300">Da leggere</Badge>}
                        {a.event_date && (
                          <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                            <CalendarDays className="size-3" aria-hidden /> {formatDayKey(a.event_date)}
                          </span>
                        )}
                      </div>
                      <h2 className={cn('mt-1.5 font-semibold text-zinc-900 dark:text-white', !read && 'font-bold')}>{a.title}</h2>
                      <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{a.body}</p>
                      <p className="mt-2 text-xs text-zinc-500">
                        {a.author?.full_name ?? 'Rappresentanti'} · {formatDateTime(a.created_at)}
                      </p>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <AnnouncementFormModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
