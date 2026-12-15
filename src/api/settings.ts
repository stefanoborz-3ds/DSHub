import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { ClassSettings } from '@/types/db';
import { unwrap } from './client';

export const SETTINGS_COLUMNS =
  'app_name, class_name, school_name, school_year, registrations_open, email_notifications_enabled, max_upload_mb, updated_at';

/** Impostazioni globali della classe (leggibili anche prima del login). */
export function useClassSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: async () =>
      unwrap(await supabase.from('class_settings').select(SETTINGS_COLUMNS).single()) as ClassSettings,
    staleTime: 5 * 60_000,
  });
}

export async function updateSettings(values: Partial<ClassSettings>) {
  const { data, error } = await supabase.from('class_settings').update(values).eq('id', true).select(SETTINGS_COLUMNS);
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('permission denied');
  return data[0] as ClassSettings;
}
