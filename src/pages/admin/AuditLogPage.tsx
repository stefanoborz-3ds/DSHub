import { ScrollText } from 'lucide-react';
import { useAuditLogs } from '@/api/admin';
import { formatDateTime } from '@/lib/dates';
import type { AuditLog } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';

const ENTITY_LABELS: Record<string, string> = {
  assignments: 'Compito/verifica',
  events: 'Evento',
  announcements: 'Comunicazione',
  polls: 'Sondaggio',
  files: 'Materiale',
  subjects: 'Materia',
  class_settings: 'Impostazioni',
  profile: 'Utente',
  profiles: 'Utente',
  feedback: 'Suggerimento/segnalazione',
};

const ACTION_LABELS: Record<string, string> = {
  insert: 'ha creato',
  update: 'ha modificato',
  delete: 'ha eliminato',
  approve_user: 'ha approvato',
  reject_user: 'ha rifiutato',
  suspend_user: 'ha sospeso',
  reactivate_user: 'ha riattivato',
  set_role: 'ha cambiato il ruolo di',
  delete_user: 'ha eliminato l’account di',
  bootstrap_admin: 'ha configurato',
};

const FIELD_LABELS: Record<string, string> = {
  title: 'titolo', description: 'descrizione', body: 'testo', due_at: 'scadenza', starts_at: 'inizio', ends_at: 'fine',
  subject_id: 'materia', kind: 'tipo', priority: 'priorità', cancelled: 'annullamento', name: 'nome', color: 'colore',
  sort_order: 'ordine', archived: 'archiviazione', closes_at: 'chiusura', anonymous: 'anonimato', all_day: 'giornata intera',
  location: 'luogo', category: 'categoria', registrations_open: 'registrazioni', max_upload_mb: 'limite upload',
  app_name: 'nome app', class_name: 'nome classe', school_name: 'scuola', school_year: 'anno scolastico',
  email_notifications_enabled: 'email', pinned: 'in evidenza', assigned_on: 'data assegnazione', closed: 'chiusura',
  status: 'stato', response: 'risposta',
};

function describe(log: AuditLog) {
  const changed = Array.isArray(log.details?.changed) ? (log.details.changed as string[]) : [];
  const fields = changed.map((f) => FIELD_LABELS[f] ?? f.replace(/_/g, ' '));
  return fields.length ? `Campi: ${fields.join(', ')}` : null;
}

function actionTone(action: string) {
  if (action === 'delete' || action === 'delete_user' || action === 'reject_user' || action === 'suspend_user') return 'bg-red-500';
  if (action === 'insert' || action === 'approve_user' || action === 'reactivate_user') return 'bg-emerald-500';
  return 'bg-brand-500';
}

export default function AuditLogPage() {
  const { data, error, isPending, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useAuditLogs();
  const logs = data?.pages.flat() ?? [];

  return (
    <div className="animate-fade-in">
      <PageHeader title="Registro attività" description="Tutte le operazioni di rappresentanti e amministratori. Il registro non può essere modificato." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <Card className="p-5"><SkeletonList rows={8} /></Card>
      ) : logs.length === 0 ? (
        <EmptyState icon={<ScrollText className="size-5" />} title="Nessuna attività registrata" />
      ) : (
        <>
          <Card>
            <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {logs.map((log) => {
                const detail = describe(log);
                return (
                  <li key={log.id} className="flex gap-3 px-4 py-3">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${actionTone(log.action)}`} aria-hidden />
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="text-zinc-800 dark:text-zinc-200">
                        <strong className="font-semibold">{log.actor?.full_name ?? (log.actor_id ? 'Utente eliminato' : 'Sistema')}</strong>{' '}
                        {ACTION_LABELS[log.action] ?? log.action}{' '}
                        <span className="text-zinc-500">{(ENTITY_LABELS[log.entity_type] ?? log.entity_type).toLowerCase()}</span>
                        {log.summary && <> · <span className="font-medium">{log.summary}</span></>}
                      </p>
                      {detail && <p className="mt-0.5 text-xs text-zinc-500">{detail}</p>}
                    </div>
                    <time dateTime={log.created_at} className="shrink-0 text-xs text-zinc-400 tabular-nums">{formatDateTime(log.created_at)}</time>
                  </li>
                );
              })}
            </ol>
          </Card>
          {hasNextPage && (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>Carica altre attività</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
