import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Subject } from '@/types/db';
import { unwrap } from './client';

export function useSubjects() {
  return useQuery({
    queryKey: ['subjects'],
    queryFn: async () =>
      unwrap(
        await supabase.from('subjects').select('id, name, color, sort_order, archived').order('sort_order').order('name'),
      ) as Subject[],
    staleTime: 5 * 60_000,
  });
}

export async function saveSubject(values: Pick<Subject, 'name' | 'color' | 'sort_order'> & { archived?: boolean }, id?: string) {
  const query = id
    ? supabase.from('subjects').update(values).eq('id', id).select('id')
    : supabase.from('subjects').insert(values).select('id');
  const data = unwrap(await query) as { id: string }[];
  if (data.length === 0) throw new Error('permission denied');
}

export async function deleteSubject(id: string) {
  unwrap(await supabase.from('subjects').delete().eq('id', id));
}
