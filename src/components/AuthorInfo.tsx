import type { AuthorRef } from '@/types/db';
import { formatDateTime } from '@/lib/dates';

/** "Creato da … il …" e, se diverso, "Ultima modifica di … il …". */
export function AuthorInfo({
  author,
  editor,
  createdAt,
  updatedAt,
}: {
  author?: AuthorRef | null;
  editor?: AuthorRef | null;
  createdAt: string;
  updatedAt: string;
}) {
  const edited = Math.abs(new Date(updatedAt).getTime() - new Date(createdAt).getTime()) > 1000;
  return (
    <dl className="space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
      <div>
        <dt className="inline">Creato da </dt>
        <dd className="inline font-medium text-zinc-700 dark:text-zinc-300">{author?.full_name ?? 'utente non più presente'}</dd>
        <dd className="inline"> il {formatDateTime(createdAt)}</dd>
      </div>
      {edited && (
        <div>
          <dt className="inline">Ultima modifica di </dt>
          <dd className="inline font-medium text-zinc-700 dark:text-zinc-300">{editor?.full_name ?? 'utente non più presente'}</dd>
          <dd className="inline"> il {formatDateTime(updatedAt)}</dd>
        </div>
      )}
    </dl>
  );
}
