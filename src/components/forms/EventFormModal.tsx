import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { saveEvent } from '@/api/events';
import { eventSchema, fieldErrors, type EventInput } from '@/lib/validation';
import { CATEGORY_META, PRIORITY_LABELS } from '@/lib/categories';
import { dayKey, timeKey, todayKey } from '@/lib/dates';
import { useToast } from '@/hooks/useToast';
import type { ClassEvent, EventKind } from '@/types/db';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field, Input, Select, Textarea } from '../ui/Field';
import { SubjectSelect } from './SubjectSelect';

function initial(e?: ClassEvent | null, kind: EventKind = 'event', date?: string): EventInput {
  if (e) {
    const endDay = e.ends_at ? dayKey(e.ends_at) : '';
    return {
      kind: e.kind,
      title: e.title,
      description: e.description,
      subject_id: e.subject_id,
      start_date: dayKey(e.starts_at),
      start_time: e.all_day ? '' : timeKey(e.starts_at),
      end_date: endDay && endDay !== dayKey(e.starts_at) ? endDay : '',
      end_time: e.ends_at && !e.all_day ? timeKey(e.ends_at) : '',
      location: e.location ?? '',
      priority: e.priority,
    };
  }
  return {
    kind,
    title: '',
    description: '',
    subject_id: null,
    start_date: date ?? todayKey(),
    start_time: '',
    end_date: '',
    end_time: '',
    location: '',
    priority: 'normal',
  };
}

export function EventFormModal({
  open,
  onClose,
  event,
  defaultKind,
  defaultDate,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  event?: ClassEvent | null;
  defaultKind?: EventKind;
  defaultDate?: string;
  onSaved?: (id: string) => void;
}) {
  const [values, setValues] = useState<EventInput>(() => initial(event, defaultKind, defaultDate));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    if (open) {
      setValues(initial(event, defaultKind, defaultDate));
      setErrors({});
    }
  }, [open, event, defaultKind, defaultDate]);

  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => setValues((s) => ({ ...s, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = eventSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setSaving(true);
    try {
      const id = await saveEvent(parsed.data, event?.id);
      toast.success(event ? 'Modifiche salvate' : `${CATEGORY_META[parsed.data.kind].label} pubblicato per tutta la classe`);
      qc.invalidateQueries({ predicate: (q) => ['events', 'event', 'calendar', 'search'].includes(String(q.queryKey[0])) });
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
      title={event ? 'Modifica evento' : 'Nuovo evento o scadenza'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Annulla</Button>
          <Button type="submit" form="event-form" loading={saving}>{event ? 'Salva modifiche' : 'Pubblica'}</Button>
        </>
      }
    >
      <form id="event-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Categoria">
          {(['event', 'deadline'] as const).map((k) => {
            const meta = CATEGORY_META[k];
            const Icon = meta.icon;
            const active = values.kind === k;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set('kind', k)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium ring-1 transition ${
                  active ? `${meta.badge} ring-2` : 'text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="size-4" aria-hidden />
                {meta.label}
              </button>
            );
          })}
        </div>
        <Field label="Titolo" error={errors.title} required>
          {(p) => <Input {...p} value={values.title} maxLength={200} onChange={(e) => set('title', e.target.value)} placeholder="Es. Uscita didattica al museo" />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Inizio" error={errors.start_date} required>
            {(p) => <Input {...p} type="date" value={values.start_date} onChange={(e) => set('start_date', e.target.value)} />}
          </Field>
          <Field label="Ora di inizio" hint="Vuota = tutto il giorno" error={errors.start_time}>
            {(p) => <Input {...p} type="time" value={values.start_time} onChange={(e) => set('start_time', e.target.value)} />}
          </Field>
          <Field label="Fine (giorno)" hint="Per eventi su più giorni" error={errors.end_date}>
            {(p) => <Input {...p} type="date" min={values.start_date} value={values.end_date} onChange={(e) => set('end_date', e.target.value)} />}
          </Field>
          <Field label="Ora di fine" error={errors.end_time}>
            {(p) => <Input {...p} type="time" value={values.end_time} onChange={(e) => set('end_time', e.target.value)} />}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Luogo" className="sm:col-span-1" error={errors.location}>
            {(p) => <Input {...p} value={values.location} maxLength={200} onChange={(e) => set('location', e.target.value)} />}
          </Field>
          <Field label="Materia">
            {(p) => <SubjectSelect {...p} value={values.subject_id} onChange={(v) => set('subject_id', v)} />}
          </Field>
          <Field label="Priorità">
            {(p) => (
              <Select {...p} value={values.priority} onChange={(e) => set('priority', e.target.value as EventInput['priority'])}>
                {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Descrizione" error={errors.description}>
          {(p) => <Textarea {...p} rows={4} value={values.description} maxLength={10000} onChange={(e) => set('description', e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
