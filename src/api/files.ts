import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { resolveMime, sanitizeFileName } from '@/lib/files';
import type { ClassFile, FileCategory } from '@/types/db';
import { unwrap } from './client';

export const BUCKET = 'class-files';
const FILE_SELECT = '*, subject:subjects(id, name, color), uploader:profiles!files_uploaded_by_fkey(full_name)';

export type FileParent = { assignment_id?: string; event_id?: string; announcement_id?: string };

export function useFiles() {
  return useQuery({
    queryKey: ['files'],
    queryFn: async () =>
      unwrap(await supabase.from('files').select(FILE_SELECT).order('created_at', { ascending: false }).limit(500)) as ClassFile[],
  });
}

/** Allegati di un compito, evento o comunicazione. */
export function useAttachments(parent: FileParent) {
  const [column, id] = Object.entries(parent)[0] ?? [];
  return useQuery({
    queryKey: ['attachments', column, id],
    enabled: Boolean(column && id),
    queryFn: async () =>
      unwrap(await supabase.from('files').select(FILE_SELECT).eq(column!, id!).order('created_at')) as ClassFile[],
  });
}

export interface UploadInput {
  file: File;
  name: string;
  description: string;
  subject_id: string | null;
  category: FileCategory;
  parent?: FileParent;
}

/**
 * Carica il file nel bucket PRIVATO e registra i metadati. Se la registrazione
 * fallisce, l'oggetto caricato viene rimosso per non lasciare file orfani.
 */
export async function uploadFile(input: UploadInput): Promise<void> {
  const mime = resolveMime(input.file);
  if (!mime) throw new Error('Tipo di file non consentito.');
  const path = `${crypto.randomUUID()}/${sanitizeFileName(input.file.name)}`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, input.file, {
    contentType: mime,
    cacheControl: '3600',
    upsert: false,
  });
  if (upErr) throw upErr;
  const { error } = await supabase.from('files').insert({
    name: input.name.trim() || input.file.name,
    description: input.description.trim(),
    subject_id: input.subject_id,
    category: input.category,
    storage_path: path,
    mime_type: mime,
    size_bytes: input.file.size,
    ...(input.parent ?? {}),
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
}

export async function deleteFile(file: Pick<ClassFile, 'id' | 'storage_path'>) {
  const rows = unwrap(await supabase.from('files').delete().eq('id', file.id).select('id')) as { id: string }[];
  if (rows.length === 0) throw new Error('permission denied');
  const { error } = await supabase.storage.from(BUCKET).remove([file.storage_path]);
  if (error) console.warn('Rimozione dallo storage non riuscita', error.message);
}

/** URL temporaneo (scade dopo pochi minuti): i file non hanno link pubblici permanenti. */
export async function signedUrl(file: Pick<ClassFile, 'storage_path' | 'name' | 'mime_type'>, download: boolean): Promise<string> {
  const ext = file.storage_path.split('.').pop();
  const downloadName = file.name.toLowerCase().endsWith(`.${ext}`) ? file.name : `${file.name}.${ext}`;
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(file.storage_path, 300, download ? { download: downloadName } : undefined);
  if (error) throw error;
  return data.signedUrl;
}
