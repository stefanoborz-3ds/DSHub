import { useState } from 'react';
import { Download, Eye, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { deleteFile, signedUrl } from '@/api/files';
import { formatBytes, isPreviewable } from '@/lib/files';
import { formatDate } from '@/lib/dates';
import { FILE_CATEGORY_LABELS } from '@/lib/categories';
import { useToast } from '@/hooks/useToast';
import { useProfile } from '@/hooks/useAuth';
import type { ClassFile } from '@/types/db';
import { FileIcon } from './FileIcon';
import { SubjectBadge } from './Badges';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/Modal';

export function FileRow({ file, canDelete, onPreview, compact }: { file: ClassFile; canDelete: boolean; onPreview: (f: ClassFile) => void; compact?: boolean }) {
  const toast = useToast();
  const me = useProfile();
  const others = file.uploaded_by !== null && file.uploaded_by !== me.id; // eliminazione da moderatore
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const previewable = isPreviewable(file.mime_type);

  async function download() {
    setDownloading(true);
    try {
      window.location.href = await signedUrl(file, true);
    } catch (e) {
      toast.error(e);
    } finally {
      setDownloading(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteFile(file);
      toast.success(others ? 'Materiale rimosso' : 'File eliminato');
      qc.invalidateQueries({ queryKey: ['files'] });
      qc.invalidateQueries({ queryKey: ['attachments'] });
      setConfirm(false);
    } catch (e) {
      toast.error(e);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <li className="flex items-center gap-3 py-3">
      <FileIcon mime={file.mime_type} className={compact ? 'size-9' : undefined} />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => (previewable ? onPreview(file) : download())}
          className="block max-w-full truncate text-left text-sm font-medium text-zinc-900 hover:text-brand-600 dark:text-zinc-100 dark:hover:text-brand-400"
        >
          {file.name}
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          {!compact && <SubjectBadge subject={file.subject} />}
          {!compact && <span>{FILE_CATEGORY_LABELS[file.category]}</span>}
          <span>{formatBytes(file.size_bytes)}</span>
          <span>{formatDate(file.created_at)}</span>
          {!compact && file.uploader && <span>· {file.uploader.full_name}</span>}
        </div>
        {!compact && file.description && <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{file.description}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {previewable && (
          <Button variant="ghost" size="icon" onClick={() => onPreview(file)} aria-label={`${file.mime_type === 'application/epub+zip' ? 'Leggi' : 'Anteprima di'} ${file.name}`}>
            <Eye className="size-4" />
          </Button>
        )}
        <Button variant="ghost" size="icon" onClick={download} loading={downloading} aria-label={`Scarica ${file.name}`}>
          {!downloading && <Download className="size-4" />}
        </Button>
        {canDelete && (
          <Button variant="ghost" size="icon" onClick={() => setConfirm(true)} aria-label={`${others ? 'Rimuovi' : 'Elimina'} ${file.name}`} className="hover:text-red-600">
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        loading={deleting}
        danger
        title={others ? 'Rimuovere il materiale?' : 'Eliminare il file?'}
        message={
          others ? (
            <>Stai rimuovendo <strong>{file.name}</strong>, caricato da {file.uploader?.full_name ?? 'un utente'}. Sarà eliminato definitivamente per tutta la classe e l'operazione resterà nel registro attività.</>
          ) : (
            <>Il file <strong>{file.name}</strong> sarà eliminato definitivamente per tutta la classe.</>
          )
        }
        confirmLabel={others ? 'Rimuovi' : 'Elimina'}
      />
    </li>
  );
}
