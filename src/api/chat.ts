import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { ChatConversation, ChatMessage } from '@/types/db';
import { unwrap } from './client';

const MESSAGE_SELECT = '*, sender:profiles!chat_messages_sender_id_fkey(full_name, avatar_path)';
const PAGE_SIZE = 200;

export function useConversations() {
  return useQuery({
    queryKey: ['chat-conversations'],
    queryFn: async () => unwrap(await supabase.from('chat_conversations').select('*')) as ChatConversation[],
  });
}

export function useChatUnread() {
  return useQuery({
    queryKey: ['chat-unread'],
    queryFn: async () => {
      const rows = unwrap(await supabase.rpc('chat_unread_counts')) as { conversation_id: string; unread: number | string }[];
      return new Map(rows.map((r) => [r.conversation_id, Number(r.unread)]));
    },
  });
}

export function useChatMessages(conversationId: string | undefined) {
  return useQuery({
    queryKey: ['chat-messages', conversationId],
    enabled: Boolean(conversationId),
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from('chat_messages')
          .select(MESSAGE_SELECT)
          .eq('conversation_id', conversationId!)
          .order('created_at', { ascending: false })
          .limit(PAGE_SIZE),
      ) as ChatMessage[];
      return rows.reverse();
    },
  });
}

export async function sendChatMessage(conversationId: string, body: string) {
  unwrap(await supabase.from('chat_messages').insert({ conversation_id: conversationId, body: body.trim() }));
}

export async function deleteChatMessage(id: string) {
  unwrap(await supabase.from('chat_messages').delete().eq('id', id));
}

export async function startDirectChat(otherId: string): Promise<string> {
  return unwrap(await supabase.rpc('start_direct_chat', { p_other: otherId })) as string;
}

export async function markChatRead(conversationId: string) {
  unwrap(await supabase.rpc('mark_chat_read', { p_conversation: conversationId }));
}

export function useChatUnreadTotal(): number {
  const { data } = useChatUnread();
  let total = 0;
  for (const n of data?.values() ?? []) total += n;
  return total;
}
