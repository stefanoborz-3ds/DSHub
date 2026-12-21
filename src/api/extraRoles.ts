import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { ExtraRole, ExtraRoleGrant } from '@/types/db';
import { unwrap } from './client';

export function useExtraRoles() {
  return useQuery({
    queryKey: ['extra-roles'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('extra_roles').select('user_id, role')) as ExtraRoleGrant[];
      const map = new Map<string, ExtraRole[]>();
      for (const r of rows) map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.role]);
      return map;
    },
  });
}

export function useHasExtraRole(userId: string, role: ExtraRole): boolean {
  const { data } = useExtraRoles();
  return data?.get(userId)?.includes(role) ?? false;
}

export async function setExtraRole(userId: string, role: ExtraRole, granted: boolean) {
  unwrap(await supabase.rpc('set_extra_role', { p_user: userId, p_role: role, p_granted: granted }));
}
