import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Feedback';
import { AuthLayout } from './AuthLayout';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) {
      setError(errorMessage(error));
      return;
    }
    navigate(from, { replace: true });
  }

  return (
    <AuthLayout
      title="Accedi"
      subtitle="L'agenda condivisa della tua classe"
      footer={
        <>
          Non hai un account?{' '}
          <Link to="/registrati" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
            Registrati
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Email">
          {(p) => <Input {...p} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="Password">
          {(p) => (
            <Input {...p} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        <div className="flex justify-end">
          <Link to="/password-dimenticata" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
            Password dimenticata?
          </Link>
        </div>
        <Button type="submit" className="w-full" loading={loading} disabled={!email || !password}>
          Accedi
        </Button>
      </form>
    </AuthLayout>
  );
}
