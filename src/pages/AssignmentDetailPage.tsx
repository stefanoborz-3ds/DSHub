import { useState } from 'react';
import { useParams } from 'react-router';
import { Check, Undo2 } from 'lucide-react';
import { deleteAssignment, useAssignment, useCompletions, useToggleCompletion } from '@/api/assignments';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { can } from '@/lib/permissions';
import { PRIORITY_LABELS } from '@/lib/categories';
import { formatDayKey, formatDue, relativeDay } from '@/lib/dates';
import { Card, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { CategoryBadge, SubjectBadge } from '@/components/Badges';
import { AuthorInfo } from '@/components/AuthorInfo';
import { Attachments } from '@/components/Attachments';
import { AssignmentFormModal } from '@/components/forms/AssignmentFormModal';
import { DetailLayout, MetaItem, RichText } from './DetailLayout';

export default function AssignmentDetailPage() {
  const { id } = useParams();
  const profile = useProfile();
  const toast = useToast();
  const { data: a, isPending, error, refetch } = useAssignment(id);
  const { data: completions } = useCompletions();
  const toggle = useToggleCompletion(profile.id);
  const [editing, setEditing] = useState(false);
  const canManage = can(profile, 'content.manage');
  const done = Boolean(a && completions?.has(a.id));

  return (
    <DetailLayout
      loading={isPending}
      error={error}
      notFound={!a}
      onRetry={() => refetch()}
      backTo="/compiti"
      backLabel="Compiti"
      canManage={canManage}
      onEdit={() => setEditing(true)}
      onDelete={a ? () => deleteAssignment(a.id) : undefined}
    >
      {a && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CategoryBadge category={a.kind} />
                {a.priority === 'high' && <span className="text-xs font-semibold text-red-600">Priorità alta</span>}
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">{a.title}</h1>
              <div className="mt-2"><SubjectBadge subject={a.subject} /></div>
            </div>
            <Card>
              <CardBody className="pt-5">
                {a.description ? <RichText text={a.description} /> : <p className="text-sm text-zinc-500">Nessuna descrizione.</p>}
              </CardBody>
            </Card>
            <Attachments parent={{ assignment_id: a.id }} canManage={canManage} subjectId={a.subject_id} />
          </div>
          <div className="space-y-4">
            <Card className="p-5">
              <dl className="grid grid-cols-2 gap-4">
                <MetaItem label="Scadenza">
                  {formatDue(a.due_at, a.all_day)}
                  <span className="block text-xs font-normal text-zinc-500">{relativeDay(a.due_at)}</span>
                </MetaItem>
                <MetaItem label="Assegnato il">{formatDayKey(a.assigned_on)}</MetaItem>
                <MetaItem label="Materia">{a.subject?.name ?? '—'}</MetaItem>
                <MetaItem label="Priorità">{PRIORITY_LABELS[a.priority]}</MetaItem>
              </dl>
              <div className="mt-5">
                <Button
                  className="w-full"
                  variant={done ? 'secondary' : 'primary'}
                  icon={done ? <Undo2 className="size-4" /> : <Check className="size-4" />}
                  loading={toggle.isPending}
                  onClick={() =>
                    toggle.mutate(
                      { id: a.id, done: !done },
                      { onSuccess: () => toast.success(done ? 'Segnato come da fare' : 'Segnato come completato'), onError: (e) => toast.error(e) },
                    )
                  }
                >
                  {done ? 'Segna come da fare' : 'Segna come completato'}
                </Button>
                <p className="mt-2 text-center text-xs text-zinc-500">Lo stato è personale: lo vedi solo tu.</p>
              </div>
            </Card>
            <Card className="p-5">
              <AuthorInfo author={a.author} editor={a.editor} createdAt={a.created_at} updatedAt={a.updated_at} />
            </Card>
          </div>
          <AssignmentFormModal open={editing} onClose={() => setEditing(false)} assignment={a} />
        </div>
      )}
    </DetailLayout>
  );
}
