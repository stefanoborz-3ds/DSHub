import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { MessageSquarePlus, Search, Users } from 'lucide-react';
import { startDirectChat, useChatUnread, useConversations } from '@/api/chat';
import { useClassMembers } from '@/api/avatars';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { timeAgo } from '@/lib/dates';
import type { ChatConversation, ClassMember } from '@/types/db';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';

function UnreadDot({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white tabular-nums" aria-label={`${count} non letti`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

function NewChatModal({ open, onClose, members }: { open: boolean; onClose: () => void; members: ClassMember[] }) {
  const me = useProfile();
  const navigate = useNavigate();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => m.id !== me.id && (!q || m.full_name.toLowerCase().includes(q)));
  }, [members, me.id, query]);

  async function open1to1(member: ClassMember) {
    setBusy(member.id);
    try {
      const id = await startDirectChat(member.id);
      onClose();
      navigate(`/chat/${id}`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nuova chat privata" description="Solo voi due potrete leggere i messaggi" size="sm" busy={busy !== null}>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
        <Input aria-label="Cerca compagno" placeholder="Cerca per nome" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
      </div>
      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">Nessun compagno trovato.</p>
      ) : (
        <ul className="max-h-[50dvh] divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
          {list.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => open1to1(m)}
                className="flex min-h-12 w-full items-center gap-3 py-2 text-left disabled:opacity-60"
              >
                <Avatar name={m.full_name} path={m.avatar_path} className="size-10 text-sm" />
                <span className="min-w-0 flex-1 truncate font-medium text-zinc-900 dark:text-white">{m.full_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export default function ChatPage() {
  const me = useProfile();
  const { data: conversations, error, isPending, refetch } = useConversations();
  const { data: unread } = useChatUnread();
  const { data: members = [] } = useClassMembers();
  const [creating, setCreating] = useState(false);

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const classChat = conversations?.find((c) => c.kind === 'class');
  const direct = useMemo(
    () =>
      (conversations ?? [])
        .filter((c): c is ChatConversation => c.kind === 'direct')
        .sort((a, b) => (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at)),
    [conversations],
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Chat"
        description="La chat di classe è visibile a tutti; le chat private solo ai due partecipanti."
        actions={
          <Button icon={<MessageSquarePlus className="size-4" />} onClick={() => setCreating(true)}>
            Nuova chat privata
          </Button>
        }
      />

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <Card className="p-5"><SkeletonList rows={3} /></Card>
      ) : (
        <div className="max-w-2xl space-y-6">
          {classChat && (
            <Card>
              <Link to={`/chat/${classChat.id}`} className="flex min-h-16 items-center gap-3 p-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                  <Users className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-zinc-900 dark:text-white">Chat di classe</span>
                  <span className="block truncate text-xs text-zinc-500">
                    {classChat.last_message_at ? `Ultimo messaggio ${timeAgo(classChat.last_message_at)}` : 'Nessun messaggio ancora'}
                  </span>
                </span>
                <UnreadDot count={unread?.get(classChat.id) ?? 0} />
              </Link>
            </Card>
          )}

          <section aria-labelledby="direct-title">
            <h2 id="direct-title" className="mb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">Chat private</h2>
            {direct.length === 0 ? (
              <Card>
                <EmptyState title="Nessuna chat privata" description="Avvia una conversazione con un compagno." />
              </Card>
            ) : (
              <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {direct.map((c) => {
                  const other = byId.get(c.user_a === me.id ? (c.user_b as string) : (c.user_a as string));
                  return (
                    <Link key={c.id} to={`/chat/${c.id}`} className="flex min-h-16 items-center gap-3 p-4">
                      <Avatar name={other?.full_name ?? '?'} path={other?.avatar_path} className="size-11 text-sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-zinc-900 dark:text-white">{other?.full_name ?? 'Utente'}</span>
                        <span className="block truncate text-xs text-zinc-500">
                          {c.last_message_at ? `Ultimo messaggio ${timeAgo(c.last_message_at)}` : 'Nessun messaggio ancora'}
                        </span>
                      </span>
                      <UnreadDot count={unread?.get(c.id) ?? 0} />
                    </Link>
                  );
                })}
              </Card>
            )}
          </section>
        </div>
      )}

      <NewChatModal open={creating} onClose={() => setCreating(false)} members={members} />
    </div>
  );
}
