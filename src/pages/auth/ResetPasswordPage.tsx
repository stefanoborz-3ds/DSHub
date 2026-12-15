import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { passwordSchema } from '@/lib/validation';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Feedback';
import { FullScreenLoader } from '@/components/RouteGuards';
import { AuthLayout } from './AuthLayout';

export function ResetPasswordPage() {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (initializing) return <FullScreenLoader />;

  const urlError = new URLSearchParams(window.location.search).get('error_description');

  if (!session) {
    return (
      <AuthLayout title="Link non valido">
        <Alert tone="warning">
          {urlError ? decodeURIComponent(urlError) : 'Il link di recupero è scaduto o è già stato usato.'} Richiedine uno nuovo e
          aprilo dallo stesso browser in cui l'hai richiesto.
        </Alert>
        <Link to="/password-dimenticata" className="mt-4 block text-center text-sm font-medium text-brand-600 hover:underline">
          Richiedi un nuovo link
        </Link>
      </AuthLayout>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (password !== confirm) return setError('Le password non coincidono');
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) return setError(errorMessage(error));
    toast.success('Password aggiornata');
    navigate('/', { replace: true });
  }

  return (
    <AuthLayout title="Nuova password" subtitle="Scegli una password sicura che non usi altrove.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Nuova password" hint="Almeno 8 caratteri, con lettere e numeri">
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Field label="Conferma password">
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        </Field>
        <Button type="submit" className="w-full" loading={loading}>
          Salva password
        </Button>
      </form>
    </AuthLayout>
  );
}
