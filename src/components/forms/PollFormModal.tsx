import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { createPoll, updatePoll } from '@/api/polls';
import { fieldErrors, pollSchema, type PollInput } from '@/lib/validation';
import { addDays, dayKey, timeKey, todayKey } from '@/lib/dates';
import { useToast } from '@/hooks/useToast';
import type { Poll } from '@/types/db';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field, Input, Switch, Textarea } from '../ui/Field';
import { Alert } from '../ui/Feedback';

function initial(p?: Poll | null): PollInput {
  if (p) {
    return {
      title: p.title,
      description: p.description,
      allow_multiple: p.allow_multiple,
      max_choices: p.max_choices,
      anonymous: p.anonymous,
      close_date: p.closes_at ? dayKey(p.closes_at) : '',
      close_time: p.closes_at ? timeKey(p.closes_at) : '',
      options: (p.options ?? []).map((o) => o.label),
    };
  }
  return {
    title: '',
    description: '',
    allow_multiple: false,
    max_choices: null,
    anonymous: true,
    close_date: addDays(todayKey(), 3),
    close_time: '20:00',
    options: ['', ''],
  };
}

export function PollFormModal({ open, onClose, poll, onSaved }: { open: boolean; onClose: () => void; poll?: Poll | null; onSaved?: (id: string) => void }) {
  const [values, setValues] = useState<PollInput>(() => initial(poll));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();
  const hasVotes = (poll?.voters_count ?? 0) > 0;

  useEffect(() => {
    if (open) {
      setValues(initial(poll));
      setErrors({});
    }
  }, [open, poll]);

  const set = <K extends keyof PollInput>(k: K, v: PollInput[K]) => setValues((s) => ({ ...s, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = pollSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setSaving(true);
    try {
      let id = poll?.id;
      if (poll) {
        const before = (poll.options ?? []).map((o) => o.label).join('\n');
        const after = parsed.data.options.filter((o) => o.trim()).map((o) => o.trim()).join('\n');
        await updatePoll(poll.id, parsed.data, before !== after);
      } else {
        id = await createPoll(parsed.data);
      }
      toast.success(poll ? 'Sondaggio aggiornato' : 'Sondaggio pubblicato');
      qc.invalidateQueries({ predicate: (q) => ['polls', 'poll'].includes(String(q.queryKey[0])) });
      onClose();
      if (id) onSaved?.(id);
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
      title={poll ? 'Modifica sondaggio' : 'Nuovo sondaggio'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Annulla</Button>
          <Button type="submit" form="poll-form" loading={saving}>{poll ? 'Salva modifiche' : 'Pubblica'}</Button>
        </>
      }
    >
      <form id="poll-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        {hasVotes && (
          <Alert tone="warning">
            Il sondaggio ha già ricevuto voti: risposte, tipo di scelta e anonimato non sono più modificabili.
          </Alert>
        )}
        <Field label="Domanda" error={errors.title} required>
          {(p) => <Input {...p} value={values.title} maxLength={200} onChange={(e) => set('title', e.target.value)} placeholder="Es. Dove andiamo in gita?" />}
        </Field>
        <Field label="Descrizione" error={errors.description}>
          {(p) => <Textarea {...p} rows={2} value={values.description} maxLength={5000} onChange={(e) => set('description', e.target.value)} />}
        </Field>
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Risposte</legend>
          {values.options.map((o, i) => (
            <div key={i} className="flex gap-2">
              <Input
                aria-label={`Risposta ${i + 1}`}
                value={o}
                maxLength={200}
                disabled={hasVotes}
                onChange={(e) => set('options', values.options.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder={`Risposta ${i + 1}`}
              />
              {values.options.length > 2 && !hasVotes && (
                <Button variant="ghost" size="icon" aria-label={`Rimuovi risposta ${i + 1}`} onClick={() => set('options', values.options.filter((_, j) => j !== i))}>
                  <X className="size-4" />
                </Button>
              )}
            </div>
          ))}
          {errors.options && <p className="text-xs font-medium text-red-600">{errors.options}</p>}
          {!hasVotes && values.options.length < 20 && (
            <Button variant="ghost" size="sm" icon={<Plus className="size-4" />} onClick={() => set('options', [...values.options, ''])}>
              Aggiungi risposta
            </Button>
          )}
        </fieldset>
        <div className="space-y-4 rounded-xl bg-zinc-50 p-4 dark:bg-zinc-800/50">
          <Switch
            checked={values.allow_multiple}
            disabled={hasVotes}
            onChange={(v) => setValues((s) => ({ ...s, allow_multiple: v, max_choices: v ? s.max_choices : null }))}
            label="Risposta multipla"
            description="Ogni studente può scegliere più risposte"
          />
          {values.allow_multiple && (
            <Field label="Numero massimo di scelte" hint="Vuoto = nessun limite" error={errors.max_choices}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={1}
                  max={20}
                  className="max-w-32"
                  disabled={hasVotes}
                  value={values.max_choices ?? ''}
                  onChange={(e) => set('max_choices', e.target.value ? Number(e.target.value) : null)}
                />
              )}
            </Field>
          )}
          <Switch
            checked={values.anonymous}
            disabled={hasVotes && poll?.anonymous}
            onChange={(v) => set('anonymous', v)}
            label="Voto anonimo"
            description="Nessuno, nemmeno gli amministratori, vede cosa ha votato ciascuno. I rappresentanti vedono solo chi ha partecipato."
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Chiusura" hint="Vuoto = sempre aperto" error={errors.close_date}>
            {(p) => <Input {...p} type="date" min={todayKey()} value={values.close_date} onChange={(e) => set('close_date', e.target.value)} />}
          </Field>
          <Field label="Ora di chiusura" error={errors.close_time}>
            {(p) => <Input {...p} type="time" value={values.close_time} disabled={!values.close_date} onChange={(e) => set('close_time', e.target.value)} />}
          </Field>
        </div>
      </form>
    </Modal>
  );
}
