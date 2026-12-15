import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { saveAnnouncement } from '@/api/announcements';
import { announcementSchema, fieldErrors, type AnnouncementInput } from '@/lib/validation';
import { ANNOUNCEMENT_PRIORITY } from '@/lib/categories';
import { useToast } from '@/hooks/useToast';
import type { Announcement, AnnouncementPriority } from '@/types/db';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field, Input, Textarea } from '../ui/Field';
import { Alert } from '../ui/Feedback';
import { cn } from '@/lib/cn';

const DESCRIPTIONS: Record<AnnouncementPriority, string> = {
  normal: 'Informazione generale',
  important: 'Evidenziata nell\'elenco',
  urgent: 'Notifica prioritaria a tutti, anche a chi ha disattivato le comunicazioni',
};

function initial(a?: Announcement | null): AnnouncementInput {
  return a
    ? { title: a.title, body: a.body, priority: a.priority, event_date: a.event_date ?? '' }
    : { title: '', body: '', priority: 'normal', event_date: '' };
}

export function AnnouncementFormModal({
  open,
  onClose,
  announcement,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  announcement?: Announcement | null;
  onSaved?: (id: string) => void;
}) {
  const [values, setValues] = useState<AnnouncementInput>(() => initial(announcement));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    if (open) {
      setValues(initial(announcement));
      setErrors({});
    }
  }, [open, announcement]);

  const set = <K extends keyof AnnouncementInput>(k: K, v: AnnouncementInput[K]) => setValues((s) => ({ ...s, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = announcementSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setSaving(true);
    try {
      const id = await saveAnnouncement(parsed.data, announcement?.id);
      toast.success(announcement ? 'Comunicazione aggiornata' : 'Comunicazione pubblicata');
      qc.invalidateQueries({ predicate: (q) => ['announcements', 'announcement', 'calendar', 'search'].includes(String(q.queryKey[0])) });
      onClose();
      onSaved?.(id);
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={announcement ? 'Modifica comunicazione' : 'Nuova comunicazione'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Annulla</Button>
          <Button type="submit" form="announcement-form" loading={saving} variant={values.priority === 'urgent' ? 'danger' : 'primary'}>
            {announcement ? 'Salva modifiche' : values.priority === 'urgent' ? 'Pubblica e invia avviso urgente' : 'Pubblica'}
          </Button>
        </>
      }
    >
      <form id="announcement-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Tipologia</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(['normal', 'important', 'urgent'] as const).map((p) => (
              <label
                key={p}
                className={cn(
                  'cursor-pointer rounded-xl p-3 ring-1 transition',
                  values.priority === p
                    ? p === 'urgent'
                      ? 'bg-red-50 ring-2 ring-red-500 dark:bg-red-500/10'
                      : 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-500/10'
                    : 'ring-zinc-200 hover:bg-zinc-50 dark:ring-zinc-700 dark:hover:bg-zinc-800',
                )}
              >
                <input type="radio" name="priority" value={p} checked={values.priority === p} onChange={() => set('priority', p)} className="sr-only" />
                <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100">{ANNOUNCEMENT_PRIORITY[p].label}</span>
                <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">{DESCRIPTIONS[p]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {values.priority === 'urgent' && !announcement && (
          <Alert tone="danger" icon={<AlertTriangle className="size-4" />}>
            Tutti gli studenti riceveranno subito una notifica prioritaria, anche fuori dalla loro fascia oraria. Usala solo per
            avvisi davvero urgenti.
          </Alert>
        )}
        <Field label="Titolo" error={errors.title} required>
          {(p) => <Input {...p} value={values.title} maxLength={200} onChange={(e) => set('title', e.target.value)} />}
        </Field>
        <Field label="Testo" error={errors.body} required>
          {(p) => <Textarea {...p} rows={8} value={values.body} maxLength={20000} onChange={(e) => set('body', e.target.value)} />}
        </Field>
        <Field label="Data associata" hint="Facoltativa: la comunicazione comparirà anche nel calendario" error={errors.event_date}>
          {(p) => <Input {...p} type="date" value={values.event_date} onChange={(e) => set('event_date', e.target.value)} className="sm:max-w-48" />}
        </Field>
      </form>
    </Modal>
  );
}
