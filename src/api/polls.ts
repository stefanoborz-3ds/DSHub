import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { romeToDate } from '@/lib/dates';
import type { PollInput } from '@/lib/validation';
import type { Poll } from '@/types/db';
import { requestDispatch, unwrap } from './client';

const POLL_SELECT = '*, options:poll_options(id, poll_id, label, position, vote_count), author:profiles!polls_created_by_fkey(full_name), editor:profiles!polls_updated_by_fkey(full_name)';

function sortOptions(p: Poll): Poll {
  return { ...p, options: [...(p.options ?? [])].sort((a, b) => a.position - b.position) };
}

export function usePolls() {
  return useQuery({
    queryKey: ['polls'],
    queryFn: async () =>
      (unwrap(await supabase.from('polls').select(POLL_SELECT).order('created_at', { ascending: false }).limit(100)) as Poll[]).map(
        sortOptions,
      ),
  });
}

export function usePoll(id: string | undefined) {
  return useQuery({
    queryKey: ['poll', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const p = unwrap(await supabase.from('polls').select(POLL_SELECT).eq('id', id!).maybeSingle()) as Poll | null;
      return p ? sortOptions(p) : null;
    },
  });
}

/** Voti dell'utente corrente: poll_id -> option_id[] (gli altri voti non sono leggibili). */
export function useMyVotes() {
  return useQuery({
    queryKey: ['polls', 'my-votes'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('poll_votes').select('poll_id, option_id')) as { poll_id: string; option_id: string }[];
      const map = new Map<string, string[]>();
      for (const r of rows) map.set(r.poll_id, [...(map.get(r.poll_id) ?? []), r.option_id]);
      return map;
    },
  });
}

export function usePollDetails(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['poll', id, 'details'],
    enabled,
    queryFn: async () =>
      unwrap(await supabase.rpc('poll_vote_details', { p_poll: id })) as { option_id: string; user_id: string; full_name: string }[],
  });
}

export function usePollParticipants(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['poll', id, 'participants'],
    enabled,
    queryFn: async () =>
      unwrap(await supabase.rpc('poll_participants', { p_poll: id })) as { user_id: string; full_name: string; voted_at: string }[],
  });
}

export async function castVote(pollId: string, optionIds: string[]) {
  unwrap(await supabase.rpc('cast_vote', { p_poll: pollId, p_options: optionIds }));
}

export async function retractVote(pollId: string) {
  unwrap(await supabase.rpc('retract_vote', { p_poll: pollId }));
}

function pollParams(input: PollInput) {
  return {
    p_title: input.title.trim(),
    p_description: input.description.trim(),
    p_allow_multiple: input.allow_multiple,
    p_max_choices: input.allow_multiple ? input.max_choices : null,
    p_anonymous: input.anonymous,
    p_closes_at: input.close_date ? romeToDate(input.close_date, input.close_time || '23:59').toISOString() : null,
  };
}

export async function createPoll(input: PollInput): Promise<string> {
  const id = unwrap(
    await supabase.rpc('create_poll', { ...pollParams(input), p_options: input.options.filter((o) => o.trim()) }),
  ) as string;
  requestDispatch();
  return id;
}

export async function updatePoll(id: string, input: PollInput, optionsChanged: boolean) {
  unwrap(
    await supabase.rpc('update_poll', {
      p_poll: id,
      ...pollParams(input),
      p_options: optionsChanged ? input.options.filter((o) => o.trim()) : null,
    }),
  );
}

export async function deletePoll(id: string) {
  const rows = unwrap(await supabase.from('polls').delete().eq('id', id).select('id')) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
}

export function pollIsOpen(p: Pick<Poll, 'closes_at'>, now = new Date()): boolean {
  return !p.closes_at || new Date(p.closes_at) > now;
}
