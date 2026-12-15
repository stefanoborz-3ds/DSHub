import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, BookOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { deleteSubject, saveSubject, useSubjects } from '@/api/subjects';
import { useToast } from '@/hooks/useToast';
import { fieldErrors, subjectSchema } from '@/lib/validation';
import type { Subject } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';

const PALETTE = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#64748b', '#84cc16', '#a855f7'];

function SubjectForm({ subject, nextOrder, onClose }: { subject: Subject | null; nextOrder: number; onClose: () => void }) {
  const [name, setName] = useState(subject?.name ?? '');
  const [color, setColor] = useState(subject?.color ?? PALETTE[nextOrder % PALETTE.length]);
  const [order, setOrder] = useState(String(subject?.sort_order ?? nextOrder * 10));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = subjectSchema.safeParse({ name, color, sort_order: Number(order) });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setSaving(true);
    try {
      await saveSubject(parsed.data, subject?.id);
      await qc.invalidateQueries({ queryKey: ['subjects'] });
      toast.success(subject ? 'Materia aggiornata' : 'Materia aggiunta');
      onClose();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={saving}
      size="sm"
      title={subject ? 'Modifica materia' : 'Nuova materia'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Annulla</Button>
          <Button type="submit" form="subject-form" loading={saving}>Salva</Button>
        </>
      }
    >
      <form id="subject-form" onSubmit={submit} className="space-y-4">
        <Field label="Nome" required error={errors.name}>
          {(p) => <Input {...p} autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Colore" error={errors.color}>
          {(p) => (
            <div className="flex flex-wrap items-center gap-2">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colore ${c}`}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className="size-8 rounded-full ring-offset-2 transition aria-pressed:ring-2 aria-pressed:ring-zinc-900 dark:ring-offset-zinc-900 dark:aria-pressed:ring-white"
                  style={{ backgroundColor: c }}
                />
              ))}
              <input {...p} type="color" value={color} onChange={(e) => setColor(e.target.value)} className="size-8 cursor-pointer rounded-full border-0 bg-transparent p-0" title="Colore personalizzato" />
            </div>
          )}
        </Field>
        <Field label="Ordine" hint="Le materie sono elencate dalla più bassa alla più alta" error={errors.sort_order}>
          {(p) => <Input {...p} type="number" min={0} max={10000} value={order} onChange={(e) => setOrder(e.target.value)} className="w-32" />}
        </Field>
      </form>
    </Modal>
  );
}

export default function SubjectsPage() {
  const { data, isPending, error, refetch } = useSubjects();
  const [editing, setEditing] = useState<Subject | null | 'new'>(null);
  const [toDelete, setToDelete] = useState<Subject | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const qc = useQueryClient();
  const toast = useToast();

  async function toggleArchive(s: Subject) {
    setBusy(s.id);
    try {
      await saveSubject({ name: s.name, color: s.color, sort_order: s.sort_order, archived: !s.archived }, s.id);
      await qc.invalidateQueries({ queryKey: ['subjects'] });
      toast.success(s.archived ? 'Materia ripristinata' : 'Materia archiviata');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(toDelete.id);
    try {
      await deleteSubject(toDelete.id);
      await qc.invalidateQueries({ queryKey: ['subjects'] });
      toast.success('Materia eliminata');
      setToDelete(null);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  const subjects = data ?? [];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Materie"
        description="Le materie disponibili per compiti, verifiche, eventi e materiali"
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Nuova materia</Button>}
      />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <Card className="p-5"><SkeletonList rows={6} /></Card>
      ) : subjects.length === 0 ? (
        <EmptyState icon={<BookOpen className="size-5" />} title="Nessuna materia" description="Aggiungi le materie della classe per organizzare compiti e materiali."
          action={<Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Aggiungi materia</Button>} />
      ) : (
        <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {subjects.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-4 py-3">
              <span className="size-4 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className={s.archived ? 'truncate text-zinc-400 line-through' : 'truncate font-medium text-zinc-900 dark:text-white'}>{s.name}</p>
              </div>
              {s.archived && <Badge className="bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">Archiviata</Badge>}
              <span className="hidden w-12 text-right text-xs text-zinc-400 tabular-nums sm:block">#{s.sort_order}</span>
              <div className="flex">
                <Button size="icon" variant="ghost" aria-label={`Modifica ${s.name}`} onClick={() => setEditing(s)} icon={<Pencil className="size-4" />} />
                <Button size="icon" variant="ghost" aria-label={s.archived ? `Ripristina ${s.name}` : `Archivia ${s.name}`} title={s.archived ? 'Ripristina' : 'Archivia (non più selezionabile, resta sui contenuti esistenti)'}
                  disabled={busy === s.id} onClick={() => toggleArchive(s)} icon={s.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />} />
                <Button size="icon" variant="ghost" className="text-red-600" aria-label={`Elimina ${s.name}`} disabled={busy === s.id} onClick={() => setToDelete(s)} icon={<Trash2 className="size-4" />} />
              </div>
            </div>
          ))}
        </Card>
      )}

      {editing !== null && (
        <SubjectForm
          subject={editing === 'new' ? null : editing}
          nextOrder={subjects.length ? Math.max(...subjects.map((s) => s.sort_order)) / 10 + 1 : 0}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        loading={toDelete !== null && busy === toDelete.id}
        danger
        title="Eliminare la materia?"
        confirmLabel="Elimina"
        message={<>I contenuti associati a <strong>{toDelete?.name}</strong> resteranno, ma senza materia. Se vuoi solo nasconderla dai nuovi contenuti, archiviala.</>}
      />
    </div>
  );
}
