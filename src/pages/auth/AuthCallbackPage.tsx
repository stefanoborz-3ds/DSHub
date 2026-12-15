import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router';
import { CircleCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Alert } from '@/components/ui/Feedback';
import { FullScreenLoader } from '@/components/RouteGuards';
import { AuthLayout } from './AuthLayout';

/**
 * Destinazione dei link email di Supabase (verifica indirizzo).
 * supabase-js scambia automaticamente il ?code= con una sessione (PKCE).
 * Se il link viene aperto su un altro dispositivo lo scambio non è possibile,
 * ma l'email risulta comunque verificata: basta accedere.
 */
export function AuthCallbackPage() {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const error = params.get('error_description') ?? hash.get('error_description');

  useEffect(() => {
    if (!initializing && session) navigate('/', { replace: true });
  }, [initializing, session, navigate]);

  if (initializing || session) return <FullScreenLoader />;

  return (
    <AuthLayout title={error ? 'Verifica non riuscita' : 'Email verificata'}>
      {error ? (
        <Alert tone="danger">
          {decodeURIComponent(error.replace(/\+/g, ' '))}. Il link potrebbe essere scaduto: prova ad accedere oppure registrati di nuovo.
        </Alert>
      ) : (
        <div className="space-y-3 text-center">
          <CircleCheck className="mx-auto size-10 text-emerald-500" aria-hidden />
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            Il tuo indirizzo è stato confermato. Accedi per controllare lo stato della tua registrazione.
          </p>
        </div>
      )}
      <Link to="/accedi" className="mt-5 block text-center text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
        Vai all'accesso
      </Link>
    </AuthLayout>
  );
}
