import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { updateSettings, useClassSettings } from '@/api/settings';
import { useToast } from '@/hooks/useToast';
import { fieldErrors, settingsSchema } from '@/lib/validation';
import { formatDateTime } from '@/lib/dates';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch } from '@/components/ui/Field';
import { Alert, ErrorState, SkeletonList } from '@/components/ui/Feedback';

interface FormState {
  app_name: string;
  class_name: string;
  school_name: string;
  school_year: string;
  registrations_open: boolean;
  email_notifications_enabled: boolean;
  max_upload_mb: string;
}

export default function SettingsPage() {
  const { data, isPending, error, refetch } = useClassSettings();
  const [form, setForm] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    if (data)
      setForm({
        app_name: data.app_name,
        class_name: data.class_name,
        school_name: data.school_name ?? '',
        school_year: data.school_year ?? '',
        registrations_open: data.registrations_open,
        email_notifications_enabled: data.email_notifications_enabled,
        max_upload_mb: String(data.max_upload_mb),
      });
  }, [data]);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isPending || !form) return <Card className="p-5"><SkeletonList rows={6} /></Card>;

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const parsed = settingsSchema.safeParse({ ...form, max_upload_mb: Number(form.max_upload_mb) });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setSaving(true);
    try {
      const v = parsed.data;
      await updateSettings({ ...v, school_name: v.school_name || null, school_year: v.school_year || null });
      await qc.invalidateQueries({ queryKey: ['settings'] });
      toast.success('Impostazioni salvate');
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title="Impostazioni" description={data ? `Ultima modifica: ${formatDateTime(data.updated_at)}` : undefined} />
      <form onSubmit={submit} className="max-w-3xl space-y-6">
        <Card>
          <CardHeader title="Classe" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome dell'app" required error={errors.app_name}>
              {(p) => <Input {...p} maxLength={60} value={form.app_name} onChange={(e) => set('app_name', e.target.value)} />}
            </Field>
            <Field label="Nome della classe" required error={errors.class_name} hint="Es. 4ª B">
              {(p) => <Input {...p} maxLength={60} value={form.class_name} onChange={(e) => set('class_name', e.target.value)} />}
            </Field>
            <Field label="Scuola" error={errors.school_name}>
              {(p) => <Input {...p} maxLength={120} value={form.school_name} onChange={(e) => set('school_name', e.target.value)} />}
            </Field>
            <Field label="Anno scolastico" error={errors.school_year} hint="Es. 2026/2027">
              {(p) => <Input {...p} maxLength={20} value={form.school_year} onChange={(e) => set('school_year', e.target.value)} />}
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Accesso e servizi" />
          <CardBody className="space-y-5">
            <Switch
              checked={form.registrations_open}
              onChange={(v) => set('registrations_open', v)}
              label="Registrazioni aperte"
              description="Se disattivate, nessuno può creare un nuovo account (il controllo avviene nel database)."
            />
            <Switch
              checked={form.email_notifications_enabled}
              onChange={(v) => set('email_notifications_enabled', v)}
              label="Notifiche via email"
              description="Attiva solo dopo aver configurato il provider email nella funzione dispatch-notifications (vedi docs/SETUP.md)."
            />
            <Field label="Dimensione massima dei file (MB)" error={errors.max_upload_mb} hint="Tra 1 e 50 MB. Il piano gratuito di Supabase limita i singoli file a 50 MB.">
              {(p) => <Input {...p} type="number" min={1} max={50} value={form.max_upload_mb} onChange={(e) => set('max_upload_mb', e.target.value)} className="w-32" />}
            </Field>
          </CardBody>
        </Card>

        <Alert tone="info">Tutte le modifiche vengono salvate nel registro attività.</Alert>

        <div className="flex justify-end">
          <Button type="submit" loading={saving}>Salva impostazioni</Button>
        </div>
      </form>
    </div>
  );
}
