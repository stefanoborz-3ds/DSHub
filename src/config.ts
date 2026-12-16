/**
 * Configurazione pubblica del frontend (letta dalle variabili VITE_*).
 * Queste variabili finiscono nel bundle: non contengono segreti.
 */
/** Tiene solo l'origine (https://<ref>.supabase.co): toglie spazi, "/" finali e percorsi incollati per errore (es. /rest/v1/). */
export function normalizeSupabaseUrl(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  try {
    return new URL(value).origin;
  } catch {
    return value;
  }
}

export const config = {
  supabaseUrl: normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined),
  supabaseKey:
    (((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined) ?? '').trim(),
  vapidPublicKey: (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '',
  defaultAppName: (import.meta.env.VITE_APP_NAME as string | undefined) || 'Agenda di Classe',
  basePath: import.meta.env.BASE_URL as string,
};

export const isConfigured = Boolean(config.supabaseUrl && config.supabaseKey);

/** URL assoluto di una route dell'app (per i link nelle email di Supabase Auth). */
export function appUrl(path: string): string {
  const base = config.basePath.endsWith('/') ? config.basePath : `${config.basePath}/`;
  return `${window.location.origin}${base}${path.replace(/^\/+/, '')}`;
}
