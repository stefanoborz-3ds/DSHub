import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Send, Trash2, Users } from 'lucide-react';
import { deleteChatMessage, markChatRead, sendChatMessage, useChatMessages, useConversations } from '@/api/chat';
import { useClassMembers } from '@/api/avatars';
import { useHasExtraRole } from '@/api/extraRoles';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { cn } from '@/lib/cn';
import { dayKey, formatLongDay, formatTime } from '@/lib/dates';
import { can } from '@/lib/permissions';
import type { ChatMessage } from '@/types/db';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/Modal';

const MAX_LENGTH = 1000;

export default function ChatThreadPage() {
  const { id } = useParams();
  const me = useProfile();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: conversations, isPending: loadingConversations } = useConversations();
  const { data: members = [] } = useClassMembers();
  const { data: messages, error, isPending, refetch } = useChatMessages(id);
  const isChatModerator = useHasExtraRole(me.id, 'chat_moderator');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [toDelete, setToDelete] = useState<ChatMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const conversation = conversations?.find((c) => c.id === id);
  const isClass = conversation?.kind === 'class';
  const canModerate = isClass && (can(me, 'content.manage') || isChatModerator);
  const other = useMemo(() => {
    if (!conversation || conversation.kind !== 'direct') return null;
    const otherId = conversation.user_a === me.id ? conversation.user_b : conversation.user_a;
    return members.find((m) => m.id === otherId) ?? null;
  }, [conversation, members, me.id]);

  const lastId = messages?.[messages.length - 1]?.id;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
    if (!id || !lastId) return;
    markChatRead(id)
      .then(() => qc.invalidateQueries({ queryKey: ['chat-unread'] }))
      .catch(() => {});
  }, [id, lastId, qc]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!id || !body || sending) return;
    setSending(true);
    try {
      await sendChatMessage(id, body);
      setText('');
      await qc.invalidateQueries({ queryKey: ['chat-messages', id] });
      input.current?.focus();
    } catch (err) {
      toast.error(err);
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteChatMessage(toDelete.id);
      await qc.invalidateQueries({ queryKey: ['chat-messages', id] });
      toast.success('Messaggio eliminato');
      setToDelete(null);
    } catch (e) {
      toast.error(e);
    } finally {
      setDeleting(false);
    }
  }

  if (!loadingConversations && !conversation) {
    return (
      <EmptyState
        title="Chat non trovata"
        description="La conversazione non esiste o non è accessibile."
        action={<Link to="/chat" className="text-sm font-medium text-brand-600">Torna alle chat</Link>}
      />
    );
  }

  let lastDay = '';

  return (
    <div className="animate-fade-in mx-auto max-w-2xl">
      <div className="mb-4 flex items-center gap-3">
        <Link to="/chat" aria-label="Torna alle chat" className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          <ArrowLeft className="size-5" />
        </Link>
        {isClass ? (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
            <Users className="size-5" aria-hidden />
          </span>
        ) : (
          <Avatar name={other?.full_name ?? '?'} path={other?.avatar_path} className="size-10 text-sm" />
        )}
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold text-zinc-900 dark:text-white">{isClass ? 'Chat di classe' : (other?.full_name ?? 'Chat privata')}</h1>
          <p className="truncate text-xs text-zinc-500">{isClass ? 'Visibile a tutta la classe' : 'Visibile solo a voi due'}</p>
        </div>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <div className="space-y-3"><Skeleton className="h-12 w-2/3" /><Skeleton className="ml-auto h-12 w-1/2" /><Skeleton className="h-12 w-3/5" /></div>
      ) : messages.length === 0 ? (
        <EmptyState title="Nessun messaggio" description="Scrivi il primo messaggio." />
      ) : (
        <ul className="space-y-2 pb-4">
          {messages.map((m) => {
            const own = m.sender_id === me.id;
            const day = dayKey(m.created_at);
            const showDay = day !== lastDay;
            lastDay = day;
            const canDelete = own || canModerate;
            return (
              <li key={m.id}>
                {showDay && <p className="my-3 text-center text-xs font-medium text-zinc-400">{formatLongDay(day)}</p>}
                <div className={cn('flex items-end gap-2', own && 'flex-row-reverse')}>
                  {!own && isClass && <Avatar name={m.sender?.full_name ?? '?'} path={m.sender?.avatar_path} className="size-8 text-xs" />}
                  <div
                    className={cn(
                      'group max-w-[82%] rounded-2xl px-3.5 py-2 text-sm',
                      own ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-white text-zinc-900 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700',
                    )}
                  >
                    {!own && isClass && <p className="mb-0.5 text-xs font-semibold text-brand-700 dark:text-brand-300">{m.sender?.full_name ?? 'Utente eliminato'}</p>}
                    <p className="break-words whitespace-pre-wrap">{m.body}</p>
                    <div className="mt-1 flex items-center justify-end gap-1">
                      <span className={cn('text-[11px]', own ? 'text-brand-100' : 'text-zinc-400')}>{formatTime(m.created_at)}</span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setToDelete(m)}
                          aria-label="Elimina messaggio"
                          className={cn(
                            '-my-3 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-xl',
                            own ? 'text-brand-100 hover:text-white' : 'text-zinc-400 hover:text-red-600',
                          )}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div ref={endRef} />

      <form
        onSubmit={send}
        className="pb-safe sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-end gap-2 border-t border-zinc-200 bg-zinc-50/95 px-4 py-3 backdrop-blur lg:bottom-0 dark:border-zinc-800 dark:bg-zinc-950/95"
      >
        <textarea
          ref={input}
          aria-label="Scrivi un messaggio"
          placeholder="Scrivi un messaggio"
          rows={1}
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border-0 bg-white px-4 py-2.5 text-sm shadow-sm ring-1 ring-zinc-200 ring-inset focus:ring-2 focus:ring-brand-500 focus:outline-none dark:bg-zinc-900 dark:ring-zinc-700"
        />
        <Button type="submit" size="icon" className="size-11 shrink-0" loading={sending} disabled={!text.trim()} aria-label="Invia">
          {!sending && <Send className="size-4" />}
        </Button>
      </form>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        danger
        loading={deleting}
        title="Eliminare il messaggio?"
        confirmLabel="Elimina"
        message={
          toDelete && toDelete.sender_id !== me.id ? (
            <>Stai eliminando un messaggio di <strong>{toDelete.sender?.full_name ?? 'un utente'}</strong>. L'azione resterà nel registro attività.</>
          ) : (
            <>Il messaggio sarà eliminato per tutti.</>
          )
        }
        onConfirm={confirmDelete}
      />
    </div>
  );
}
