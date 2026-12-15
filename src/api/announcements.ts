import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { AnnouncementInput } from '@/lib/validation';
import type { Announcement } from '@/types/db';
import { requestDispatch, unwrap } from './client';

export const ANNOUNCEMENT_SELECT =
  '*, author:profiles!announcements_created_by_fkey(full_name), editor:profiles!announcements_updated_by_fkey(full_name)';

export function useAnnouncements(limit = 100) {
  return useQuery({
    queryKey: ['announcements', { limit }],
    queryFn: async () =>
      unwrap(
        await supabase.from('announcements').select(ANNOUNCEMENT_SELECT).order('created_at', { ascending: false }).limit(limit),
      ) as Announcement[],
  });
}

export function useAnnouncement(id: string | undefined) {
  return useQuery({
    queryKey: ['announcement', id],
    enabled: Boolean(id),
    queryFn: async () =>
      unwrap(await supabase.from('announcements').select(ANNOUNCEMENT_SELECT).eq('id', id!).maybeSingle()) as Announcement | null,
  });
}

/** Comunicazioni di cui l'utente corrente ha confermato la lettura. */
export function useMyReads() {
  return useQuery({
    queryKey: ['announcement-reads'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('announcement_reads').select('announcement_id, read_at')) as {
        announcement_id: string;
        read_at: string;
      }[];
      return new Map(rows.map((r) => [r.announcement_id, r.read_at]));
    },
  });
}

export async function confirmRead(announcementId: string, userId: string) {
  const { error } = await supabase
    .from('announcement_reads')
    .upsert({ announcement_id: announcementId, user_id: userId }, { onConflict: 'announcement_id,user_id', ignoreDuplicates: true });
  if (error) throw error;
}

export function useReadStats(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['announcement-reads', 'stats', id],
    enabled,
    queryFn: async () => {
      const [stats, readers] = await Promise.all([
        supabase.rpc('announcement_read_stats', { p_announcement: id }).single(),
        supabase.rpc('announcement_readers', { p_announcement: id }),
      ]);
      return {
        stats: unwrap(stats) as { read_count: number; unread_count: number; total: number },
        readers: unwrap(readers) as { user_id: string; full_name: string; read_at: string | null }[],
      };
    },
    refetchInterval: 30_000,
  });
}

export async function saveAnnouncement(input: AnnouncementInput, id?: string): Promise<string> {
  const payload = {
    title: input.title.trim(),
    body: input.body.trim(),
    priority: input.priority,
    event_date: input.event_date || null,
  };
  const query = id
    ? supabase.from('announcements').update(payload).eq('id', id).select('id')
    : supabase.from('announcements').insert(payload).select('id');
  const rows = unwrap(await query) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
  requestDispatch();
  return rows[0].id;
}

export async function deleteAnnouncement(id: string) {
  const rows = unwrap(await supabase.from('announcements').delete().eq('id', id).select('id')) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
}
