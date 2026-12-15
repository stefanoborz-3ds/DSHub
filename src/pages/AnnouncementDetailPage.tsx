import { useState } from 'react';
import { useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CircleCheck, Eye, EyeOff } from 'lucide-react';
import { confirmRead, deleteAnnouncement, useAnnouncement, useMyReads, useReadStats } from '@/api/announcements';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { can } from '@/lib/permissions';
import { ANNOUNCEMENT_PRIORITY } from '@/lib/categories';
import { formatDateTime, formatDayKey } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SkeletonList } from '@/components/ui/Feedback';
import { AuthorInfo } from '@/components/AuthorInfo';
import { Attachments } from '@/components/Attachments';
import { AnnouncementFormModal } from '@/components/forms/AnnouncementFormModal';
import { DetailLayout, RichText } from './DetailLayout';

function ReadStats({ id }: { id: string }) {
  const { data, isPending } = useReadStats(id, true);
  const [showList, setShowList] = useState(false);
  if (isPending || !data) return <Card className="p-5"><SkeletonList rows={2} /></Card>;
  const { stats, readers } = data;
  const pct = stats.total ? Math.round((stats.read_count / stats.total) * 100) : 0;
  return (
    <Card>
      <CardHeader title="Conferme di lettura" description="Visibile solo a rappresentanti e amministratori" />
      <CardBody>
        <div className="grid grid-cols-2 gap-3 text-center">
          <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10">
            <p className="text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">{stats.read_count}</p>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80">hanno letto</p>
          </div>
          <div className="rounded-xl bg-zinc-100 p-3 dark:bg-zinc-800">
            <p className="text-2xl font-semibold text-zinc-700 tabular-nums dark:text-zinc-200">{stats.unread_count}</p>
            <p className="text-xs text-zinc-500">non ancora</p>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          {pct}% di {stats.total} membri. La lettura è confermata esplicitamente dallo studente: non coincide con la ricezione della notifica.
        </p>
        <Button variant="ghost" size="sm" className="mt-2 -ml-2" icon={showList ? <EyeOff className="size-4" /> : <Eye className="size-4" />} onClick={() => setShowList((v) => !v)}>
          {showList ? 'Nascondi elenco' : 'Mostra elenco'}
        </Button>
        {showList && (
          <ul className="mt-2 max-h-72 divide-y divide-zinc-100 overflow-y-auto text-sm dark:divide-zinc-800">
            {readers.map((r) => (
              <li key={r.user_id} className="flex items-center justify-between py-2">
                <span className={cn(!r.read_at && 'text-zinc-500')}>{r.full_name}</span>
                {r.read_at ? (
                  <span className="text-xs text-emerald-600">{formatDateTime(r.read_at)}</span>
                ) : (
                  <span className="text-xs text-zinc-400">non letto</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export default function AnnouncementDetailPage() {
  const { id } = useParams();
  const profile = useProfile();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: a, isPending, error, refetch } = useAnnouncement(id);
  const { data: reads } = useMyReads();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const canManage = can(profile, 'content.manage');
  const readAt = a ? reads?.get(a.id) : undefined;

  async function onConfirm() {
    if (!a) return;
    setConfirming(true);
    try {
      await confirmRead(a.id, profile.id);
      await qc.invalidateQueries({ queryKey: ['announcement-reads'] });
      toast.success('Lettura confermata');
    } catch (e) {
      toast.error(e);
    } finally {
      setConfirming(false);
    }
  }

  return (
    <DetailLayout
      loading={isPending}
      error={error}
      notFound={!a}
      onRetry={() => refetch()}
      backTo="/comunicazioni"
      backLabel="Comunicazioni"
      canManage={canManage}
      onEdit={() => setEditing(true)}
      onDelete={a ? () => deleteAnnouncement(a.id) : undefined}
      deleteLabel="La comunicazione e le relative conferme di lettura saranno eliminate. Gli allegati resteranno nei materiali."
    >
      {a && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {a.priority === 'urgent' && (
              <div className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white">
                <AlertTriangle className="size-4" aria-hidden /> Comunicazione urgente
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={ANNOUNCEMENT_PRIORITY[a.priority].badge}>{ANNOUNCEMENT_PRIORITY[a.priority].label}</Badge>
                {a.event_date && <span className="text-xs text-zinc-500">Data associata: {formatDayKey(a.event_date)}</span>}
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">{a.title}</h1>
              <p className="mt-1 text-sm text-zinc-500">
                {a.author?.full_name ?? 'Rappresentanti'} · {formatDateTime(a.created_at)}
              </p>
            </div>
            <Card>
              <CardBody className="pt-5">
                <RichText text={a.body} />
              </CardBody>
            </Card>
            <Attachments parent={{ announcement_id: a.id }} canManage={canManage} />
          </div>
          <div className="space-y-4">
            <Card className="p-5">
              {readAt ? (
                <div className="flex items-start gap-3">
                  <CircleCheck className="mt-0.5 size-5 text-emerald-500" aria-hidden />
                  <div>
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">Lettura confermata</p>
                    <p className="text-xs text-zinc-500">il {formatDateTime(readAt)}</p>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">Hai letto questa comunicazione? Confermalo ai rappresentanti.</p>
                  <Button className="w-full" icon={<CircleCheck className="size-4" />} loading={confirming} onClick={onConfirm}>
                    Confermo di aver letto
                  </Button>
                </>
              )}
            </Card>
            {canManage && <ReadStats id={a.id} />}
            <Card className="p-5">
              <AuthorInfo author={a.author} editor={a.editor} createdAt={a.created_at} updatedAt={a.updated_at} />
            </Card>
          </div>
          <AnnouncementFormModal open={editing} onClose={() => setEditing(false)} announcement={a} />
        </div>
      )}
    </DetailLayout>
  );
}
