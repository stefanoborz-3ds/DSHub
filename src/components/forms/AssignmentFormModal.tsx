import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { saveAssignment } from '@/api/assignments';
import { assignmentSchema, fieldErrors, type AssignmentInput } from '@/lib/validation';
import { CATEGORY_META, PRIORITY_LABELS } from '@/lib/categories';
import { dayKey, timeKey, todayKey, addDays } from '@/lib/dates';
import { useToast } from '@/hooks/useToast';
import type { Assignment, AssignmentKind } from '@/types/db';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field, Input, Select, Textarea } from '../ui/Field';
import { SubjectSelect } from './SubjectSelect';

function initial(a?: Assignment | null, kind: AssignmentKind = 'homework', date?: string): AssignmentInput {
  if (a) {
    return {
      kind: a.kind,
      title: a.title,
      description: a.description,
      subject_id: a.subject_id,
      assigned_on: a.assigned_on,
      due_date: dayKey(a.due_at),
      due_time: a.all_day ? '' : timeKey(a.due_at),
      priority: a.priority,
    };
  }
  const today = todayKey();
  return {
    kind,
    title: '',
    description: '',
    subject_id: null,
    assigned_on: date && date < today ? date : today,
    due_date: date ?? addDays(today, 1),
    due_time: '',
    priority: kind === 'test' ? 'high' : 'normal',
  };
}

export function AssignmentFormModal({
  open,
  onClose,
  assignment,
  defaultKind,
  defaultDate,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  assignment?: Assignment | null;
  defaultKind?: AssignmentKind;
  defaultDate?: string;
  onSaved?: (id: string) => void;
}) {
  const [values, setValues] = useState<AssignmentInput>(() => initial(assignment, defaultKind, defaultDate));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    if (open) {
      setValues(initial(assignment, defaultKind, defaultDate));
      setErrors({});
    }
  }, [open, assignment, defaultKind, defaultDate]);

  const set = <K extends keyof AssignmentInput>(k: K, v: AssignmentInput[K]) => setValues((s) => ({ ...s, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = assignmentSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setSaving(true);
    try {
      const id = await saveAssignment(parsed.data, assignment?.id);
      toast.success(assignment ? 'Modifiche salvate' : `${CATEGORY_META[parsed.data.kind].label} pubblicato per tutta la classe`);
      qc.invalidateQueries({ predicate: (q) => ['assignments', 'assignment', 'calendar', 'search'].includes(String(q.queryKey[0])) });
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
      title={assignment ? 'Modifica' : 'Nuovo compito, verifica o interrogazione'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Annulla</Button>
          <Button type="submit" form="assignment-form" loading={saving}>{assignment ? 'Salva modifiche' : 'Pubblica'}</Button>
        </>
      }
    >
      <form id="assignment-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Categoria">
          {(['homework', 'test', 'oral'] as const).map((k) => {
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
                className={`flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-xs font-medium ring-1 transition ${
                  active ? `${meta.badge} ring-2` : 'text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="size-5" aria-hidden />
                {meta.label}
              </button>
            );
          })}
        </div>
        <Field label="Titolo" error={errors.title} required>
          {(p) => <Input {...p} value={values.title} maxLength={200} onChange={(e) => set('title', e.target.value)} placeholder="Es. Esercizi pag. 54 n. 1-10" />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Materia" error={errors.subject_id}>
            {(p) => <SubjectSelect {...p} value={values.subject_id} onChange={(v) => set('subject_id', v)} />}
          </Field>
          <Field label="Priorità">
            {(p) => (
              <Select {...p} value={values.priority} onChange={(e) => set('priority', e.target.value as AssignmentInput['priority'])}>
                {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Assegnato il" error={errors.assigned_on} required>
            {(p) => <Input {...p} type="date" value={values.assigned_on} onChange={(e) => set('assigned_on', e.target.value)} />}
          </Field>
          <Field label={values.kind === 'homework' ? 'Da consegnare il' : 'Data'} error={errors.due_date} required>
            {(p) => <Input {...p} type="date" value={values.due_date} onChange={(e) => set('due_date', e.target.value)} />}
          </Field>
          <Field label="Ora" error={errors.due_time} hint="Facoltativa">
            {(p) => <Input {...p} type="time" value={values.due_time} onChange={(e) => set('due_time', e.target.value)} />}
          </Field>
        </div>
        <Field label="Descrizione" error={errors.description} hint="Dettagli, pagine, argomenti da studiare…">
          {(p) => <Textarea {...p} rows={5} value={values.description} maxLength={10000} onChange={(e) => set('description', e.target.value)} />}
        </Field>
        {!assignment && <p className="text-xs text-zinc-500">Potrai aggiungere allegati dopo la pubblicazione.</p>}
      </form>
    </Modal>
  );
}
