import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, KeyRound, RefreshCw } from 'lucide-react';
import { feedUrls, revokeCalendarFeed, rotateCalendarFeed, useCalendarFeedToken } from '@/api/calendarFeed';
import { useToast } from '@/hooks/useToast';
import { Alert, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { ConfirmDialog } from '@/components/ui/Modal';

function CopyField({ label, value }: { label: string; value: string }) {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Collegamento copiato');
    } catch {
      toast.error('Impossibile copiare: seleziona il testo e copialo a mano.');
    }
  }
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">{label}</label>
      <div className="flex gap-2">
        <Input readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-mono text-xs" />
        <Button variant="secondary" icon={<Copy className="size-4" />} onClick={copy} aria-label={`Copia: ${label}`}>
          Copia
        </Button>
      </div>
    </div>
  );
}

export function CalendarSync({ userId }: { userId: string }) {
  const { data: token, error, isPending, refetch } = useCalendarFeedToken(userId);
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'rotate' | 'revoke' | null>(null);

  async function run(action: 'create' | 'rotate' | 'revoke') {
    setBusy(true);
    try {
      if (action === 'revoke') await revokeCalendarFeed();
      else await rotateCalendarFeed();
      await qc.invalidateQueries({ queryKey: ['calendar-feed', userId] });
      toast.success(action === 'revoke' ? 'Collegamento disattivato' : action === 'rotate' ? 'Nuovo collegamento generato' : 'Collegamento attivato');
      setConfirm(null);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isPending) return <Skeleton className="h-48" />;

  const urls = token ? feedUrls(token) : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Sincronizza con il tuo calendario"
          description="Compiti, verifiche, interrogazioni, eventi e comunicazioni con data compaiono in Google Calendar o nel Calendario di Apple."
        />
        <CardBody className="space-y-4">
          {!urls ? (
            <>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Attiva un collegamento personale in sola lettura: il tuo calendario si aggiornerà da solo quando i rappresentanti pubblicano o modificano qualcosa.
              </p>
              <Button icon={<KeyRound className="size-4" />} loading={busy} onClick={() => run('create')}>
                Attiva il collegamento
              </Button>
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <a href={urls.google} target="_blank" rel="noreferrer" className={buttonClasses('primary', 'md')}>
                  <ExternalLink className="size-4" aria-hidden />
                  Aggiungi a Google Calendar
                </a>
                <a href={urls.webcal} className={buttonClasses('secondary', 'md')}>
                  <ExternalLink className="size-4" aria-hidden />
                  Aggiungi al Calendario Apple
                </a>
              </div>
              <CopyField label="Collegamento iCal (per qualsiasi altra app di calendario)" value={urls.https} />
              <Alert tone="warning" title="Collegamento personale">
                Chi ha questo collegamento può leggere il calendario della classe: non condividerlo. Se finisce in mani sbagliate, rigeneralo o disattivalo.
              </Alert>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => setConfirm('rotate')} disabled={busy}>
                  Rigenera
                </Button>
                <Button variant="ghost" className="text-red-600" onClick={() => setConfirm('revoke')} disabled={busy}>
                  Disattiva
                </Button>
              </div>
              <p className="text-xs text-zinc-500">
                Google e Apple aggiornano i calendari esterni con i propri tempi: le novità possono comparire dopo alcune ore.
              </p>
            </>
          )}
        </CardBody>
      </Card>

      {urls && (
        <Card>
          <CardHeader title="Agenti IA e altre applicazioni" description="Lo stesso calendario in formato JSON, leggibile da programmi e assistenti esterni." />
          <CardBody className="space-y-3">
            <CopyField label="Collegamento JSON" value={urls.json} />
            <p className="text-xs text-zinc-500">
              Il collegamento iCal sopra è leggibile direttamente da qualsiasi assistente che supporti i file .ics. Vale la stessa avvertenza: è personale.
            </p>
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        danger
        loading={busy}
        title={confirm === 'rotate' ? 'Rigenerare il collegamento?' : 'Disattivare il collegamento?'}
        confirmLabel={confirm === 'rotate' ? 'Rigenera' : 'Disattiva'}
        message={
          confirm === 'rotate'
            ? 'Il collegamento attuale smetterà subito di funzionare: dovrai aggiungere di nuovo il calendario nelle tue app.'
            : 'Il collegamento smetterà di funzionare e i calendari già collegati non si aggiorneranno più.'
        }
        onConfirm={() => run(confirm === 'rotate' ? 'rotate' : 'revoke')}
      />
    </div>
  );
}
