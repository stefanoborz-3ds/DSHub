import { useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { UploadCloud, X } from 'lucide-react';
import { uploadFile, type FileParent } from '@/api/files';
import { useSubjects } from '@/api/subjects';
import { useClassSettings } from '@/api/settings';
import { ACCEPT_ATTRIBUTE, formatBytes, validateFile } from '@/lib/files';
import { FILE_CATEGORY_LABELS } from '@/lib/categories';
import { useToast } from '@/hooks/useToast';
import type { FileCategory } from '@/types/db';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { Field, Input, Select, Textarea } from './ui/Field';
import { Alert } from './ui/Feedback';

interface Props {
  open: boolean;
  onClose: () => void;
  parent?: FileParent;
  defaultSubjectId?: string | null;
}

/** Caricamento di uno o più file nel bucket privato (solo rappresentanti). */
export function FileUploadModal({ open, onClose, parent, defaultSubjectId = null }: Props) {
  const { data: subjects = [] } = useSubjects();
  const { data: settings } = useClassSettings();
  const maxMb = settings?.max_upload_mb ?? 20;
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState<string | null>(defaultSubjectId);
  const [category, setCategory] = useState<FileCategory>('notes');
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setFiles([]);
    setName('');
    setDescription('');
    setError(null);
    setProgress(null);
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const accepted: File[] = [];
    const problems: string[] = [];
    for (const f of Array.from(list)) {
      const err = validateFile(f, maxMb);
      if (err) problems.push(`${f.name}: ${err}`);
      else accepted.push(f);
    }
    setError(problems.length ? problems.join(' ') : null);
    setFiles((prev) => [...prev, ...accepted].slice(0, 10));
    if (accepted.length === 1 && files.length === 0 && !name) setName(accepted[0].name.replace(/\.[^.]+$/, ''));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (files.length === 0) return setError('Seleziona almeno un file.');
    setError(null);
    let done = 0;
    try {
      for (const file of files) {
        setProgress(`Caricamento ${done + 1} di ${files.length}…`);
        await uploadFile({
          file,
          name: files.length === 1 && name.trim() ? name : file.name.replace(/\.[^.]+$/, ''),
          description,
          subject_id: subjectId,
          category,
          parent,
        });
        done++;
      }
      toast.success(files.length === 1 ? 'File caricato' : `${files.length} file caricati`);
      qc.invalidateQueries({ queryKey: ['files'] });
      qc.invalidateQueries({ queryKey: ['attachments'] });
      reset();
      onClose();
    } catch (err) {
      setProgress(null);
      setFiles((prev) => prev.slice(done));
      toast.error(err);
    }
  }

  const busy = progress !== null;

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      busy={busy}
      title={parent ? 'Aggiungi allegati' : 'Carica materiale'}
      description={`PDF, documenti, fogli di calcolo, presentazioni e immagini · max ${maxMb} MB per file`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Annulla</Button>
          <Button type="submit" form="upload-form" loading={busy} disabled={files.length === 0}>
            {busy ? progress : 'Carica'}
          </Button>
        </>
      }
    >
      <form id="upload-form" onSubmit={onSubmit} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(e.dataTransfer.files);
          }}
          className="rounded-2xl border-2 border-dashed border-zinc-200 p-6 text-center dark:border-zinc-700"
        >
          <UploadCloud className="mx-auto size-8 text-zinc-400" aria-hidden />
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Trascina qui i file oppure</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => input.current?.click()}>
            Scegli dal dispositivo
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
        {files.length > 0 && (
          <ul className="divide-y divide-zinc-100 rounded-xl ring-1 ring-zinc-200 dark:divide-zinc-800 dark:ring-zinc-800">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{f.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-zinc-500">
                  {formatBytes(f.size)}
                  <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} aria-label={`Rimuovi ${f.name}`} disabled={busy}>
                    <X className="size-4" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {files.length <= 1 && (
          <Field label="Nome visualizzato">
            {(p) => <Input {...p} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Es. Appunti sul Rinascimento" />}
          </Field>
        )}
        <Field label="Descrizione">
          {(p) => <Textarea {...p} rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Materia">
            {(p) => (
              <Select {...p} value={subjectId ?? ''} onChange={(e) => setSubjectId(e.target.value || null)}>
                <option value="">Nessuna</option>
                {subjects.filter((s) => !s.archived || s.id === subjectId).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Categoria">
            {(p) => (
              <Select {...p} value={category} onChange={(e) => setCategory(e.target.value as FileCategory)}>
                {Object.entries(FILE_CATEGORY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </form>
    </Modal>
  );
}
