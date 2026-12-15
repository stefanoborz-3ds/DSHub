import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/hooks/useAuth';
import { can, type Permission } from '@/lib/permissions';
import { ErrorState } from '@/components/ui/Feedback';

export function FullScreenLoader() {
  return (
    <div className="boot-splash" role="status" aria-live="polite">
      <div className="boot-logo" />
      <p>Caricamento…</p>
    </div>
  );
}

/** Pagine per utenti non autenticati (login, registrazione). */
export function PublicOnly() {
  const { session, initializing } = useAuth();
  if (initializing) return <FullScreenLoader />;
  if (session) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function RequireSession() {
  const { session, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <FullScreenLoader />;
  if (!session) return <Navigate to="/accedi" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** Solo account APPROVATI accedono ai contenuti (il database lo impone comunque via RLS). */
export function RequireApproved() {
  const { profile, profileLoading, profileError, refreshProfile } = useAuth();
  if (profileLoading) return <FullScreenLoader />;
  if (profileError) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <ErrorState error={profileError} onRetry={() => refreshProfile()} />
      </div>
    );
  }
  if (!profile || profile.status !== 'approved') return <Navigate to="/attesa" replace />;
  return <Outlet />;
}

export function RequirePermission({ permission, children }: { permission: Permission; children?: ReactNode }) {
  const { profile } = useAuth();
  if (!can(profile, permission)) return <Navigate to="/" replace />;
  return children ?? <Outlet />;
}
