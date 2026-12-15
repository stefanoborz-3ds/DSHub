import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bell, CheckCheck, Settings } from 'lucide-react';
import { deliveryLabel, markAllRead, markRead, useNotifications } from '@/api/notifications';
import { useToast } from '@/hooks/useToast';
import { timeAgo, formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/cn';
import type { AppNotification } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';

export default function NotificationsPage() {
  const { data, isPending, error, refetch } = useNotifications(100);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const unread = (data ?? []).filter((n) => !n.read_at).length;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['unread-count'] });
  };

  async function open(n: AppNotification) {
    if (!n.read_at) {
      markRead(n.id).then(refresh).catch(() => {});
    }
    if (n.url) navigate(n.url);
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Notifiche"
        description="Lo storico delle notifiche ricevute in app."
        actions={
          <>
            <ButtonLink to="/profilo?sezione=notifiche" variant="secondary" icon={<Settings className="size-4" />}>Preferenze</ButtonLink>
            <Button
              variant="secondary"
              icon={<CheckCheck className="size-4" />}
              disabled={unread === 0}
              onClick={() => markAllRead().then(refresh).catch((e) => toast.error(e))}
            >
              Segna tutte come lette
            </Button>
          </>
        }
      />
      <Card className="p-2">
        {isPending ? (
          <SkeletonList rows={5} className="p-3" />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : (data ?? []).length === 0 ? (
          <EmptyState icon={<Bell className="size-5" />} title="Nessuna notifica" description="Qui troverai avvisi su nuovi compiti, verifiche, comunicazioni e promemoria." />
        ) : (
          <ul>
            {data!.map((n) => {
              const delivery = [deliveryLabel(n.push_status, 'push'), deliveryLabel(n.email_status, 'email')].filter(Boolean);
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => open(n)}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl p-3 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60',
                      !n.read_at && 'bg-brand-50/50 dark:bg-brand-500/5',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg',
                        n.priority === 'urgent' ? 'bg-red-600 text-white' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800',
                      )}
                    >
                      {n.priority === 'urgent' ? <AlertTriangle className="size-4" aria-hidden /> : <Bell className="size-4" aria-hidden />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-sm text-zinc-900 dark:text-zinc-100', !n.read_at ? 'font-semibold' : 'font-medium')}>{n.title}</p>
                      {n.body && <p className="mt-0.5 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{n.body}</p>}
                      <p className="mt-1 text-xs text-zinc-400" title={formatDateTime(n.created_at)}>
                        {timeAgo(n.created_at)}
                        {delivery.length > 0 && ` · ${delivery.join(' · ')}`}
                      </p>
                    </div>
                    {!n.read_at && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-500" aria-label="Non letta" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-xs text-zinc-500">
        «Inviata al servizio» indica che il servizio push o email ha accettato il messaggio: la consegna effettiva sul dispositivo non può essere verificata.
      </p>
    </div>
  );
}
