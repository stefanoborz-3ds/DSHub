/**
 * Contenuti (compiti, eventi, comunicazioni), completamento privato,
 * notifiche e promemoria, registro attività.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asService, asSuper, asUser, closePool, createClass, expectError } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;

beforeAll(async () => {
  cls = await createClass();
});
afterAll(closePool);

async function createAssignment(fields: Record<string, unknown> = {}) {
  const data = { title: 'Esercizi pag. 12', kind: 'homework', due_at: new Date(Date.now() + 3 * 86400e3).toISOString(), ...fields };
  const [row] = await asUser(cls.rep.id, (q) =>
    q<{ id: string; created_by: string }>(
      `insert into public.assignments (title, kind, due_at, priority) values ($1, $2, $3, coalesce($4, 'normal')::public.priority_level)
       returning id, created_by`,
      [data.title, data.kind, data.due_at, (data as { priority?: string }).priority ?? null],
    ),
  );
  return row;
}

describe('compiti, verifiche, eventi', () => {
  it('uno studente non può creare, modificare o eliminare elementi', async () => {
    const a = await createAssignment();
    await asUser(cls.student.id, async (q) => {
      await expectError(q(`insert into public.assignments (title, due_at) values ('x', now())`), /row-level security/);
      expect(await q(`update public.assignments set title = 'x' where id = $1 returning id`, [a.id])).toHaveLength(0);
      expect(await q(`delete from public.assignments where id = $1 returning id`, [a.id])).toHaveLength(0);
      await expectError(q(`insert into public.events (title, starts_at) values ('x', now())`), /row-level security/);
      await expectError(q(`insert into public.subjects (name) values ('Hack')`), /row-level security/);
    });
  });

  it('il rappresentante crea elementi e l\'autore è impostato dal database', async () => {
    const [row] = await asUser(cls.rep.id, (q) =>
      q(`insert into public.assignments (title, due_at, created_by) values ('Verifica', now() + interval '1 day', $1)
         returning created_by, updated_by`, [cls.student.id]),
    );
    expect(row.created_by).toBe(cls.rep.id);
    expect(row.updated_by).toBe(cls.rep.id);
  });

  it('registra chi modifica un elemento e lo scrive nel registro attività', async () => {
    const a = await createAssignment();
    await asUser(cls.admin.id, (q) => q(`update public.assignments set title = 'Titolo nuovo' where id = $1`, [a.id]));
    const [row] = await asSuper((q) => q(`select created_by, updated_by from public.assignments where id = $1`, [a.id]));
    expect(row).toEqual({ created_by: cls.rep.id, updated_by: cls.admin.id });
    await asUser(cls.rep.id, async (q) => {
      const logs = await q(`select action, actor_id, details from public.audit_logs where entity_id = $1 order by id`, [a.id]);
      expect(logs.map((l) => l.action)).toEqual(['insert', 'update']);
      expect(logs[1].actor_id).toBe(cls.admin.id);
      expect(logs[1].details).toEqual({ changed: ['title'] });
    });
    await asUser(cls.student.id, async (q) => {
      expect(await q(`select id from public.audit_logs`)).toHaveLength(0);
    });
  });

  it('valida i dati (titolo vuoto, date incoerenti, colore materia)', async () => {
    await asUser(cls.rep.id, async (q) => {
      await expectError(q(`insert into public.assignments (title, due_at) values ('   ', now())`), /check constraint/);
      await expectError(
        q(`insert into public.assignments (title, due_at, assigned_on) values ('x', now() - interval '10 days', current_date)`),
        /assignments_dates_check/,
      );
      await expectError(q(`insert into public.events (title, starts_at, ends_at) values ('x', now(), now() - interval '1 hour')`), /events_range_check/);
      await expectError(q(`insert into public.subjects (name, color) values ('Arte', 'red')`), /check constraint/);
      await q(`insert into public.subjects (name, color) values ('Arte', '#ff0000')`);
      await expectError(q(`insert into public.subjects (name) values (' arte ')`), /duplicate key/);
    });
  });
});

describe('completamento privato dei compiti', () => {
  it('ogni studente vede e modifica solo il proprio stato', async () => {
    const a = await createAssignment();
    await asUser(cls.student.id, (q) =>
      q(`insert into public.assignment_completions (assignment_id, user_id) values ($1, $2)`, [a.id, cls.student.id]),
    );
    await asUser(cls.student2.id, async (q) => {
      expect(await q(`select * from public.assignment_completions where assignment_id = $1`, [a.id])).toHaveLength(0);
      await expectError(
        q(`insert into public.assignment_completions (assignment_id, user_id) values ($1, $2)`, [a.id, cls.student.id]),
        /row-level security/,
      );
      expect(await q(`delete from public.assignment_completions where assignment_id = $1 returning user_id`, [a.id])).toHaveLength(0);
    });
    // Neppure i rappresentanti vedono lo stato altrui
    await asUser(cls.rep.id, async (q) => {
      expect(await q(`select * from public.assignment_completions where assignment_id = $1`, [a.id])).toHaveLength(0);
    });
    await asUser(cls.student.id, async (q) => {
      expect(await q(`select * from public.assignment_completions where assignment_id = $1`, [a.id])).toHaveLength(1);
      // annullamento
      expect(await q(`delete from public.assignment_completions where assignment_id = $1 returning user_id`, [a.id])).toHaveLength(1);
    });
  });
});

describe('notifiche', () => {
  it('un nuovo compito genera notifiche per gli altri membri secondo le preferenze', async () => {
    await asUser(cls.student2.id, (q) =>
      q(`update public.notification_preferences set notify_homework = false where user_id = $1`, [cls.student2.id]),
    );
    await asUser(cls.student.id, (q) =>
      q(`update public.notification_preferences set push_enabled = true, window_start = '00:00', window_end = '00:00' where user_id = $1`, [cls.student.id]),
    );
    const a = await createAssignment({ title: 'Ricerca su Dante' });
    const rows = await asSuper((q) =>
      q<{ user_id: string; push_status: string; kind: string }>(
        `select user_id, push_status, kind from public.notifications where entity_id = $1`, [a.id]),
    );
    const byUser = Object.fromEntries(rows.map((r) => [r.user_id, r]));
    expect(byUser[cls.student.id]).toMatchObject({ kind: 'new_item', push_status: 'queued' });
    expect(byUser[cls.student2.id]).toBeUndefined(); // categoria disattivata
    expect(byUser[cls.rep.id]).toBeUndefined(); // l'autore non notifica sé stesso
    expect(byUser[cls.admin.id]).toMatchObject({ push_status: 'skipped' }); // push non attive
  });

  it('le comunicazioni urgenti ignorano le preferenze di categoria e la fascia oraria', async () => {
    await asUser(cls.student2.id, (q) =>
      q(`update public.notification_preferences set notify_announcements = false, in_app_enabled = false,
           push_enabled = true, window_start = '03:00', window_end = '03:01' where user_id = $1`, [cls.student2.id]),
    );
    const [ann] = await asUser(cls.rep.id, (q) =>
      q<{ id: string }>(`insert into public.announcements (title, body, priority) values ('Uscita anticipata', 'Domani si esce alle 11', 'urgent') returning id`),
    );
    const [n] = await asSuper((q) =>
      q(`select kind, priority, in_app, push_status, deliver_after <= now() as now_ok from public.notifications
         where entity_id = $1 and user_id = $2`, [ann.id, cls.student2.id]),
    );
    expect(n).toEqual({ kind: 'urgent_announcement', priority: 'urgent', in_app: true, push_status: 'queued', now_ok: true });

    // Una comunicazione normale invece rispetta le preferenze
    const [ann2] = await asUser(cls.rep.id, (q) =>
      q<{ id: string }>(`insert into public.announcements (title, body) values ('Normale', 'Testo') returning id`),
    );
    const rows = await asSuper((q) => q(`select 1 from public.notifications where entity_id = $1 and user_id = $2`, [ann2.id, cls.student2.id]));
    expect(rows).toHaveLength(0);
  });

  it('fuori dalla fascia oraria l\'invio viene posticipato', async () => {
    await asSuper(async (q) => {
      const [r] = await q<Record<'late' | 'early' | 'inside' | 'overnight', string>>(`select
        public.next_delivery_time('07:00', '22:00', '2026-03-10 23:30:00+01') as late,
        public.next_delivery_time('07:00', '22:00', '2026-03-10 05:00:00+01') as early,
        public.next_delivery_time('07:00', '22:00', '2026-03-10 12:00:00+01') as inside,
        public.next_delivery_time('22:00', '06:00', '2026-03-10 23:30:00+01') as overnight`);
      expect(new Date(r.late).toISOString()).toBe('2026-03-11T06:00:00.000Z');
      expect(new Date(r.early).toISOString()).toBe('2026-03-10T06:00:00.000Z');
      expect(new Date(r.inside).toISOString()).toBe('2026-03-10T11:00:00.000Z');
      expect(new Date(r.overnight).toISOString()).toBe('2026-03-10T22:30:00.000Z');
    });
  });

  it('conferma di lettura distinta dalla notifica, statistiche solo per i rappresentanti', async () => {
    const [ann] = await asUser(cls.rep.id, (q) =>
      q<{ id: string }>(`insert into public.announcements (title, body, priority) values ('Gita', 'Info gita', 'important') returning id`),
    );
    await asUser(cls.student.id, async (q) => {
      await q(`insert into public.announcement_reads (announcement_id, user_id) values ($1, $2)`, [ann.id, cls.student.id]);
      await expectError(
        q(`insert into public.announcement_reads (announcement_id, user_id) values ($1, $2)`, [ann.id, cls.student2.id]),
        /row-level security/,
      );
      await expectError(q(`select * from public.announcement_read_stats($1)`, [ann.id]), /Permesso negato/);
    });
    await asUser(cls.rep.id, async (q) => {
      const [s] = await q<{ read_count: number; unread_count: number; total: number }>(`select * from public.announcement_read_stats($1)`, [ann.id]);
      expect(s.read_count).toBe(1);
      expect(s.read_count + s.unread_count).toBe(s.total);
      const readers = await q(`select user_id, read_at from public.announcement_readers($1)`, [ann.id]);
      expect(readers.find((r) => r.user_id === cls.student.id)?.read_at).toBeTruthy();
    });
  });

  it('ognuno vede solo le proprie notifiche e può solo segnarle come lette', async () => {
    await asUser(cls.student.id, async (q) => {
      const mine = await q<{ id: string; user_id: string }>(`select id, user_id from public.notifications`);
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((n) => n.user_id === cls.student.id)).toBe(true);
      await expectError(q(`update public.notifications set title = 'x' where id = $1`, [mine[0].id]), /permission denied/);
      await expectError(q(`update public.notifications set push_status = 'sent' where id = $1`, [mine[0].id]), /permission denied/);
      await q(`select public.mark_all_notifications_read()`);
      expect(await q(`select id, kind, title, in_app, created_at, read_at from public.notifications where read_at is null`)).toEqual([]);
    });
  });

  it('modifica della scadenza: notifica di modifica e annullamento dei promemoria in coda', async () => {
    const a = await createAssignment();
    await asSuper((q) =>
      q(`insert into public.notifications (user_id, kind, title, entity_id, push_status) values ($1, 'reminder', 'r', $2, 'queued')`,
        [cls.student.id, a.id]),
    );
    await asUser(cls.rep.id, (q) => q(`update public.assignments set due_at = due_at + interval '1 day' where id = $1`, [a.id]));
    const rows = await asSuper((q) =>
      q(`select kind, push_status from public.notifications where entity_id = $1 and user_id = $2 order by created_at`, [a.id, cls.student.id]),
    );
    expect(rows.find((r) => r.kind === 'reminder')?.push_status).toBe('skipped');
    expect(rows.some((r) => r.kind === 'item_updated')).toBe(true);
  });
});

describe('promemoria', () => {
  it('genera promemoria una sola volta e non per i compiti già completati', async () => {
    await asUser(cls.student.id, (q) =>
      q(`update public.notification_preferences set reminder_offsets = '{1440}', notify_homework = true where user_id = $1`, [cls.student.id]),
    );
    const due = new Date(Date.now() + 1440 * 60e3 - 5 * 60e3).toISOString(); // tra 23h55m
    const a = await createAssignment({ title: 'Promemoria test', due_at: due });
    const b = await createAssignment({ title: 'Già fatto', due_at: due });
    await asUser(cls.student.id, (q) =>
      q(`insert into public.assignment_completions (assignment_id, user_id) values ($1, $2)`, [b.id, cls.student.id]),
    );
    await asService((q) => q(`select public.generate_reminders()`));
    await asService((q) => q(`select public.generate_reminders()`)); // idempotente
    const rows = await asSuper((q) =>
      q(`select entity_id from public.notifications where kind = 'reminder' and user_id = $1 and entity_id in ($2, $3)`,
        [cls.student.id, a.id, b.id]),
    );
    expect(rows).toEqual([{ entity_id: a.id }]);
  });

  it('le funzioni della coda non sono invocabili dai client', async () => {
    await asUser(cls.admin.id, async (q) => {
      await expectError(q(`select public.generate_reminders()`), /permission denied/);
      await expectError(q(`select * from public.claim_deliveries(10)`), /permission denied/);
      await expectError(q(`select public.notify_members('x','x','x','x',null,null,null,'urgent',false,false,null)`), /permission denied/);
    });
    const claimed = await asService((q) => q(`select id from public.claim_deliveries(500)`));
    expect(claimed.length).toBeGreaterThan(0);
    // già bloccate: una seconda richiesta non le restituisce di nuovo
    const again = await asService((q) => q(`select id from public.claim_deliveries(500)`));
    expect(again).toHaveLength(0);
  });

  it('le preferenze accettano solo intervalli ammessi', async () => {
    await asUser(cls.student.id, (q) =>
      expectError(
        q(`update public.notification_preferences set reminder_offsets = '{5}' where user_id = $1`, [cls.student.id]),
        /check constraint/,
      ),
    );
    await asUser(cls.student.id, async (q) => {
      expect(await q(`update public.notification_preferences set push_enabled = true where user_id = $1 returning user_id`, [cls.student2.id])).toHaveLength(0);
    });
  });
});

describe('notifiche push', () => {
  it('registrazione dell\'endpoint e passaggio di proprietà sullo stesso dispositivo', async () => {
    const endpoint = 'https://push.example.test/abc';
    await asUser(cls.student.id, (q) => q(`select public.register_push_subscription($1, 'k', 'a', 'UA')`, [endpoint]));
    await asUser(cls.student2.id, async (q) => {
      expect(await q(`select id from public.push_subscriptions`)).toHaveLength(0);
      await q(`select public.register_push_subscription($1, 'k2', 'a2', 'UA')`, [endpoint]);
      expect(await q(`select id from public.push_subscriptions`)).toHaveLength(1);
    });
    await asUser(cls.student.id, async (q) => {
      expect(await q(`select id from public.push_subscriptions`)).toHaveLength(0);
      await expectError(q(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://x', 'a', 'b')`, [cls.student.id]), /permission denied/);
    });
  });

  it('la notifica di prova è limitata nel tempo', async () => {
    await asUser(cls.student2.id, async (q) => {
      for (let i = 0; i < 3; i++) await q(`select public.create_test_notification()`);
      await expectError(q(`select public.create_test_notification()`), /troppe notifiche/);
    });
  });
});

describe('ricerca', () => {
  it('trova elementi visibili e rispetta i filtri', async () => {
    await createAssignment({ title: 'Analisi del testo di Leopardi' });
    await asUser(cls.student.id, async (q) => {
      const res = await q(`select item_type, title from public.search_content('leopardi')`);
      expect(res.some((r) => r.title === 'Analisi del testo di Leopardi')).toBe(true);
      const onlyFiles = await q(`select item_type from public.search_content('leopardi', array['file'])`);
      expect(onlyFiles).toHaveLength(0);
      // caratteri jolly trattati come testo
      expect(await q(`select * from public.search_content('%%')`)).toHaveLength(0);
    });
  });
});
