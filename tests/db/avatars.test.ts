/** Foto profilo: caricamento proprio, moderazione, blocco, storage privato. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asSuper, asUser, closePool, createClass, expectError } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;
const path = (id: string, file = 'a1.jpg') => `${id}/${file}`;

beforeAll(async () => {
  cls = await createClass();
});
afterAll(closePool);

const putObject = (q: Parameters<Parameters<typeof asUser>[1]>[0], name: string) =>
  q(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, auth.uid())`, [name]);

describe('foto profilo', () => {
  it('ognuno imposta solo la propria foto, nel proprio percorso', async () => {
    await asUser(cls.student.id, async (q) => {
      await q(`update public.profiles set avatar_path = $2 where id = $1`, [cls.student.id, path(cls.student.id)]);
      // percorso di un altro utente: violazione del vincolo
      await expectError(
        q(`update public.profiles set avatar_path = $2 where id = $1`, [cls.student.id, path(cls.student2.id)]),
        /check constraint/,
      );
      // profilo altrui: nessuna riga modificata (RLS)
      expect(
        await q(`update public.profiles set avatar_path = $2 where id = $1 returning id`, [cls.student2.id, path(cls.student2.id)]),
      ).toHaveLength(0);
      // percorsi non validi
      await expectError(q(`update public.profiles set avatar_path = $2 where id = $1`, [cls.student.id, `${cls.student.id}/../x.jpg`]), /check constraint/);
    });
    const [p] = await asUser(cls.student2.id, (q) => q(`select avatar_path from public.profiles where id = $1`, [cls.student.id]));
    expect(p.avatar_path).toBe(path(cls.student.id)); // visibile ai compagni
  });

  it('non si può bloccare o sbloccare da soli', async () => {
    await asUser(cls.student.id, async (q) => {
      await expectError(q(`update public.profiles set avatar_blocked = false where id = $1`, [cls.student.id]), /permission denied/);
    });
  });

  it('gli utenti in attesa non possono impostare la foto', async () => {
    await asUser(cls.pending.id, async (q) => {
      await expectError(q(`update public.profiles set avatar_path = $2 where id = $1`, [cls.pending.id, path(cls.pending.id)]), /Non puoi cambiare la foto/);
    });
  });

  it('storage: si scrive solo nella propria cartella e si leggono solo da approvati', async () => {
    await asUser(cls.student.id, async (q) => {
      await putObject(q, path(cls.student.id, 'f1.jpg'));
      await expectError(putObject(q, path(cls.student2.id, 'f2.jpg')), /row-level security/);
    });
    await asUser(cls.student2.id, async (q) => {
      expect(await q(`select name from storage.objects where bucket_id = 'avatars'`)).toHaveLength(1);
    });
    await asUser(cls.pending.id, async (q) => {
      expect(await q(`select name from storage.objects where bucket_id = 'avatars'`)).toHaveLength(0);
      await expectError(putObject(q, path(cls.pending.id)), /row-level security/);
    });
  });

  it('il bucket è privato e limita tipo e dimensione', async () => {
    const [b] = await asSuper((q) => q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'`));
    expect(b.public).toBe(false);
    expect(Number(b.file_size_limit)).toBeLessThanOrEqual(2 * 1024 * 1024);
    expect(b.allowed_mime_types).toEqual(['image/jpeg', 'image/png', 'image/webp']);
  });

  it('un rappresentante rimuove la foto di uno studente (con registro) e può bloccare', async () => {
    await asUser(cls.student2.id, (q) =>
      q(`update public.profiles set avatar_path = $2 where id = $1`, [cls.student2.id, path(cls.student2.id)]),
    );
    await asUser(cls.student.id, async (q) => {
      await expectError(q(`select public.moderate_avatar($1, false)`, [cls.student2.id]), /Permesso negato/);
    });
    await asUser(cls.rep.id, async (q) => {
      const [r] = await q<{ moderate_avatar: string }>(`select public.moderate_avatar($1, true)`, [cls.student2.id]);
      expect(r.moderate_avatar).toBe(path(cls.student2.id));
      const [p] = await q(`select avatar_path, avatar_blocked from public.profiles where id = $1`, [cls.student2.id]);
      expect(p).toEqual({ avatar_path: null, avatar_blocked: true });
      const logs = await q(`select action, summary from public.audit_logs where entity_id = $1 and action = 'block_avatar'`, [cls.student2.id]);
      expect(logs).toHaveLength(1);
    });
    // bloccato: non può ricaricare né a livello di profilo né di storage
    await asUser(cls.student2.id, async (q) => {
      await expectError(
        q(`update public.profiles set avatar_path = $2 where id = $1`, [cls.student2.id, path(cls.student2.id, 'n.jpg')]),
        /Non puoi cambiare la foto/,
      );
      await expectError(putObject(q, path(cls.student2.id, 'n.jpg')), /row-level security/);
    });
    // sblocco
    await asUser(cls.rep.id, (q) => q(`select public.allow_avatar($1)`, [cls.student2.id]));
    await asUser(cls.student2.id, async (q) => {
      await q(`update public.profiles set avatar_path = $2 where id = $1`, [cls.student2.id, path(cls.student2.id, 'n.jpg')]);
    });
  });

  it('un rappresentante non può moderare un amministratore, l’amministratore sì', async () => {
    await asUser(cls.rep.id, async (q) => {
      await expectError(q(`select public.moderate_avatar($1, false)`, [cls.admin.id]), /Solo un amministratore/);
    });
    await asUser(cls.admin.id, async (q) => {
      await q(`select public.moderate_avatar($1, false)`, [cls.rep.id]);
    });
  });

  it('storage: i rappresentanti cancellano solo le foto degli studenti, ognuno le proprie', async () => {
    await asUser(cls.admin.id, (q) => putObject(q, path(cls.admin.id, 'adm.jpg')));
    await asUser(cls.rep.id, async (q) => {
      expect(await q(`delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name`, [path(cls.admin.id, 'adm.jpg')])).toHaveLength(0);
      expect(await q(`delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name`, [path(cls.student.id, 'f1.jpg')])).toHaveLength(1);
    });
    await asUser(cls.student.id, async (q) => {
      await putObject(q, path(cls.student.id, 'f3.jpg'));
      expect(await q(`delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name`, [path(cls.student.id, 'f3.jpg')])).toHaveLength(1);
      expect(await q(`delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name`, [path(cls.admin.id, 'adm.jpg')])).toHaveLength(0);
    });
  });
});
