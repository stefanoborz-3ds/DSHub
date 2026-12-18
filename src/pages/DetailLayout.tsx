import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/useToast';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';

/** Struttura comune delle pagine di dettaglio, con azioni di modifica/eliminazione. */
export function DetailLayout({
  loading,
  error,
  notFound,
  onRetry,
  backTo,
  backLabel,
  canManage,
  onEdit,
  onDelete,
  deleteLabel,
  children,
}: {
  loading: boolean;
  error: unknown;
  notFound: boolean;
  onRetry: () => void;
  backTo: string;
  backLabel: string;
  canManage: boolean;
  onEdit?: () => void;
  onDelete?: () => Promise<void>;
  deleteLabel?: string;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const back = (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2 mb-4"
      icon={<ArrowLeft className="size-4" />}
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(backTo))}
    >
      {backLabel}
    </Button>
  );

  if (loading) {
    return (
      <div>
        {back}
        <div className="space-y-4">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </div>
    );
  }
  if (error) return <div>{back}<ErrorState error={error} onRetry={onRetry} /></div>;
  if (notFound) {
    return (
      <div>
        {back}
        <EmptyState title="Elemento non trovato" description="Potrebbe essere stato eliminato da un rappresentante." />
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="flex items-start justify-between gap-2">
        {back}
        {canManage && (
          <div className="flex flex-wrap justify-end gap-1">
            {onEdit && (
              <Button variant="secondary" size="sm" icon={<Pencil className="size-4" />} onClick={onEdit}>
                Modifica
              </Button>
            )}
            {onDelete && (
              <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10" icon={<Trash2 className="size-4" />} onClick={() => setConfirm(true)}>
                Elimina
              </Button>
            )}
          </div>
        )}
      </div>
      {children}
      {onDelete && (
        <ConfirmDialog
          open={confirm}
          onClose={() => setConfirm(false)}
          danger
          loading={deleting}
          title="Confermi l'eliminazione?"
          message={deleteLabel ?? 'L\'elemento sarà eliminato per tutta la classe. L\'operazione viene registrata nel registro attività.'}
          confirmLabel="Elimina"
          onConfirm={async () => {
            setDeleting(true);
            try {
              await onDelete();
              toast.success('Eliminato');
              navigate(backTo, { replace: true });
            } catch (e) {
              toast.error(e);
              setDeleting(false);
            }
          }}
        />
      )}
    </div>
  );
}

export function MetaItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">{children}</dd>
    </div>
  );
}

/** Testo libero mantenendo gli a capo; i link vengono resi cliccabili in sicurezza. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g);
  return (
    <div className="text-[15px] leading-relaxed whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand-600 underline dark:text-brand-400">
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </div>
  );
}
