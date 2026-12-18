import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { ClassMember } from '@/types/db';
import { unwrap } from './client';

export const AVATAR_BUCKET = 'avatars';
/** Validità degli URL firmati (secondi): le foto non hanno mai un indirizzo pubblico permanente. */
const URL_TTL = 3600;
const URL_STALE_MS = (URL_TTL - 300) * 1000;

/** URL firmato temporaneo di una foto profilo. */
export function useAvatarUrl(path?: string | null) {
  return useQuery({
    queryKey: ['avatar-url', path],
    enabled: Boolean(path),
    staleTime: URL_STALE_MS,
    gcTime: URL_TTL * 1000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(path!, URL_TTL);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

/** Tutti i compagni approvati; le foto vengono firmate in blocco con una sola richiesta. */
export function useClassMembers() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['class-members'],
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const members = unwrap(
        await supabase
          .from('profiles')
          .select('id, full_name, role, avatar_path, avatar_blocked, created_at')
          .eq('status', 'approved')
          .order('full_name'),
      ) as ClassMember[];
      const paths = members.map((m) => m.avatar_path).filter((p): p is string => Boolean(p));
      if (paths.length > 0) {
        const { data } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrls(paths, URL_TTL);
        for (const item of data ?? []) {
          if (item.path && item.signedUrl) qc.setQueryData(['avatar-url', item.path], item.signedUrl);
        }
      }
      return members;
    },
  });
}

async function removeObject(path: string | null) {
  if (!path) return;
  // Se la cancellazione del file fallisce il riferimento è già stato tolto dal profilo: il file resta illeggibile da tutti.
  await supabase.storage.from(AVATAR_BUCKET).remove([path]);
}

/** Carica la nuova foto, aggiorna il profilo e toglie quella precedente. */
export async function uploadOwnAvatar(userId: string, image: Blob, previousPath: string | null) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, image, {
    contentType: 'image/jpeg',
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw error;
  const { data, error: updateError } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId).select('id');
  if (updateError || !data || data.length === 0) {
    await removeObject(path); // non lasciare file orfani
    throw updateError ?? new Error('permission denied');
  }
  await removeObject(previousPath);
}

export async function removeOwnAvatar(userId: string, path: string) {
  const { error } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', userId);
  if (error) throw error;
  await removeObject(path);
}

/** Moderazione (rappresentanti/amministratori): toglie la foto e, se richiesto, blocca nuovi caricamenti. */
export async function moderateAvatar(userId: string, block: boolean) {
  const oldPath = unwrap(await supabase.rpc('moderate_avatar', { p_user: userId, p_block: block })) as string | null;
  await removeObject(oldPath);
}

export async function allowAvatar(userId: string) {
  unwrap(await supabase.rpc('allow_avatar', { p_user: userId }));
}
