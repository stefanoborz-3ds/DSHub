import { supabase } from '@/lib/supabase';

/** Restituisce i dati o lancia l'errore di Supabase. */
export function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

/**
 * Chiede l'invio immediato delle notifiche in coda (push/email) invece di
 * attendere il ciclo programmato di pg_cron. Non blocca e non mostra errori:
 * se la funzione non è disponibile, ci penserà il cron.
 */
export function requestDispatch(): void {
  supabase.functions.invoke('dispatch-notifications', { body: {} }).catch(() => {});
}

/** Chiavi delle query e tabelle che le influenzano (per Realtime). */
export const TABLE_QUERY_KEYS: Record<string, string[]> = {
  assignments: ['assignments', 'assignment', 'calendar', 'search'],
  assignment_completions: ['completions'],
  events: ['events', 'event', 'calendar', 'search'],
  announcements: ['announcements', 'announcement', 'calendar', 'search'],
  announcement_reads: ['announcement-reads'],
  polls: ['polls', 'poll'],
  poll_options: ['polls', 'poll'],
  files: ['files', 'attachments', 'search'],
  subjects: ['subjects'],
  notifications: ['notifications', 'unread-count'],
  class_settings: ['settings'],
  feedback: ['feedback'],
  extra_roles: ['extra-roles'],
  chat_messages: ['chat-messages', 'chat-unread', 'chat-conversations'],
  chat_conversations: ['chat-conversations'],
};
