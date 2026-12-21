import { json } from '../_shared/cors.ts';
import { serviceClient } from '../_shared/auth.ts';
import { buildCalendar, buildJsonFeed, type FeedItem } from '../_shared/ics.ts';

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
