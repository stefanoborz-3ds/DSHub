// Versione in un solo file di supabase/functions/calendar-feed, da incollare nell'editor delle Edge Functions della dashboard Supabase.
// Generata con: node scripts/bundle-edge-function.mjs calendar-feed
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

// Intestazioni CORS: le funzioni sono chiamate dal frontend su GitHub Pages.
// ALLOWED_ORIGIN (secret della funzione) restringe l'origine, es. https://utente.github.io
const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') ?? '*';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-dispatch-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

/** Client con privilegi di servizio: usato SOLO lato server, mai esposto. */
function serviceClient(): SupabaseClient {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error('Variabili SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY mancanti');
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface Caller {
  id: string;
  role: 'student' | 'representative' | 'admin';
  status: string;
}

/** Verifica il JWT dell'utente e restituisce il suo profilo (o null). */
async function getCaller(req: Request, admin: SupabaseClient): Promise<Caller | null> {
  const header = req.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: profile } = await admin
    .from('profiles')
    .select('id, role, status')
    .eq('id', data.user.id)
    .maybeSingle();
  return (profile as Caller | null) ?? null;
}

/** Confronto a tempo costante per i segreti. */
function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

type FeedKind = 'homework' | 'test' | 'oral' | 'event' | 'deadline' | 'announcement';

interface FeedItem {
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

const KIND_LABELS: Record<FeedKind, string> = {
  homework: 'Compito',
  test: 'Verifica',
  oral: 'Interrogazione',
  event: 'Evento',
  deadline: 'Scadenza',
  announcement: 'Comunicazione',
};

const ROME = 'Europe/Rome';
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: ROME, year: 'numeric', month: '2-digit', day: '2-digit' });

function romeDay(iso: string): string {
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

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function foldLine(line: string): string {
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

function buildCalendar(items: FeedItem[], name: string, now: Date = new Date()): string {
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

function buildJsonFeed(items: FeedItem[], name: string) {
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

const TOKEN_RE = /^[0-9a-f]{64}$/;
const PAST_DAYS = 60;
const LIMIT = 1000;

const textResponse = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return textResponse('Metodo non consentito', 405);

  const url = new URL(req.url);
  const token = url.searchParams.get('token') ?? '';
  if (!TOKEN_RE.test(token)) return textResponse('Collegamento non valido', 404);

  const admin = serviceClient();
  const { data: feed } = await admin.from('calendar_feeds').select('user_id').eq('token', token).maybeSingle();
  if (!feed) return textResponse('Collegamento non valido', 404);
  const { data: profile } = await admin.from('profiles').select('status').eq('id', feed.user_id).maybeSingle();
  if (!profile || profile.status !== 'approved') return textResponse('Collegamento non valido', 404);

  const { data: settings } = await admin.from('class_settings').select('app_name, class_name').eq('id', true).maybeSingle();
  const appUrl = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
  const link = (path: string) => (appUrl ? `${appUrl}${path}` : null);
  const since = new Date(Date.now() - PAST_DAYS * 86400000).toISOString();

  const [assignments, events, announcements] = await Promise.all([
    admin.from('assignments').select('id, kind, title, description, due_at, all_day, updated_at, subject:subjects(name)').gte('due_at', since).order('due_at').limit(LIMIT),
    admin.from('events').select('id, kind, title, description, starts_at, ends_at, all_day, location, updated_at').gte('starts_at', since).order('starts_at').limit(LIMIT),
    admin.from('announcements').select('id, title, body, event_date, updated_at').not('event_date', 'is', null).gte('event_date', since.slice(0, 10)).order('event_date').limit(LIMIT),
  ]);
  if (assignments.error || events.error || announcements.error) return textResponse('Errore nel recupero dei dati', 500);

  const items: FeedItem[] = [
    ...(assignments.data ?? []).map((a) => {
      const subject = (a.subject as { name?: string } | null)?.name;
      return {
        uid: `assignment-${a.id}@dshub`,
        kind: a.kind as FeedItem['kind'],
        title: a.title,
        description: [subject ? `Materia: ${subject}` : '', a.description].filter(Boolean).join('\n'),
        start: a.due_at,
        end: a.all_day ? null : new Date(new Date(a.due_at).getTime() + 30 * 60000).toISOString(),
        allDay: a.all_day,
        url: link(`/compiti/${a.id}`),
        updated: a.updated_at,
      };
    }),
    ...(events.data ?? []).map((e) => ({
      uid: `event-${e.id}@dshub`,
      kind: e.kind as FeedItem['kind'],
      title: e.title,
      description: e.description,
      start: e.starts_at,
      end: e.ends_at,
      allDay: e.all_day,
      location: e.location,
      url: link(`/eventi/${e.id}`),
      updated: e.updated_at,
    })),
    ...(announcements.data ?? []).map((n) => ({
      uid: `announcement-${n.id}@dshub`,
      kind: 'announcement' as const,
      title: n.title,
      description: n.body,
      start: `${n.event_date}T12:00:00Z`,
      end: null,
      allDay: true,
      url: link(`/comunicazioni/${n.id}`),
      updated: n.updated_at,
    })),
  ];

  const name = settings ? `${settings.app_name} · ${settings.class_name}` : 'Agenda di classe';
  const headers = { 'Cache-Control': 'private, max-age=300' };

  if (url.searchParams.get('format') === 'json') {
    return json(buildJsonFeed(items, name));
  }
  return new Response(req.method === 'HEAD' ? null : buildCalendar(items, name), {
    headers: { ...headers, 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="agenda.ics"' },
  });
});
