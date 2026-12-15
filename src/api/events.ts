import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { romeToDate } from '@/lib/dates';
import type { EventInput } from '@/lib/validation';
import type { ClassEvent } from '@/types/db';
import { requestDispatch, unwrap } from './client';

export const EVENT_SELECT =
  '*, subject:subjects(id, name, color), author:profiles!events_created_by_fkey(full_name), editor:profiles!events_updated_by_fkey(full_name)';

export function useEvents(filter: { from?: string; to?: string; limit?: number } = {}) {
  return useQuery({
    queryKey: ['events', filter],
    queryFn: async () => {
      let q = supabase.from('events').select(EVENT_SELECT).order('starts_at');
      // Eventi che si sovrappongono all'intervallo
      if (filter.to) q = q.lt('starts_at', filter.to);
      if (filter.from) q = q.or(`ends_at.gte.${filter.from},and(ends_at.is.null,starts_at.gte.${filter.from})`);
      q = q.limit(filter.limit ?? 300);
      return unwrap(await q) as ClassEvent[];
    },
  });
}

export function useEvent(id: string | undefined) {
  return useQuery({
    queryKey: ['event', id],
    enabled: Boolean(id),
    queryFn: async () => unwrap(await supabase.from('events').select(EVENT_SELECT).eq('id', id!).maybeSingle()) as ClassEvent | null,
  });
}

export function eventPayload(input: EventInput) {
  const allDay = !input.start_time;
  const starts = romeToDate(input.start_date, input.start_time || '00:00');
  let ends: Date | null = null;
  if (input.end_date) {
    ends = romeToDate(input.end_date, input.end_time || (allDay ? '23:59' : input.start_time || '23:59'));
  } else if (input.end_time) {
    ends = romeToDate(input.start_date, input.end_time);
  }
  return {
    kind: input.kind,
    title: input.title.trim(),
    description: input.description.trim(),
    subject_id: input.subject_id,
    starts_at: starts.toISOString(),
    ends_at: ends ? ends.toISOString() : null,
    all_day: allDay,
    location: input.location.trim() || null,
    priority: input.priority,
  };
}

export async function saveEvent(input: EventInput, id?: string): Promise<string> {
  const payload = eventPayload(input);
  const query = id
    ? supabase.from('events').update(payload).eq('id', id).select('id')
    : supabase.from('events').insert(payload).select('id');
  const rows = unwrap(await query) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
  requestDispatch();
  return rows[0].id;
}

export async function deleteEvent(id: string) {
  const rows = unwrap(await supabase.from('events').delete().eq('id', id).select('id')) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
  requestDispatch();
}
