import { Navigate } from 'react-router';
import { Ban, Hourglass, MailWarning, RefreshCw, UserX } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/Button';
import { FullScreenLoader } from '@/components/RouteGuards';
import { formatDateTime } from '@/lib/dates';
import { AuthLayout } from './AuthLayout';

/** Schermata per gli account non (ancora) abilitati. */
export function PendingPage() {
  const { profile, profileLoading, refreshProfile, signOut, session } = useAuth();
  if (profileLoading) return <FullScreenLoader />;
  if (profile?.status === 'approved') return <Navigate to="/" replace />;

  const status = profile?.status ?? 'pending';
  const content = {
    pending: profile?.email_verified
      ? {
          icon: <Hourglass className="size-6" />,
          tone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10',
          title: 'Registrazione in attesa',
          text: 'Un rappresentante di classe deve approvare il tuo account. Riceverai una notifica appena sarà fatto: questa pagina si aggiorna da sola.',
        }
      : {
          icon: <MailWarning className="size-6" />,
          tone: 'bg-brand-50 text-brand-600 dark:bg-brand-500/10',
          title: 'Verifica la tua email',
          text: 'Apri il link che ti abbiamo inviato per confermare l\'indirizzo. Dopo la verifica, la richiesta arriverà ai rappresentanti.',
        },
    rejected: {
      icon: <UserX className="size-6" />,
      tone: 'bg-red-50 text-red-600 dark:bg-red-500/10',
      title: 'Registrazione non approvata',
      text: 'La tua richiesta di accesso è stata rifiutata. Se pensi che sia un errore, contatta un rappresentante di classe.',
    },
    suspended: {
      icon: <Ban className="size-6" />,
      tone: 'bg-red-50 text-red-600 dark:bg-red-500/10',
      title: 'Account sospeso',
      text: 'Il tuo account è stato sospeso da un amministratore. Contattalo per maggiori informazioni.',
    },
  }[status];

  return (
    <AuthLayout title={content.title}>
      <div className="space-y-5 text-center">
        <span className={`mx-auto flex size-12 items-center justify-center rounded-2xl ${content.tone}`} aria-hidden>
          {content.icon}
        </span>
        <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">{content.text}</p>
        {profile?.status_reason && (
          <p className="rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            Motivazione: {profile.status_reason}
          </p>
        )}
        <dl className="rounded-xl bg-zinc-50 px-4 py-3 text-left text-xs text-zinc-500 dark:bg-zinc-800/60 dark:text-zinc-400">
          <div className="flex justify-between gap-3">
            <dt>Account</dt>
            <dd className="truncate font-medium text-zinc-700 dark:text-zinc-200">{session?.user.email}</dd>
          </div>
          {profile && (
            <div className="mt-1 flex justify-between gap-3">
              <dt>Registrato il</dt>
              <dd className="font-medium text-zinc-700 dark:text-zinc-200">{formatDateTime(profile.created_at)}</dd>
            </div>
          )}
        </dl>
        <div className="flex flex-col gap-2">
          <Button variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => refreshProfile()}>
            Controlla di nuovo
          </Button>
          <Button variant="ghost" onClick={() => signOut()}>
            Esci
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
