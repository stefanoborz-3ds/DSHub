import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { AccountStatus, AuditLog, MemberRow, Role } from '@/types/db';
import { unwrap } from './client';

export function useMembers(enabled = true) {
  return useQuery({
    queryKey: ['members'],
    enabled,
    queryFn: async () => unwrap(await supabase.rpc('admin_list_members')) as MemberRow[],
  });
}

export async function approveUser(id: string) {
  unwrap(await supabase.rpc('approve_user', { p_user: id }));
}

export async function rejectUser(id: string, reason: string) {
  unwrap(await supabase.rpc('reject_user', { p_user: id, p_reason: reason || null }));
}

export async function setUserRole(id: string, role: Role) {
  unwrap(await supabase.rpc('set_user_role', { p_user: id, p_role: role }));
}

export async function setUserStatus(id: string, status: Extract<AccountStatus, 'approved' | 'suspended'>, reason?: string) {
  unwrap(await supabase.rpc('set_user_status', { p_user: id, p_status: status, p_reason: reason || null }));
}

async function invokeAdmin(action: 'sync_ban' | 'delete_user', userId: string) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body: { action, user_id: userId } });
  if (error) {
    // Messaggio restituito dalla funzione, se presente
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      const body = await ctx.json().catch(() => null);
      if (body?.error) throw new Error(body.error);
    }
    throw error;
  }
  return data;
}

/** Revoca/ripristina le sessioni in Supabase Auth in base allo stato del profilo. */
export const syncBan = (userId: string) => invokeAdmin('sync_ban', userId);
export const deleteUser = (userId: string) => invokeAdmin('delete_user', userId);

const PAGE = 50;

export function useAuditLogs() {
  return useInfiniteQuery({
    queryKey: ['audit-logs'],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      unwrap(
        await supabase
          .from('audit_logs')
          .select('*, actor:profiles!audit_logs_actor_id_fkey(full_name)')
          .order('created_at', { ascending: false })
          .range(pageParam, pageParam + PAGE - 1),
      ) as AuditLog[],
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
  });
}
