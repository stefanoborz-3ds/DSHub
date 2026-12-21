export type FeedKind = 'homework' | 'test' | 'oral' | 'event' | 'deadline' | 'announcement';

export interface FeedItem {
  uid: string;
  kind: FeedKind;
  title: string;
  description: string;
  start: string;
  end: string | null;
  allDay: boolean;
  location?: string | null;
  url?: string | null;
  updated?: string | null;
}

export const KIND_LABELS: Record<FeedKind, string> = {
  homework: 'Compito',
  test: 'Verifica',
  oral: 'Interrogazione',
  event: 'Evento',
  deadline: 'Scadenza',
  announcement: 'Comunicazione',
};

const ROME = 'Europe/Rome';
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: ROME, year: 'numeric', month: '2-digit', day: '2-digit' });

export function romeDay(iso: string): string {
  return dayFormatter.format(new Date(iso));
}

function addDay(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
      limit = 74;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

function eventLines(item: FeedItem, now: Date): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${item.uid}`, `DTSTAMP:${utcStamp(item.updated ? new Date(item.updated) : now)}`];
  if (item.allDay) {
    const startDay = romeDay(item.start);
    const endDay = item.end ? romeDay(item.end) : startDay;
    lines.push(`DTSTART;VALUE=DATE:${startDay.replace(/-/g, '')}`);
    lines.push(`DTEND;VALUE=DATE:${addDay(endDay < startDay ? startDay : endDay, 1).replace(/-/g, '')}`);
  } else {
    const start = new Date(item.start);
    const end = item.end ? new Date(item.end) : new Date(start.getTime() + 60 * 60 * 1000);
    lines.push(`DTSTART:${utcStamp(start)}`);
    lines.push(`DTEND:${utcStamp(end)}`);
  }
  lines.push(`SUMMARY:${escapeText(`${KIND_LABELS[item.kind]}: ${item.title}`)}`);
  if (item.description) lines.push(`DESCRIPTION:${escapeText(item.description.slice(0, 2000))}`);
  if (item.location) lines.push(`LOCATION:${escapeText(item.location)}`);
  if (item.url) lines.push(`URL:${item.url}`);
  lines.push(`CATEGORIES:${escapeText(KIND_LABELS[item.kind])}`);
  if (item.updated) lines.push(`LAST-MODIFIED:${utcStamp(new Date(item.updated))}`);
  lines.push('END:VEVENT');
  return lines;
}

export function buildCalendar(items: FeedItem[], name: string, now: Date = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DSHub//Agenda di classe//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
    `X-WR-TIMEZONE:${ROME}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...items.flatMap((item) => eventLines(item, now)),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function buildJsonFeed(items: FeedItem[], name: string) {
  return {
    name,
    timezone: ROME,
    items: items.map((i) => ({
      id: i.uid,
      type: i.kind,
      type_label: KIND_LABELS[i.kind],
      title: i.title,
      description: i.description,
      start: i.start,
      end: i.end,
      all_day: i.allDay,
      location: i.location ?? null,
      url: i.url ?? null,
      updated: i.updated ?? null,
    })),
  };
}
