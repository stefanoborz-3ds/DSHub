import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asSuper, asUser, closePool, createClass, expectError } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;

beforeAll(async () => {
  cls = await createClass();
});
afterAll(closePool);

const create = (q: Parameters<Parameters<typeof asUser>[1]>[0], kind = 'suggestion', title = 'Più ore di laboratorio') =>
  q<{ id: string }>(`insert into public.feedback (kind, title, body) values ($1, $2, 'Sarebbe utile.') returning id`, [kind, title]);

describe('suggerimenti e segnalazioni', () => {
  it('lo studente invia un suggerimento: autore e stato sono impostati dal database', async () => {
    const [row] = await asUser(cls.student.id, (q) => create(q));
    const [saved] = await asSuper((q) => q<{ author_id: string; status: string }>(`select author_id, status from public.feedback where id = $1`, [row.id]));
    expect(saved.author_id).toBe(cls.student.id);
    expect(saved.status).toBe('new');
  });

  it('non si può inviare a nome di altri né impostare stato o risposta', async () => {
    await asUser(cls.student.id, async (q) => {
      await expectError(
        q(`insert into public.feedback (kind, title, body, author_id) values ('suggestion', 'Titolo', 'Testo', $1)`, [cls.student2.id]),
        /permission denied/,
      );
      await expectError(
        q(`insert into public.feedback (kind, title, body, status) values ('suggestion', 'Titolo', 'Testo', 'accepted')`),
        /permission denied/,
      );
    });
  });

  it('gli utenti in attesa non possono inviare', async () => {
    await asUser(cls.pending.id, (q) => expectError(create(q), /row-level security/));
  });

  it('un compagno non legge i suggerimenti altrui, i rappresentanti sì', async () => {
    const [row] = await asUser(cls.student.id, (q) => create(q, 'suggestion', 'Riservato'));
    expect(await asUser(cls.student2.id, (q) => q(`select id from public.feedback where id = $1`, [row.id]))).toHaveLength(0);
    expect(await asUser(cls.student.id, (q) => q(`select id from public.feedback where id = $1`, [row.id]))).toHaveLength(1);
    expect(await asUser(cls.rep.id, (q) => q(`select id from public.feedback where id = $1`, [row.id]))).toHaveLength(1);
  });

  it('solo i rappresentanti cambiano lo stato e rispondono; l\'autore riceve una notifica', async () => {
    const [row] = await asUser(cls.student.id, (q) => create(q, 'suggestion', 'Con esito'));
    expect(
      await asUser(cls.student.id, (q) => q(`update public.feedback set status = 'accepted' where id = $1 returning id`, [row.id])),
    ).toHaveLength(0);
    await asUser(cls.rep.id, (q) =>
      q(`update public.feedback set status = 'accepted', response = 'Lo faremo' where id = $1`, [row.id]),
    );
    const [saved] = await asSuper((q) =>
      q<{ status: string; response: string; responded_by: string }>(`select status, response, responded_by from public.feedback where id = $1`, [row.id]),
    );
    expect(saved).toMatchObject({ status: 'accepted', response: 'Lo faremo', responded_by: cls.rep.id });
    const notes = await asUser(cls.student.id, (q) => q(`select kind from public.notifications where kind = 'feedback_update'`));
    expect(notes.some((n) => n.kind === 'feedback_update')).toBe(true);
  });

  it('i rappresentanti ricevono una notifica per ogni nuovo suggerimento', async () => {
    await asUser(cls.student.id, (q) => create(q, 'report', 'Problema in aula'));
    const notes = await asUser(cls.rep.id, (q) => q(`select kind, url from public.notifications where kind = 'feedback_new'`));
    expect(notes.length).toBeGreaterThan(0);
  });

  it('l\'autore elimina solo finché è nuovo; un compagno non può eliminare', async () => {
    const [row] = await asUser(cls.student.id, (q) => create(q, 'suggestion', 'Da eliminare'));
    expect(await asUser(cls.student2.id, (q) => q(`delete from public.feedback where id = $1 returning id`, [row.id]))).toHaveLength(0);
    await asUser(cls.rep.id, (q) => q(`update public.feedback set status = 'in_review' where id = $1`, [row.id]));
    expect(await asUser(cls.student.id, (q) => q(`delete from public.feedback where id = $1 returning id`, [row.id]))).toHaveLength(0);
    const [fresh] = await asUser(cls.student.id, (q) => create(q, 'suggestion', 'Ancora nuovo'));
    expect(await asUser(cls.student.id, (q) => q(`delete from public.feedback where id = $1 returning id`, [fresh.id]))).toHaveLength(1);
  });

  it('le modifiche dei rappresentanti restano nel registro attività', async () => {
    const [row] = await asUser(cls.student.id, (q) => create(q, 'suggestion', 'Tracciato'));
    await asUser(cls.rep.id, (q) => q(`update public.feedback set status = 'rejected' where id = $1`, [row.id]));
    const logs = await asSuper((q) => q(`select actor_id from public.audit_logs where entity_type = 'feedback' and entity_id = $1`, [row.id]));
    expect(logs).toHaveLength(1);
  });
});
