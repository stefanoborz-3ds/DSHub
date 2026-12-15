import { useEffect, useState } from 'react';
import { BellRing, Share, Smartphone, SquarePlus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { currentSubscription, disablePush, enablePush, isIos, isStandalone, permissionState, pushConfigured, pushSupported } from '@/lib/push';
import { useToast } from '@/hooks/useToast';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';

/** Stato e attivazione delle notifiche push su QUESTO dispositivo, con istruzioni. */
export function PushSetup({ onEnabled }: { onEnabled: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const permission = permissionState();

  useEffect(() => {
    currentSubscription().then((s) => setSubscribed(Boolean(s))).catch(() => setSubscribed(false));
  }, []);

  if (!pushConfigured()) {
    return (
      <Alert tone="warning" title="Notifiche push non disponibili">
        L'amministratore non ha ancora configurato le notifiche push per questa app. Puoi usare le notifiche in-app e, se
        attive, quelle email.
      </Alert>
    );
  }

  if (isIos() && !isStandalone()) {
    return (
      <Alert tone="info" icon={<Smartphone className="size-4" />} title="Su iPhone e iPad serve installare l'app">
        <ol className="mt-1 list-decimal space-y-1 pl-4">
          <li>
            Apri questa pagina con <strong>Safari</strong> e tocca <Share className="inline size-3.5" aria-label="Condividi" /> <strong>Condividi</strong>.
          </li>
          <li>
            Scegli <SquarePlus className="inline size-3.5" aria-hidden /> <strong>Aggiungi alla schermata Home</strong>.
          </li>
          <li>Apri l'app dalla schermata Home e torna qui per attivare le notifiche (richiede iOS 16.4 o successivo).</li>
        </ol>
      </Alert>
    );
  }

  if (!pushSupported()) {
    return (
      <Alert tone="warning" title="Browser non compatibile">
        Questo browser non supporta le notifiche push. Prova con una versione aggiornata di Chrome, Edge, Firefox o Safari.
      </Alert>
    );
  }

  if (permission === 'denied') {
    return (
      <Alert tone="danger" title="Notifiche bloccate">
        Hai bloccato le notifiche per questo sito. Per riattivarle apri le impostazioni del sito nel browser (icona a sinistra
        dell'indirizzo → Notifiche → Consenti), poi ricarica la pagina.
      </Alert>
    );
  }

  async function enable() {
    setBusy(true);
    try {
      await enablePush();
      setSubscribed(true);
      onEnabled();
      qc.invalidateQueries({ queryKey: ['preferences'] });
      toast.success('Notifiche push attivate su questo dispositivo');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      await disablePush();
      setSubscribed(false);
      toast.success('Questo dispositivo non riceverà più notifiche push');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-zinc-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:bg-zinc-800/50">
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 size-5 text-brand-600 dark:text-brand-400" aria-hidden />
        <div>
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Questo dispositivo</p>
          <p className="text-xs text-zinc-500">
            {subscribed === null ? 'Verifica in corso…' : subscribed ? 'Registrato per le notifiche push.' : 'Non registrato: non riceverà notifiche push.'}
          </p>
        </div>
      </div>
      {subscribed ? (
        <Button variant="secondary" size="sm" loading={busy} onClick={disable}>Disattiva su questo dispositivo</Button>
      ) : (
        <Button size="sm" loading={busy} onClick={enable} disabled={subscribed === null}>Attiva su questo dispositivo</Button>
      )}
    </div>
  );
}
