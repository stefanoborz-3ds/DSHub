import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { FeedbackInput, FeedbackResponseInput } from '@/lib/validation';
import type { Feedback, FeedbackKind } from '@/types/db';
import { unwrap } from './client';

const SELECT = '*, author:profiles!feedback_author_id_fkey(full_name), responder:profiles!feedback_responded_by_fkey(full_name)';

export function useFeedback(kind: FeedbackKind, scope: 'mine' | 'all', userId: string) {
  return useQuery({
    queryKey: ['feedback', kind, scope, userId],
    queryFn: async () => {
      let query = supabase.from('feedback').select(SELECT).eq('kind', kind).order('created_at', { ascending: false }).limit(200);
      if (scope === 'mine') query = query.eq('author_id', userId);
      return unwrap(await query) as Feedback[];
    },
  });
}

export async function createFeedback(kind: FeedbackKind, input: FeedbackInput) {
  unwrap(await supabase.from('feedback').insert({ kind, title: input.title.trim(), body: input.body.trim() }));
}

export async function respondToFeedback(id: string, input: FeedbackResponseInput) {
  unwrap(
    await supabase
      .from('feedback')
      .update({ status: input.status, response: input.response.trim() || null })
      .eq('id', id),
  );
}

export async function deleteFeedback(id: string) {
  unwrap(await supabase.from('feedback').delete().eq('id', id));
}

export function useOpenReportsCount(enabled: boolean) {
  return useQuery({
    queryKey: ['feedback', 'report-count'],
    enabled,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('feedback')
        .select('id', { count: 'exact', head: true })
        .eq('kind', 'report')
        .eq('status', 'new');
      if (error) throw error;
      return count ?? 0;
    },
  });
}
