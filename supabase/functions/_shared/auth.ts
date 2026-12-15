import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

/** Client con privilegi di servizio: usato SOLO lato server, mai esposto. */
export function serviceClient(): SupabaseClient {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error('Variabili SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY mancanti');
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface Caller {
  id: string;
  role: 'student' | 'representative' | 'admin';
  status: string;
}

/** Verifica il JWT dell'utente e restituisce il suo profilo (o null). */
export async function getCaller(req: Request, admin: SupabaseClient): Promise<Caller | null> {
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
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}
