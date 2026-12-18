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
import { corsHeaders, json } from '../_shared/cors.ts';
import { getCaller, serviceClient } from '../_shared/auth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Metodo non consentito' }, 405);

  const admin = serviceClient();
  const caller = await getCaller(req, admin);
  if (!caller || caller.status !== 'approved' || caller.role !== 'admin') {
    return json({ error: 'Operazione riservata agli amministratori' }, 403);
  }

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
