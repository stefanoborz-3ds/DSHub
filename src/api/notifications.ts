import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { AppNotification, NotificationPreferences } from '@/types/db';
import { requestDispatch, unwrap } from './client';

const NOTIFICATION_COLUMNS =
  'id, kind, category, title, body, url, priority, entity_type, entity_id, read_at, created_at, push_status, push_sent_at, email_status, email_sent_at';

export function useNotifications(limit = 60) {
  return useQuery({
    queryKey: ['notifications', { limit }],
    queryFn: async () =>
      unwrap(
        await supabase.from('notifications').select(NOTIFICATION_COLUMNS).order('created_at', { ascending: false }).limit(limit),
      ) as AppNotification[],
  });
}

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: ['unread-count'],
    enabled,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null);
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 120_000,
  });
}

export async function markRead(id: string) {
  unwrap(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null));
}

export async function markAllRead() {
  unwrap(await supabase.rpc('mark_all_notifications_read'));
}

const PREF_COLUMNS =
  'user_id, in_app_enabled, push_enabled, email_enabled, notify_homework, notify_tests, notify_orals, notify_events, notify_deadlines, notify_announcements, notify_polls, notify_immediately, notify_changes, reminder_offsets, window_start, window_end';

export function usePreferences(userId: string) {
  return useQuery({
    queryKey: ['preferences', userId],
    queryFn: async () => {
      const row = unwrap(
        await supabase.from('notification_preferences').select(PREF_COLUMNS).eq('user_id', userId).maybeSingle(),
      ) as NotificationPreferences | null;
      if (row) return { ...row, window_start: row.window_start.slice(0, 5), window_end: row.window_end.slice(0, 5) };
      // Riga mancante (caso eccezionale): la creiamo con i valori predefiniti
      const created = unwrap(
        await supabase.from('notification_preferences').insert({ user_id: userId }).select(PREF_COLUMNS).single(),
      ) as NotificationPreferences;
      return { ...created, window_start: created.window_start.slice(0, 5), window_end: created.window_end.slice(0, 5) };
    },
  });
}

export async function updatePreferences(userId: string, values: Partial<NotificationPreferences>) {
  const { user_id: _ignored, ...rest } = values;
  const rows = unwrap(await supabase.from('notification_preferences').update(rest).eq('user_id', userId).select('user_id')) as unknown[];
  if (rows.length === 0) throw new Error('permission denied');
}

export async function sendTestNotification() {
  unwrap(await supabase.rpc('create_test_notification'));
  requestDispatch();
}

export function deliveryLabel(status: AppNotification['push_status'], channel: 'push' | 'email'): string | null {
  const name = channel === 'push' ? 'Push' : 'Email';
  switch (status) {
    case 'queued':
      return `${name}: in coda`;
    case 'sent':
      // Il servizio ha accettato il messaggio: la consegna sul dispositivo non è verificabile
      return `${name}: inviata al servizio`;
    case 'failed':
      return `${name}: invio non riuscito`;
    default:
      return null;
  }
}
