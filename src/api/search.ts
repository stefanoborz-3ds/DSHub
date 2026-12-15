import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { SearchResult } from '@/types/db';
import { unwrap } from './client';

export interface SearchParams {
  q: string;
  types: string[] | null;
  subject: string | null;
  from: string | null;
  to: string | null;
}

export function useSearch(params: SearchParams) {
  const active = params.q.trim().length >= 2 || Boolean(params.subject || params.from || params.to);
  return useQuery({
    queryKey: ['search', params],
    enabled: active,
    queryFn: async () =>
      unwrap(
        await supabase.rpc('search_content', {
          p_query: params.q.trim(),
          p_types: params.types,
          p_subject: params.subject,
          p_from: params.from,
          p_to: params.to,
        }),
      ) as SearchResult[],
    placeholderData: (prev) => prev,
  });
}
