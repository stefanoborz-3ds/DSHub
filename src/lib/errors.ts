/**
 * Traduce gli errori di Supabase/PostgreSQL/rete in messaggi comprensibili.
 * I messaggi generati dalle nostre funzioni SQL sono già in italiano.
 */
const RULES: Array<[RegExp, string]> = [
  [/invalid login credentials/i, 'Email o password non corretti.'],
  [/email not confirmed/i, 'Devi prima verificare la tua email: controlla la posta (anche lo spam).'],
  [/user already registered|already been registered/i, 'Esiste già un account con questa email.'],
  [/password should be at least (\d+)/i, 'La password è troppo corta.'],
  [/password.*(weak|pwned|leaked)/i, 'La password è troppo debole o compare in elenchi di password compromesse. Scegline un\'altra.'],
  [/new password should be different/i, 'La nuova password deve essere diversa da quella attuale.'],
  [/rate limit|too many requests|over_email_send_rate_limit|for security purposes, you can only request/i,
    'Troppi tentativi ravvicinati. Attendi qualche minuto e riprova.'],
  [/database error saving new user/i, 'Registrazione non riuscita: le iscrizioni potrebbero essere chiuse. Contatta un rappresentante.'],
  [/error sending (confirmation|recovery|magic ?link|email)|sending .*email|smtp/i,
    "Non è stato possibile inviare l'email di conferma: l'invio delle email non è configurato correttamente o il limite è stato raggiunto. Avvisa un amministratore."],
  [/signups? not allowed|signup is disabled/i, 'Le registrazioni sono disabilitate.'],
  [/user is banned|banned/i, 'Questo account è stato sospeso.'],
  [/jwt expired|invalid jwt|refresh token/i, 'La sessione è scaduta: accedi di nuovo.'],
  [/row-level security|permission denied|42501|permesso negato/i, 'Non hai i permessi per eseguire questa operazione.'],
  [/duplicate key|already exists|23505/i, 'Esiste già un elemento con questi dati.'],
  [/violates foreign key/i, 'Operazione non possibile: l\'elemento è collegato ad altri dati.'],
  [/violates check constraint/i, 'Alcuni dati non sono validi. Controlla i campi e riprova.'],
  [/payload too large|exceeded the maximum allowed size|entity too large|413/i, 'Il file è troppo grande.'],
  [/mime type .* is not supported|invalid_mime_type/i, 'Tipo di file non consentito.'],
  [/failed to fetch|networkerror|network request failed|load failed|fetch failed/i,
    'Impossibile contattare il server. Controlla la connessione e riprova.'],
];

/** Codici con cui le funzioni SQL dell'app sollevano messaggi già in italiano. */
const APP_ERROR_CODES = new Set(['P0001', '22023']);

export function errorMessage(error: unknown, fallback = 'Si è verificato un errore imprevisto. Riprova.'): string {
  if (!error) return fallback;
  const raw =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message: unknown }).message)
          : '';
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (!raw) return fallback;
  if (APP_ERROR_CODES.has(code)) return raw;
  for (const [re, msg] of RULES) if (re.test(raw)) return msg;
  return fallback;
}

/** Dettaglio tecnico (messaggio/codice originale) da mostrare dove serve a diagnosticare problemi di configurazione. */
export function technicalDetail(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const e = error as { message?: unknown; code?: unknown; status?: unknown };
  const parts = [e.status ? `HTTP ${String(e.status)}` : '', e.code ? String(e.code) : '', e.message ? String(e.message) : ''].filter(Boolean);
  return parts.join(' · ').slice(0, 240);
}
