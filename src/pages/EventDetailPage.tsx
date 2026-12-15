import { useState } from 'react';
import { useParams } from 'react-router';
import { deleteEvent, useEvent } from '@/api/events';
import { useProfile } from '@/hooks/useAuth';
import { can } from '@/lib/permissions';
import { PRIORITY_LABELS } from '@/lib/categories';
import { dayKey, formatDateTime, formatDue, formatTime, relativeDay } from '@/lib/dates';
import { Card, CardBody } from '@/components/ui/Card';
import { CategoryBadge, SubjectBadge } from '@/components/Badges';
import { AuthorInfo } from '@/components/AuthorInfo';
import { Attachments } from '@/components/Attachments';
import { EventFormModal } from '@/components/forms/EventFormModal';
import { DetailLayout, MetaItem, RichText } from './DetailLayout';

export default function EventDetailPage() {
  const { id } = useParams();
  const profile = useProfile();
  const { data: e, isPending, error, refetch } = useEvent(id);
  const [editing, setEditing] = useState(false);
  const canManage = can(profile, 'content.manage');

  let when = '';
  if (e) {
    when = formatDue(e.starts_at, e.all_day);
    if (e.ends_at) {
      const sameDay = dayKey(e.ends_at) === dayKey(e.starts_at);
      when += sameDay ? (e.all_day ? '' : ` – ${formatTime(e.ends_at)}`) : ` → ${formatDue(e.ends_at, e.all_day)}`;
    }
  }

  return (
    <DetailLayout
      loading={isPending}
      error={error}
      notFound={!e}
      onRetry={() => refetch()}
      backTo="/calendario"
      backLabel="Calendario"
      canManage={canManage}
      onEdit={() => setEditing(true)}
      onDelete={e ? () => deleteEvent(e.id) : undefined}
    >
      {e && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div>
              <CategoryBadge category={e.kind} />
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">{e.title}</h1>
              <div className="mt-2"><SubjectBadge subject={e.subject} /></div>
            </div>
            <Card>
              <CardBody className="pt-5">
                {e.description ? <RichText text={e.description} /> : <p className="text-sm text-zinc-500">Nessuna descrizione.</p>}
              </CardBody>
            </Card>
            <Attachments parent={{ event_id: e.id }} canManage={canManage} subjectId={e.subject_id} />
          </div>
          <div className="space-y-4">
            <Card className="p-5">
              <dl className="grid grid-cols-2 gap-4">
                <MetaItem label="Quando">
                  {when}
                  <span className="block text-xs font-normal text-zinc-500">{relativeDay(e.starts_at)}</span>
                </MetaItem>
                <MetaItem label="Luogo">{e.location ?? '—'}</MetaItem>
                <MetaItem label="Materia">{e.subject?.name ?? '—'}</MetaItem>
                <MetaItem label="Priorità">{PRIORITY_LABELS[e.priority]}</MetaItem>
                <MetaItem label="Pubblicato">{formatDateTime(e.created_at)}</MetaItem>
              </dl>
            </Card>
            <Card className="p-5">
              <AuthorInfo author={e.author} editor={e.editor} createdAt={e.created_at} updatedAt={e.updated_at} />
            </Card>
          </div>
          <EventFormModal open={editing} onClose={() => setEditing(false)} event={e} />
        </div>
      )}
    </DetailLayout>
  );
}
