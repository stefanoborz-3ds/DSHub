import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asSuper, closePool, createClass } from './helpers';

beforeAll(async () => {
  await createClass();
});
afterAll(closePool);

describe('file EPUB', () => {
  it('il tipo application/epub+zip è ammesso per i file e per il bucket', async () => {
    const [m] = await asSuper((q) => q<{ ok: boolean }>(`select public.allowed_file_mime('application/epub+zip') as ok`));
    expect(m.ok).toBe(true);
    const [b] = await asSuper((q) => q<{ allowed_mime_types: string[] }>(`select allowed_mime_types from storage.buckets where id = 'class-files'`));
    expect(b.allowed_mime_types).toContain('application/epub+zip');
  });
});
