// Versione in un solo file di supabase/functions/admin-users, da incollare nell'editor delle Edge Functions della dashboard Supabase.
// Generata con: node scripts/bundle-edge-function.mjs admin-users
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

/**
 * Edge Function: admin-users
 * ---------------------------------------------------------------------------
 * Operazioni sugli account che richiedono la chiave service_role e che quindi
 * NON possono essere eseguite dal browser:
 *   - sync_ban:     allinea il blocco di Supabase Auth allo stato del profilo
 *                   (sospeso => sessioni non più rinnovabili; riattivato => sblocco)
 *   - delete_user:  elimina definitivamente un account (e a cascata i suoi dati personali)
 *
 * Consentito SOLO agli amministratori approvati (verificato lato server).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Metodo non consentito' }, 405);

  const admin = serviceClient();
  // Verifica del chiamante, con il motivo del rifiuto (nessun dato sensibile) per facilitare la diagnosi
  const denied = (why: string) => json({ error: `Operazione riservata agli amministratori (${why})` }, 403);
  const header = req.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return denied('accesso non trasmesso: esci e rientra');
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return denied(`sessione non valida: ${authError?.message ?? 'utente assente'}`);
  const { data: me, error: meError } = await admin
    .from('profiles')
    .select('id, role, status')
    .eq('id', auth.user.id)
    .maybeSingle();
  if (meError || !me) return denied(`profilo non leggibile: ${meError?.message ?? 'non trovato'}`);
  if (me.status !== 'approved' || me.role !== 'admin') return denied(`ruolo ${me.role}, stato ${me.status}`);
  const caller = me as { id: string };

  let body: { action?: string; user_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Richiesta non valida' }, 400);
  }
  const userId = body.user_id ?? '';
  if (!UUID_RE.test(userId)) return json({ error: 'Utente non valido' }, 400);
  if (userId === caller.id) return json({ error: 'Non puoi eseguire questa operazione sul tuo account' }, 400);

  const { data: target } = await admin
    .from('profiles')
    .select('id, full_name, role, status')
    .eq('id', userId)
    .maybeSingle();
  if (!target) return json({ error: 'Utente non trovato' }, 404);

  const audit = (action: string, summary: string) =>
    admin.from('audit_logs').insert({
      actor_id: caller.id,
      action,
      entity_type: 'profile',
      entity_id: userId,
      summary,
    });

  switch (body.action) {
    case 'sync_ban': {
      const banned = target.status === 'suspended' || target.status === 'rejected';
      const { error } = await admin.auth.admin.updateUserById(userId, {
        ban_duration: banned ? '876000h' : 'none',
      });
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true, banned });
    }
    case 'delete_user': {
      if (target.role === 'admin') {
        return json({ error: 'Rimuovi prima il ruolo di amministratore' }, 400);
      }
      // Rimuove la foto profilo dallo storage (non è collegata da foreign key)
      const { data: prof } = await admin.from('profiles').select('avatar_path').eq('id', userId).maybeSingle();
      if (prof?.avatar_path) await admin.storage.from('avatars').remove([prof.avatar_path]);
      // I contenuti creati restano (autore impostato a NULL dalle foreign key)
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) return json({ error: error.message }, 500);
      await audit('delete_user', `Account eliminato: ${target.full_name}`);
      return json({ ok: true });
    }
    default:
      return json({ error: 'Azione non supportata' }, 400);
  }
});
