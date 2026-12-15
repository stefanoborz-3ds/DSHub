import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { addDays, dayKey, romeToDate, timeKey, type DayKey } from '@/lib/dates';
import type { Announcement, Assignment, CalendarCategory, ClassEvent, SubjectRef } from '@/types/db';
import { ASSIGNMENT_SELECT } from './assignments';
import { EVENT_SELECT } from './events';
import { unwrap } from './client';

export interface CalendarItem {
  key: string;
  id: string;
  type: 'assignment' | 'event' | 'announcement';
  category: CalendarCategory;
  title: string;
  day: DayKey;
  /** 'HH:mm' oppure null per gli elementi di tutta la giornata */
  time: string | null;
  href: string;
  subject: SubjectRef | null;
  highPriority: boolean;
  /** Evento su più giorni: "giorno 2 di 3" */
  span?: { index: number; total: number };
}

const MAX_SPAN_DAYS = 31;

/** Trasforma i dati del database negli elementi del calendario, giorno per giorno. */
export function buildCalendarItems(
  assignments: Assignment[],
  events: ClassEvent[],
  announcements: Pick<Announcement, 'id' | 'title' | 'event_date' | 'priority'>[],
  from: DayKey,
  to: DayKey,
): CalendarItem[] {
  const items: CalendarItem[] = [];
  for (const a of assignments) {
    const day = dayKey(a.due_at);
    if (day < from || day > to) continue;
    items.push({
      key: `a-${a.id}`,
      id: a.id,
      type: 'assignment',
      category: a.kind,
      title: a.title,
      day,
      time: a.all_day ? null : timeKey(a.due_at),
      href: `/compiti/${a.id}`,
      subject: a.subject ?? null,
      highPriority: a.priority === 'high',
    });
  }
  for (const e of events) {
    const startDay = dayKey(e.starts_at);
    const endDay = e.ends_at ? dayKey(e.ends_at) : startDay;
    const days: DayKey[] = [];
    for (let d = startDay; d <= endDay && days.length < MAX_SPAN_DAYS; d = addDays(d, 1)) days.push(d);
    days.forEach((day, index) => {
      if (day < from || day > to) return;
      items.push({
        key: `e-${e.id}-${day}`,
        id: e.id,
        type: 'event',
        category: e.kind,
        title: e.title,
        day,
        time: e.all_day || index > 0 ? null : timeKey(e.starts_at),
        href: `/eventi/${e.id}`,
        subject: e.subject ?? null,
        highPriority: e.priority === 'high',
        span: days.length > 1 ? { index: index + 1, total: days.length } : undefined,
      });
    });
  }
  for (const n of announcements) {
    if (!n.event_date || n.event_date < from || n.event_date > to) continue;
    items.push({
      key: `n-${n.id}`,
      id: n.id,
      type: 'announcement',
      category: 'announcement',
      title: n.title,
      day: n.event_date,
      time: null,
      href: `/comunicazioni/${n.id}`,
      subject: null,
      highPriority: n.priority !== 'normal',
    });
  }
  return items.sort((x, y) => (x.day + (x.time ?? '00:00')).localeCompare(y.day + (y.time ?? '00:00')) || x.title.localeCompare(y.title));
}

/** Elementi del calendario tra due giorni (inclusi). */
export function useCalendarItems(from: DayKey, to: DayKey) {
  return useQuery({
    queryKey: ['calendar', from, to],
    queryFn: async () => {
      const start = romeToDate(from).toISOString();
      const end = romeToDate(addDays(to, 1)).toISOString();
      const [assignments, events, announcements] = await Promise.all([
        supabase.from('assignments').select(ASSIGNMENT_SELECT).gte('due_at', start).lt('due_at', end).order('due_at').limit(1000),
        supabase
          .from('events')
          .select(EVENT_SELECT)
          .lt('starts_at', end)
          .or(`ends_at.gte.${start},and(ends_at.is.null,starts_at.gte.${start})`)
          .order('starts_at')
          .limit(1000),
        supabase
          .from('announcements')
          .select('id, title, event_date, priority')
          .gte('event_date', from)
          .lte('event_date', to)
          .limit(500),
      ]);
      return buildCalendarItems(
        unwrap(assignments) as Assignment[],
        unwrap(events) as ClassEvent[],
        unwrap(announcements) as Announcement[],
        from,
        to,
      );
    },
    placeholderData: (prev) => prev,
  });
}
