import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { appUrl } from '@/config';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Feedback';
import { AuthLayout } from './AuthLayout';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl('reimposta-password') });
    setLoading(false);
    if (error) setError(errorMessage(error));
    else setDone(true);
  }

  return (
    <AuthLayout
      title="Recupera la password"
      subtitle="Ti invieremo un link per impostarne una nuova."
      footer={
        <Link to="/accedi" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
          Torna all'accesso
        </Link>
      }
    >
      {done ? (
        <Alert tone="success" title="Richiesta inviata">
          Se esiste un account con questa email, riceverai a breve un link per reimpostare la password. Controlla anche lo spam.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label="Email">
            {(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <Button type="submit" className="w-full" loading={loading} disabled={!email.includes('@')}>
            Invia link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
