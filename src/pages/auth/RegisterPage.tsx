import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { MailCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { errorMessage, technicalDetail } from '@/lib/errors';
import { fieldErrors, registerSchema } from '@/lib/validation';
import { appUrl } from '@/config';
import { useClassSettings } from '@/api/settings';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, Input } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Feedback';
import { AuthLayout } from './AuthLayout';

export function RegisterPage() {
  const { data: settings } = useClassSettings();
  const [values, setValues] = useState({ full_name: '', email: '', password: '', confirm: '', privacy: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const set = <K extends keyof typeof values>(k: K, v: (typeof values)[K]) => setValues((s) => ({ ...s, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setServerError(null);
    const parsed = registerSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        // Solo il nome: ruolo e stato sono decisi dal database (studente, in attesa)
        data: { full_name: parsed.data.full_name },
        emailRedirectTo: appUrl('auth/callback'),
      },
    });
    setLoading(false);
    if (error) {
      const detail = technicalDetail(error);
      setServerError(detail ? `${errorMessage(error)} (Dettaglio: ${detail})` : errorMessage(error));
      return;
    }
    // Se Supabase non richiede la conferma email la sessione è già attiva: l'app passa da sola alla schermata di attesa
    if (data.session) return;
    setSentTo(parsed.data.email);
  }

  if (sentTo) {
    return (
      <AuthLayout title="Controlla la tua email">
        <div className="space-y-4 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10">
            <MailCheck className="size-6" aria-hidden />
          </span>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            Abbiamo inviato un link di conferma a <strong className="text-zinc-900 dark:text-white">{sentTo}</strong>. Aprilo per
            verificare l'indirizzo: poi un rappresentante di classe approverà la tua registrazione.
          </p>
          <p className="text-xs text-zinc-500">Non trovi l'email? Controlla anche nella cartella spam.</p>
          <Link to="/accedi" className="inline-block text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
            Torna all'accesso
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Crea il tuo account"
      subtitle="Dopo la verifica dell'email, un rappresentante approverà l'accesso."
      footer={
        <>
          Hai già un account?{' '}
          <Link to="/accedi" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
            Accedi
          </Link>
        </>
      }
    >
      {settings && !settings.registrations_open ? (
        <Alert tone="warning" title="Registrazioni chiuse">
          Al momento non è possibile creare nuovi account. Contatta un rappresentante di classe.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {serverError && <Alert tone="danger">{serverError}</Alert>}
          <Field label="Nome e cognome" error={errors.full_name} required>
            {(p) => <Input {...p} autoComplete="name" value={values.full_name} onChange={(e) => set('full_name', e.target.value)} />}
          </Field>
          <Field label="Email" error={errors.email} required>
            {(p) => <Input {...p} type="email" autoComplete="email" value={values.email} onChange={(e) => set('email', e.target.value)} />}
          </Field>
          <Field label="Password" error={errors.password} hint="Almeno 8 caratteri, con lettere e numeri" required>
            {(p) => (
              <Input {...p} type="password" autoComplete="new-password" value={values.password} onChange={(e) => set('password', e.target.value)} />
            )}
          </Field>
          <Field label="Conferma password" error={errors.confirm} required>
            {(p) => (
              <Input {...p} type="password" autoComplete="new-password" value={values.confirm} onChange={(e) => set('confirm', e.target.value)} />
            )}
          </Field>
          <div>
            <Checkbox
              checked={values.privacy}
              onChange={(v) => set('privacy', v)}
              label="Faccio parte di questa classe e accetto che nome ed email siano visibili ai rappresentanti."
            />
            {errors.privacy && <p className="mt-1 text-xs font-medium text-red-600">{errors.privacy}</p>}
          </div>
          <Button type="submit" className="w-full" loading={loading}>
            Registrati
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
