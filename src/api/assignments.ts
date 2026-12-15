import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { romeToDate } from '@/lib/dates';
import type { AssignmentInput } from '@/lib/validation';
import type { Assignment } from '@/types/db';
import { requestDispatch, unwrap } from './client';

export const ASSIGNMENT_SELECT =
  '*, subject:subjects(id, name, color), author:profiles!assignments_created_by_fkey(full_name), editor:profiles!assignments_updated_by_fkey(full_name)';

interface AssignmentFilter {
  from?: string; // ISO
  to?: string; // ISO
  ascending?: boolean;
  limit?: number;
}

export function useAssignments(filter: AssignmentFilter = {}) {
  return useQuery({
    queryKey: ['assignments', filter],
    queryFn: async () => {
      let q = supabase.from('assignments').select(ASSIGNMENT_SELECT).order('due_at', { ascending: filter.ascending ?? true });
      if (filter.from) q = q.gte('due_at', filter.from);
      if (filter.to) q = q.lt('due_at', filter.to);
      q = q.limit(filter.limit ?? 300);
      return unwrap(await q) as Assignment[];
    },
  });
}

export function useAssignment(id: string | undefined) {
  return useQuery({
    queryKey: ['assignment', id],
    enabled: Boolean(id),
    queryFn: async () => unwrap(await supabase.from('assignments').select(ASSIGNMENT_SELECT).eq('id', id!).maybeSingle()) as Assignment | null,
  });
}

/** Insieme degli id dei compiti completati DALL'UTENTE CORRENTE (RLS). */
export function useCompletions() {
  return useQuery({
    queryKey: ['completions'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('assignment_completions').select('assignment_id')) as { assignment_id: string }[];
      return new Set(rows.map((r) => r.assignment_id));
    },
  });
}

export function useToggleCompletion(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, done }: { id: string; done: boolean }) => {
      if (done) {
        const { error } = await supabase
          .from('assignment_completions')
          .upsert({ assignment_id: id, user_id: userId }, { onConflict: 'assignment_id,user_id', ignoreDuplicates: true });
        if (error) throw error;
      } else {
        unwrap(await supabase.from('assignment_completions').delete().eq('assignment_id', id).eq('user_id', userId));
      }
    },
    // Aggiornamento ottimistico: la spunta appare subito
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: ['completions'] });
      const prev = qc.getQueryData<Set<string>>(['completions']);
      const next = new Set(prev);
      if (done) next.add(id);
      else next.delete(id);
      qc.setQueryData(['completions'], next);
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['completions'], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['completions'] }),
  });
}

export function assignmentPayload(input: AssignmentInput) {
  return {
    kind: input.kind,
    title: input.title.trim(),
    description: input.description.trim(),
    subject_id: input.subject_id,
    assigned_on: input.assigned_on,
    // Senza orario: scadenza alle 08:00 (inizio delle lezioni)
    due_at: romeToDate(input.due_date, input.due_time || '08:00').toISOString(),
    all_day: !input.due_time,
    priority: input.priority,
  };
}

export async function saveAssignment(input: AssignmentInput, id?: string): Promise<string> {
  const payload = assignmentPayload(input);
  const query = id
    ? supabase.from('assignments').update(payload).eq('id', id).select('id')
    : supabase.from('assignments').insert(payload).select('id');
  const rows = unwrap(await query) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
  requestDispatch();
  return rows[0].id;
}

export async function deleteAssignment(id: string) {
  const rows = unwrap(await supabase.from('assignments').delete().eq('id', id).select('id')) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
  requestDispatch();
}
