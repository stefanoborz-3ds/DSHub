import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { sendTestNotification, updatePreferences, usePreferences } from '@/api/notifications';
import { useClassSettings } from '@/api/settings';
import { useToast } from '@/hooks/useToast';
import { REMINDER_OPTIONS } from '@/lib/categories';
import type { NotificationPreferences } from '@/types/db';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, Input, Switch } from '@/components/ui/Field';
import { Alert, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { PushSetup } from './PushSetup';

const CATEGORIES: Array<{ key: keyof NotificationPreferences; label: string; description: string }> = [
  { key: 'notify_homework', label: 'Compiti', description: 'Nuovi compiti assegnati' },
  { key: 'notify_tests', label: 'Verifiche', description: 'Verifiche scritte programmate' },
  { key: 'notify_orals', label: 'Interrogazioni', description: 'Interrogazioni programmate' },
  { key: 'notify_events', label: 'Eventi', description: 'Uscite, assemblee, incontri…' },
  { key: 'notify_deadlines', label: 'Scadenze', description: 'Consegne e scadenze amministrative' },
  { key: 'notify_announcements', label: 'Comunicazioni', description: 'Comunicazioni normali e importanti' },
  { key: 'notify_polls', label: 'Sondaggi', description: 'Nuovi sondaggi da votare' },
];

export function NotificationSettings({ userId }: { userId: string }) {
  const { data, isPending, error, refetch } = usePreferences(userId);
  const { data: settings } = useClassSettings();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();

  // Inizializza il form una sola volta: gli aggiornamenti successivi non cancellano le modifiche in corso
  useEffect(() => {
    if (data && !prefs) setPrefs(data);
  }, [data, prefs]);

  if (isPending || !prefs) return error ? <ErrorState error={error} onRetry={() => refetch()} /> : <Card className="p-5"><SkeletonList rows={4} /></Card>;

  const dirty = JSON.stringify(prefs) !== JSON.stringify(data);
  const set = <K extends keyof NotificationPreferences>(k: K, v: NotificationPreferences[K]) => setPrefs((p) => (p ? { ...p, [k]: v } : p));
  const emailAvailable = Boolean(settings?.email_notifications_enabled);

  async function save() {
    if (!prefs) return;
    setSaving(true);
    try {
      await updatePreferences(userId, prefs);
      await qc.invalidateQueries({ queryKey: ['preferences', userId] });
      toast.success('Preferenze salvate');
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  }

  /** Attivato il push su questo dispositivo: salva subito anche la preferenza dell'account. */
  async function enablePushPreference() {
    set('push_enabled', true);
    try {
      await updatePreferences(userId, { push_enabled: true });
      qc.setQueryData<NotificationPreferences>(['preferences', userId], (old) => (old ? { ...old, push_enabled: true } : old));
    } catch (e) {
      toast.error(e);
    }
  }

  async function test() {
    setTesting(true);
    try {
      await sendTestNotification();
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['unread-count'] });
      toast.info('Notifica di prova creata. Se hai attivato le push, dovrebbe arrivare su questo dispositivo entro pochi secondi.');
    } catch (e) {
      toast.error(e);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Canali" description="Come vuoi ricevere le notifiche" />
        <CardBody className="space-y-5">
          <Switch checked={prefs.in_app_enabled} onChange={(v) => set('in_app_enabled', v)} label="Notifiche nell'app" description="Il centro notifiche con la campanella" />
          <div className="space-y-3">
            <Switch
              checked={prefs.push_enabled}
              onChange={(v) => set('push_enabled', v)}
              label="Notifiche push"
              description="Sul telefono o sul computer, anche ad app chiusa"
            />
            {prefs.push_enabled && <PushSetup onEnabled={enablePushPreference} />}
          </div>
          <Switch
            checked={prefs.email_enabled && emailAvailable}
            disabled={!emailAvailable}
            onChange={(v) => set('email_enabled', v)}
            label="Notifiche email"
            description={emailAvailable ? 'All\'indirizzo del tuo account' : 'Non attive: l\'amministratore non ha configurato l\'invio di email'}
          />
          <Alert tone="info">
            Le <strong>comunicazioni urgenti</strong> dei rappresentanti arrivano sempre e subito, anche se hai disattivato le
            comunicazioni o sei fuori dalla tua fascia oraria (tramite i canali che hai attivato).
          </Alert>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Cosa vuoi ricevere" />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {CATEGORIES.map((c) => (
              <Switch key={c.key} checked={Boolean(prefs[c.key])} onChange={(v) => set(c.key, v as never)} label={c.label} description={c.description} />
            ))}
          </div>
          <hr className="border-zinc-100 dark:border-zinc-800" />
          <Switch checked={prefs.notify_immediately} onChange={(v) => set('notify_immediately', v)} label="Avvisi immediati" description="Appena un rappresentante pubblica un nuovo compito, verifica o evento" />
          <Switch checked={prefs.notify_changes} onChange={(v) => set('notify_changes', v)} label="Modifiche e cancellazioni" description="Quando una data cambia o un elemento viene annullato" />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Promemoria" description="Prima della scadenza di compiti, verifiche, interrogazioni ed eventi (non per i compiti che hai già completato)" />
        <CardBody>
          <div className="grid gap-3 sm:grid-cols-2">
            {REMINDER_OPTIONS.map((o) => (
              <Checkbox
                key={o.value}
                label={o.label}
                checked={prefs.reminder_offsets.includes(o.value)}
                onChange={(on) =>
                  set('reminder_offsets', on ? [...prefs.reminder_offsets, o.value].sort((a, b) => a - b) : prefs.reminder_offsets.filter((x) => x !== o.value))
                }
              />
            ))}
          </div>
          {prefs.reminder_offsets.length === 0 && <p className="mt-3 text-xs text-zinc-500">Nessun promemoria attivo.</p>}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Fascia oraria" description="Le notifiche push ed email non urgenti arrivano solo in questo intervallo (ora italiana). Le altre vengono posticipate." />
        <CardBody>
          <div className="grid max-w-md grid-cols-2 gap-4">
            <Field label="Dalle">{(p) => <Input {...p} type="time" value={prefs.window_start} onChange={(e) => set('window_start', e.target.value)} />}</Field>
            <Field label="Alle">{(p) => <Input {...p} type="time" value={prefs.window_end} onChange={(e) => set('window_end', e.target.value)} />}</Field>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Imposta lo stesso orario di inizio e fine per ricevere notifiche a qualsiasi ora.</p>
        </CardBody>
      </Card>

      <div className="sticky bottom-20 z-10 flex flex-col-reverse gap-2 rounded-2xl bg-white/90 p-3 shadow-lg ring-1 ring-zinc-200 backdrop-blur sm:flex-row sm:items-center sm:justify-between lg:bottom-4 dark:bg-zinc-900/90 dark:ring-zinc-800">
        <Button variant="ghost" icon={<Send className="size-4" />} loading={testing} onClick={test}>
          Invia notifica di prova
        </Button>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-xs text-amber-600">Modifiche non salvate</span>}
          <Button onClick={save} loading={saving} disabled={!dirty}>Salva preferenze</Button>
        </div>
      </div>
    </div>
  );
}
