import { useQuery } from '@tanstack/react-query';
import { config } from '@/config';
import { supabase } from '@/lib/supabase';
import { unwrap } from './client';

export function useCalendarFeedToken(userId: string) {
  return useQuery({
    queryKey: ['calendar-feed', userId],
    queryFn: async () => {
      const row = unwrap(await supabase.from('calendar_feeds').select('token').eq('user_id', userId).maybeSingle()) as { token: string } | null;
      return row?.token ?? null;
    },
  });
}

export async function rotateCalendarFeed(): Promise<string> {
  return unwrap(await supabase.rpc('rotate_calendar_feed')) as string;
}

export async function revokeCalendarFeed() {
  unwrap(await supabase.rpc('revoke_calendar_feed'));
}

export function feedUrls(token: string) {
  const https = `${config.supabaseUrl}/functions/v1/calendar-feed?token=${token}`;
  return {
    https,
    webcal: https.replace(/^https?:/, 'webcal:'),
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(https.replace(/^https?:/, 'webcal:'))}`,
    json: `${https}&format=json`,
  };
}
