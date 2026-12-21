import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asSuper, asUser, closePool, createClass, expectError } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;

beforeAll(async () => {
  cls = await createClass();
});
afterAll(closePool);

async function newFile(owner: string) {
  const path = `${randomUUID()}/appunti.pdf`;
  return asSuper(async (q) => {
    await q(`insert into storage.objects (bucket_id, name, owner) values ('class-files', $1, $2)`, [path, owner]);
    const [row] = await q<{ id: string }>(
      `insert into public.files (name, category, storage_path, mime_type, size_bytes, uploaded_by)
       values ('Appunti', 'notes', $1, 'application/pdf', 10, $2) returning id`,
      [path, owner],
    );
    return row.id;
  });
}

describe('ruoli aggiuntivi', () => {
  it('uno studente non può assegnare ruoli, né scrivere direttamente nella tabella', async () => {
    await asUser(cls.student.id, async (q) => {
      await expectError(q(`select public.set_extra_role($1, 'chat_moderator', true)`, [cls.student2.id]), /riservata/);
      await expectError(q(`insert into public.extra_roles (user_id, role) values ($1, 'green_manager')`, [cls.student.id]), /permission denied/);
    });
  });

  it('un rappresentante assegna e revoca un ruolo; resta nel registro e l\'utente è avvisato', async () => {
    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'chat_moderator', true)`, [cls.student.id]));
    expect(await asUser(cls.student.id, (q) => q(`select public.has_extra_role('chat_moderator') as v`))).toEqual([{ v: true }]);
    const notes = await asUser(cls.student.id, (q) => q(`select title from public.notifications where title like 'Nuovo ruolo%'`));
    expect(notes).toHaveLength(1);
    const logs = await asSuper((q) => q(`select action from public.audit_logs where entity_id = $1 and action = 'grant_extra_role'`, [cls.student.id]));
    expect(logs).toHaveLength(1);

    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'chat_moderator', false)`, [cls.student.id]));
    expect(await asUser(cls.student.id, (q) => q(`select public.has_extra_role('chat_moderator') as v`))).toEqual([{ v: false }]);
  });

  it('assegnare due volte lo stesso ruolo non duplica registro e notifiche', async () => {
    await asUser(cls.rep.id, async (q) => {
      await q(`select public.set_extra_role($1, 'green_manager', true)`, [cls.student2.id]);
      await q(`select public.set_extra_role($1, 'green_manager', true)`, [cls.student2.id]);
    });
    const logs = await asSuper((q) => q(`select 1 from public.audit_logs where entity_id = $1 and action = 'grant_extra_role'`, [cls.student2.id]));
    expect(logs).toHaveLength(1);
  });

  it('non si assegnano ruoli a utenti non approvati', async () => {
    await asUser(cls.rep.id, (q) => expectError(q(`select public.set_extra_role($1, 'green_manager', true)`, [cls.pending.id]), /non trovato/));
  });

  it('i ruoli sono visibili ai compagni approvati ma non agli utenti in attesa', async () => {
    expect((await asUser(cls.student2.id, (q) => q(`select user_id from public.extra_roles`))).length).toBeGreaterThan(0);
    expect(await asUser(cls.pending.id, (q) => q(`select user_id from public.extra_roles`))).toHaveLength(0);
  });

  it('il moderatore materiale elimina i file altrui; gli altri studenti no; dopo la revoca neppure lui', async () => {
    const fileId = await newFile(cls.student2.id);
    expect(await asUser(cls.student.id, (q) => q(`delete from public.files where id = $1 returning id`, [fileId]))).toHaveLength(0);

    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'material_moderator', true)`, [cls.student.id]));
    expect(await asUser(cls.student.id, (q) => q(`delete from public.files where id = $1 returning id`, [fileId]))).toHaveLength(1);

    const second = await newFile(cls.student2.id);
    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'material_moderator', false)`, [cls.student.id]));
    expect(await asUser(cls.student.id, (q) => q(`delete from public.files where id = $1 returning id`, [second]))).toHaveLength(0);
  });

  it('il moderatore materiale non può allegare file a compiti, eventi o comunicazioni', async () => {
    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'material_moderator', true)`, [cls.student.id]));
    const fileId = await newFile(cls.student2.id);
    const [a] = await asSuper((q) =>
      q<{ id: string }>(`insert into public.assignments (title, due_at, created_by) values ('x', now() + interval '1 day', $1) returning id`, [cls.rep.id]),
    );
    await asUser(cls.student.id, (q) =>
      expectError(q(`update public.files set assignment_id = $2 where id = $1`, [fileId, a.id]), /row-level security/),
    );
    const [renamed] = await asUser(cls.student.id, (q) => q(`update public.files set name = 'Rinominato' where id = $1 returning name`, [fileId]));
    expect(renamed.name).toBe('Rinominato');
  });
});
