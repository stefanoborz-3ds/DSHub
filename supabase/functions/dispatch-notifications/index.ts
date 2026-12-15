/**
 * Edge Function: dispatch-notifications
 * ---------------------------------------------------------------------------
 * Invia le notifiche in coda (tabella public.notifications) tramite:
 *   - Web Push (standard VAPID) a tutti i dispositivi registrati dell'utente
 *   - Email (Resend o Brevo), se configurate dall'amministratore
 *
 * Invocazione:
 *   - da pg_cron ogni minuto, con intestazione x-dispatch-secret (vedi supabase/setup/02_cron.sql)
 *   - dal frontend subito dopo la pubblicazione di un contenuto, con il JWT di un
 *     utente approvato: elabora solo la coda (operazione idempotente e sicura).
 *
 * Stato registrato: 'sent' = ACCETTATA dal servizio push/email. La consegna sul
 * dispositivo non è verificabile e l'app non la dichiara mai.
 *
 * Secrets richiesti (supabase secrets set ...):
 *   DISPATCH_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, APP_URL
 *   facoltativi: EMAIL_PROVIDER, EMAIL_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME, ALLOWED_ORIGIN
 */
import webpush from 'npm:web-push@3.6.7';
import { corsHeaders, json } from '../_shared/cors.ts';
import { getCaller, safeEqual, serviceClient } from '../_shared/auth.ts';
import { emailConfigured, renderEmail, sendEmail } from '../_shared/email.ts';

const DISPATCH_SECRET = Deno.env.get('DISPATCH_SECRET') ?? '';
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? '';
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/+$/, '');
const MAX_PUSH_ATTEMPTS = 3;

const pushConfigured = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT);
if (pushConfigured) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

interface QueuedNotification {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  url: string | null;
  priority: 'normal' | 'high' | 'urgent';
  push_status: string;
  email_status: string;
  push_attempts: number;
}

