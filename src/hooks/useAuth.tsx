import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types/db';

export const PROFILE_COLUMNS = 'id, full_name, role, status, email_verified, status_reason, status_changed_at, avatar_path, avatar_blocked, created_at, updated_at';

interface AuthState {
  session: Session | null;
  /** true finché Supabase non ha ripristinato la sessione salvata */
  initializing: boolean;
  profile: Profile | null;
  profileLoading: boolean;
  profileError: unknown;
  refreshProfile: () => Promise<unknown>;
  signOut: (everywhere?: boolean) => Promise<void>;
  /** Evento PASSWORD_RECOVERY ricevuto (link di recupero password) */
  recovery: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [recovery, setRecovery] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setInitializing(false);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      // Nessuna chiamata asincrona a Supabase qui dentro (raccomandazione della libreria)
      setSession(next);
      setInitializing(false);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') {
        setRecovery(false);
        queryClient.clear();
      }
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  const userId = session?.user.id;
  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId!).maybeSingle();
      if (error) throw error;
      return data as Profile | null;
    },
    // Mentre l'account è in attesa, controlla periodicamente l'approvazione
    refetchInterval: (q) => (q.state.data && q.state.data.status === 'pending' ? 20000 : false),
    staleTime: 60_000,
  });

  const value = useMemo<AuthState>(
    () => ({
      session,
      initializing,
      profile: profileQuery.data ?? null,
      profileLoading: Boolean(userId) && profileQuery.isPending,
      profileError: profileQuery.error,
      refreshProfile: () => profileQuery.refetch(),
      recovery,
      signOut: async (everywhere = false) => {
        await supabase.auth.signOut({ scope: everywhere ? 'global' : 'local' });
      },
    }),
    [session, initializing, profileQuery, userId, recovery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve essere usato dentro AuthProvider');
  return ctx;
}

/** Profilo dell'utente approvato (usare solo dentro le route protette). */
export function useProfile(): Profile {
  const { profile } = useAuth();
  if (!profile) throw new Error('Profilo non disponibile');
  return profile;
}
