import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus, Trash2 } from 'lucide-react';
import { createFeedback, deleteFeedback, respondToFeedback, useFeedback } from '@/api/feedback';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { formatDateTime, timeAgo } from '@/lib/dates';
import { FEEDBACK_COPY, FEEDBACK_STATUSES, FEEDBACK_STATUS_STYLES } from '@/lib/feedback';
import { can } from '@/lib/permissions';
import { feedbackResponseSchema, feedbackSchema } from '@/lib/validation';
import type { Feedback, FeedbackKind, FeedbackStatus } from '@/types/db';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';

function CreateModal({ kind, open, onClose }: { kind: FeedbackKind; open: boolean; onClose: () => void }) {
  const copy = FEEDBACK_COPY[kind];
  const qc = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = feedbackSchema.safeParse({ title, body });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await createFeedback(kind, parsed.data);
      toast.success(`${copy.singular[0].toUpperCase()}${copy.singular.slice(1)} inviato`);
      setTitle('');
      setBody('');
      await qc.invalidateQueries({ queryKey: ['feedback'] });
      onClose();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title={copy.create}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Annulla</Button>
          <Button type="submit" form={`feedback-form-${kind}`} loading={busy}>Invia</Button>
        </>
      }
    >
      <form id={`feedback-form-${kind}`} onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Titolo" required error={errors.title}>
          {(p) => <Input {...p} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Descrizione" required error={errors.body} hint="Massimo 2000 caratteri.">
          {(p) => <Textarea {...p} rows={6} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

function RespondModal({ item, onClose }: { item: Feedback | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState<FeedbackStatus>('in_review');
  const [response, setResponse] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  if (item && item.id !== loadedId) {
    setLoadedId(item.id);
    setStatus(item.status);
    setResponse(item.response ?? '');
    setError(null);
  }
  if (!item && loadedId) setLoadedId(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    const parsed = feedbackResponseSchema.safeParse({ status, response });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      await respondToFeedback(item.id, parsed.data);
      toast.success('Esito salvato');
      await qc.invalidateQueries({ queryKey: ['feedback'] });
      onClose();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  const copy = item ? FEEDBACK_COPY[item.kind] : FEEDBACK_COPY.suggestion;

  return (
    <Modal
      open={item !== null}
      onClose={onClose}
      busy={busy}
      title="Esito e stato"
      description={item?.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Annulla</Button>
          <Button type="submit" form="feedback-respond-form" loading={busy}>Salva</Button>
        </>
      }
    >
      <form id="feedback-respond-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Stato">
          {(p) => (
            <Select {...p} value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus)}>
              {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{copy.statusLabels[s]}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Risposta all'autore" error={error ?? undefined} hint="Facoltativa. L'autore la vedrà insieme allo stato.">
          {(p) => <Textarea {...p} rows={5} value={response} maxLength={1000} onChange={(e) => setResponse(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

export function FeedbackBoard({ kind }: { kind: FeedbackKind }) {
  const profile = useProfile();
  const copy = FEEDBACK_COPY[kind];
  const isStaff = can(profile, 'content.manage');
  const [scope, setScope] = useState<'mine' | 'all'>(isStaff && kind === 'report' ? 'all' : 'mine');
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | 'all'>('all');
  const [creating, setCreating] = useState(false);
  const [responding, setResponding] = useState<Feedback | null>(null);
  const [toDelete, setToDelete] = useState<Feedback | null>(null);
  const [deleting, setDeleting] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const { data, error, isPending, refetch } = useFeedback(kind, scope, profile.id);

  const list = (data ?? []).filter((f) => statusFilter === 'all' || f.status === statusFilter);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteFeedback(toDelete.id);
      toast.success('Eliminato');
      await qc.invalidateQueries({ queryKey: ['feedback'] });
      setToDelete(null);
    } catch (e) {
      toast.error(e);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{copy.intro}</p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {isStaff ? (
          <Segmented
            label="Elenco"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'mine', label: copy.mineTitle },
              { value: 'all', label: copy.allTitle },
            ]}
          />
        ) : (
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{copy.mineTitle}</h2>
        )}
        <Button icon={<MessageSquarePlus className="size-4" />} onClick={() => setCreating(true)}>
          {copy.create}
        </Button>
      </div>

      {scope === 'all' && (
        <div className="max-w-xs">
          <Select aria-label="Filtra per stato" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as FeedbackStatus | 'all')}>
            <option value="all">Tutti gli stati</option>
            {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{copy.statusLabels[s]}</option>)}
          </Select>
        </div>
      )}

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState title={scope === 'all' ? copy.emptyAll : copy.emptyMine} />
        </Card>
      ) : (
        <ul className="space-y-3">
          {list.map((f) => {
            const own = f.author_id === profile.id;
            const canDelete = isStaff || (own && f.status === 'new');
            return (
              <li key={f.id}>
                <Card className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold break-words text-zinc-900 dark:text-white">{f.title}</h3>
                      <p className="text-xs text-zinc-500">
                        {scope === 'all' && <>{f.author?.full_name ?? 'Utente eliminato'} · </>}
                        {timeAgo(f.created_at)}
                      </p>
                    </div>
                    <Badge className={FEEDBACK_STATUS_STYLES[f.status]}>{copy.statusLabels[f.status]}</Badge>
                  </div>
                  <p className="text-sm break-words whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{f.body}</p>
                  {f.response && (
                    <div className="rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/60">
                      <p className="text-xs font-medium text-zinc-500">
                        Risposta{f.responder?.full_name ? ` di ${f.responder.full_name}` : ''}
                        {f.responded_at ? ` · ${formatDateTime(f.responded_at)}` : ''}
                      </p>
                      <p className="mt-1 break-words whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">{f.response}</p>
                    </div>
                  )}
                  {(isStaff || canDelete) && (
                    <div className="flex flex-wrap gap-2">
                      {isStaff && (
                        <Button size="sm" variant="secondary" onClick={() => setResponding(f)}>
                          Stato e risposta
                        </Button>
                      )}
                      {canDelete && (
                        <Button size="sm" variant="ghost" className="text-red-600" icon={<Trash2 className="size-4" />} onClick={() => setToDelete(f)}>
                          Elimina
                        </Button>
                      )}
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <CreateModal kind={kind} open={creating} onClose={() => setCreating(false)} />
      <RespondModal item={responding} onClose={() => setResponding(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        danger
        loading={deleting}
        title={`Eliminare il ${copy.singular}?`}
        confirmLabel="Elimina"
        message={toDelete ? <>«{toDelete.title}» verrà eliminato definitivamente.</> : null}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
