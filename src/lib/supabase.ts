import { createClient } from '@supabase/supabase-js';
import { config } from '@/config';

/**
 * Client Supabase del browser. Usa solo la chiave PUBBLICA: ogni accesso ai dati
 * è autorizzato dalle policy RLS del database.
 * Flusso PKCE: i link email (verifica, recupero password) tornano con ?code=...
 * e funzionano anche con il routing di GitHub Pages.
 */
export const supabase = createClient(
  config.supabaseUrl || 'https://placeholder.invalid',
  config.supabaseKey || 'placeholder',
  {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'agenda-classe-auth',
    },
    realtime: { params: { eventsPerSecond: 10 } },
  },
);
