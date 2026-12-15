/**
 * Invio email tramite provider con piano gratuito:
 *  - Resend  (EMAIL_PROVIDER=resend): richiede un dominio verificato.
 *  - Brevo   (EMAIL_PROVIDER=brevo):  consente un mittente singolo verificato.
 * Se il provider non è configurato, le email vengono marcate come "skipped".
 */
const PROVIDER = (Deno.env.get('EMAIL_PROVIDER') ?? '').toLowerCase();
const API_KEY = Deno.env.get('EMAIL_API_KEY') ?? '';
const FROM = Deno.env.get('EMAIL_FROM') ?? '';
const FROM_NAME = Deno.env.get('EMAIL_FROM_NAME') ?? 'Agenda di Classe';

export const emailConfigured = Boolean(PROVIDER && API_KEY && FROM);

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function renderEmail(title: string, body: string, link: string | null, urgent: boolean): string {
  const color = urgent ? '#dc2626' : '#4f46e5';
  return `<!doctype html><html lang="it"><body style="margin:0;background:#f4f4f5;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table width="100%" style="max-width:520px;background:#fff;border-radius:12px;border:1px solid #e4e4e7" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 24px 8px"><div style="font-size:12px;color:${color};font-weight:600;text-transform:uppercase;letter-spacing:.04em">${escapeHtml(FROM_NAME)}${urgent ? ' · Urgente' : ''}</div>
<h1 style="font-size:18px;color:#18181b;margin:8px 0 0">${escapeHtml(title)}</h1></td></tr>
<tr><td style="padding:8px 24px 16px;color:#3f3f46;font-size:15px;line-height:1.5">${escapeHtml(body).replace(/\n/g, '<br>')}</td></tr>
${link ? `<tr><td style="padding:0 24px 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;font-size:14px">Apri nell'app</a></td></tr>` : ''}
<tr><td style="padding:16px 24px;border-top:1px solid #f4f4f5;color:#71717a;font-size:12px">Ricevi questa email perché hai attivato le notifiche email. Puoi disattivarle da Profilo → Notifiche.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendEmail(to: string, subject: string, html: string, text: string): Promise<void> {
  if (!emailConfigured) throw new Error('Provider email non configurato');
  let res: Response;
  if (PROVIDER === 'resend') {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `${FROM_NAME} <${FROM}>`, to: [to], subject, html, text }),
    });
  } else if (PROVIDER === 'brevo') {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: FROM, name: FROM_NAME },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });
  } else {
    throw new Error(`Provider email sconosciuto: ${PROVIDER}`);
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Errore provider email (${res.status}): ${detail}`);
  }
}