interface Subscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count: number;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Metodo non consentito' }, 405);

  const admin = serviceClient();

  // --- Autorizzazione ------------------------------------------------------
  const secret = req.headers.get('x-dispatch-secret') ?? '';
  const fromCron = Boolean(DISPATCH_SECRET) && safeEqual(secret, DISPATCH_SECRET);
  if (!fromCron) {
    const caller = await getCaller(req, admin);
    if (!caller || caller.status !== 'approved') return json({ error: 'Non autorizzato' }, 401);
  }

  try {
    if (fromCron) {
      const { error } = await admin.rpc('generate_reminders');
      if (error) console.error('generate_reminders', error.message);
    }

    const { data, error } = await admin.rpc('claim_deliveries', { p_limit: 200 });
    if (error) throw new Error(error.message);
    const queue = (data ?? []) as QueuedNotification[];
    if (queue.length === 0) return json({ processed: 0 });

    const userIds = [...new Set(queue.map((n) => n.user_id))];
    const [{ data: subsData }, { data: profilesData }] = await Promise.all([
      admin.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, failure_count').in('user_id', userIds),
      admin.from('profiles').select('id, email, status').in('id', userIds),
    ]);
    const subsByUser = new Map<string, Subscription[]>();
    for (const s of (subsData ?? []) as Subscription[]) {
      subsByUser.set(s.user_id, [...(subsByUser.get(s.user_id) ?? []), s]);
    }
    const emailByUser = new Map<string, string>();
    const activeUsers = new Set<string>();
    for (const p of (profilesData ?? []) as { id: string; email: string; status: string }[]) {
      emailByUser.set(p.id, p.email);
      // Solo account approvati, tranne le notifiche sull'esito dell'account
      if (p.status === 'approved') activeUsers.add(p.id);
    }

    const stats = { push_sent: 0, push_failed: 0, push_skipped: 0, email_sent: 0, email_failed: 0, email_skipped: 0 };
    const deadSubscriptions = new Set<string>();

    for (const n of queue) {
      const update: Record<string, unknown> = { locked_until: null };
      const allowed = activeUsers.has(n.user_id) || n.kind === 'account_status';

      // --- Push ------------------------------------------------------------
      if (n.push_status === 'queued') {
        const subs = (subsByUser.get(n.user_id) ?? []).filter((s) => !deadSubscriptions.has(s.id));
        if (!allowed) {
          Object.assign(update, { push_status: 'skipped', push_error: 'Account non attivo' });
          stats.push_skipped++;
        } else if (!pushConfigured) {
          Object.assign(update, { push_status: 'skipped', push_error: 'Notifiche push non configurate sul server' });
          stats.push_skipped++;
        } else if (subs.length === 0) {
          Object.assign(update, { push_status: 'skipped', push_error: 'Nessun dispositivo registrato' });
          stats.push_skipped++;
        } else {
          const payload = JSON.stringify({
            id: n.id,
            title: n.title,
            body: n.body,
            url: n.url ?? '/notifiche',
            priority: n.priority,
            kind: n.kind,
          });
          let accepted = 0;
          const errors: string[] = [];
          await Promise.all(
            subs.map(async (s) => {
              try {
                await webpush.sendNotification(
                  { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
                  payload,
                  { TTL: n.priority === 'urgent' ? 86400 : 43200, urgency: n.priority === 'urgent' ? 'high' : 'normal' },
                );
                accepted++;
                await admin.from('push_subscriptions')
                  .update({ last_used_at: new Date().toISOString(), failure_count: 0 }).eq('id', s.id);
              } catch (err) {
                const status = (err as { statusCode?: number }).statusCode;
                if (status === 404 || status === 410) {
                  // Sottoscrizione scaduta o revocata dal browser: la rimuoviamo
                  deadSubscriptions.add(s.id);
                  await admin.from('push_subscriptions').delete().eq('id', s.id);
                } else {
                  errors.push(`${status ?? 'errore'}: ${(err as Error).message}`.slice(0, 200));
                  await admin.from('push_subscriptions').update({ failure_count: s.failure_count + 1 }).eq('id', s.id);
                }
              }
            }),
          );
          if (accepted > 0) {
            Object.assign(update, { push_status: 'sent', push_sent_at: new Date().toISOString(), push_error: null });
            stats.push_sent++;
          } else if (errors.length === 0) {
            Object.assign(update, { push_status: 'skipped', push_error: 'Nessun dispositivo valido' });
            stats.push_skipped++;
          } else {
            const attempts = n.push_attempts + 1;
            const retry = attempts < MAX_PUSH_ATTEMPTS;
            Object.assign(update, {
              push_attempts: attempts,
              push_status: retry ? 'queued' : 'failed',
              push_error: errors.join(' | ').slice(0, 500),
              ...(retry ? { deliver_after: new Date(Date.now() + attempts * 120_000).toISOString() } : {}),
            });
            if (!retry) stats.push_failed++;
          }
        }
      }

      // --- Email -----------------------------------------------------------
      if (n.email_status === 'queued') {
        const to = emailByUser.get(n.user_id);
        if (!allowed || !to) {
          Object.assign(update, { email_status: 'skipped', email_error: 'Destinatario non valido' });
          stats.email_skipped++;
        } else if (!emailConfigured) {
          Object.assign(update, { email_status: 'skipped', email_error: 'Provider email non configurato' });
          stats.email_skipped++;
        } else {
          try {
            const link = APP_URL ? `${APP_URL}${n.url ?? '/'}` : null;
            const subject = n.priority === 'urgent' ? `[URGENTE] ${n.title}` : n.title;
            await sendEmail(to, subject, renderEmail(n.title, n.body, link, n.priority === 'urgent'),
              `${n.title}\n\n${n.body}${link ? `\n\n${link}` : ''}`);
            Object.assign(update, { email_status: 'sent', email_sent_at: new Date().toISOString(), email_error: null });
            stats.email_sent++;
          } catch (err) {
            Object.assign(update, { email_status: 'failed', email_error: (err as Error).message.slice(0, 500) });
            stats.email_failed++;
          }
        }
      }

      const { error: updError } = await admin.from('notifications').update(update).eq('id', n.id);
      if (updError) console.error('update notification', n.id, updError.message);
    }

    return json({ processed: queue.length, ...stats });
  } catch (err) {
    console.error(err);
    return json({ error: (err as Error).message }, 500);
  }
});
