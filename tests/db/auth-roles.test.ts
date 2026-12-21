/**
 * Registrazione, approvazione, ruoli e protezione dei profili.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asAnon, asService, asSuper, asUser, closePool, confirmEmail, createClass, expectError, signUp } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;

beforeAll(async () => {
  cls = await createClass();
});
afterAll(closePool);

describe('registrazione', () => {
  it('crea un profilo studente IN ATTESA anche se il client prova a dichiararsi admin', async () => {
    const u = await signUp({ name: '  Mario   Rossi ', meta: { role: 'admin', status: 'approved' } });
    const [p] = await asSuper((q) => q(`select role, status, full_name from public.profiles where id = $1`, [u.id]));
    expect(p).toEqual({ role: 'student', status: 'pending', full_name: 'Mario Rossi' });
    const [prefs] = await asSuper((q) => q(`select in_app_enabled from public.notification_preferences where user_id = $1`, [u.id]));
    expect(prefs.in_app_enabled).toBe(true);
  });

  it('un utente in attesa vede il proprio profilo ma nessun contenuto della classe', async () => {
    await asSuper((q) => q(`insert into public.announcements (title, body) values ('Segreto', 'Solo per la classe')`));
    await asUser(cls.pending.id, async (q) => {
      const own = await q(`select id, status from public.profiles where id = $1`, [cls.pending.id]);
      expect(own).toHaveLength(1);
      expect(own[0].status).toBe('pending');
      expect(await q(`select id from public.announcements`)).toHaveLength(0);
      expect(await q(`select id from public.assignments`)).toHaveLength(0);
      expect(await q(`select id from public.profiles where id <> $1`, [cls.pending.id])).toHaveLength(0);
      expect(await q(`select * from public.search_content('Segreto')`)).toHaveLength(0);
    });
  });

  it('notifica i rappresentanti solo dopo la verifica dell\'email', async () => {
    const u = await signUp({ name: 'Nuovo Arrivo', confirmed: false });
    const before = await asSuper((q) =>
      q(`select 1 from public.notifications where kind = 'registration_request' and url = '/admin/utenti' and body like 'Nuovo Arrivo%'`),
    );
    expect(before).toHaveLength(0);
    await confirmEmail(u.id);
    const after = await asSuper((q) =>
      q<{ user_id: string }>(`select user_id from public.notifications where kind = 'registration_request' and body like 'Nuovo Arrivo%'`),
    );
    const recipients = after.map((r) => r.user_id);
    expect(recipients).toContain(cls.rep.id);
    expect(recipients).toContain(cls.admin.id);
    expect(recipients).not.toContain(cls.student.id);
  });

  it('blocca la registrazione quando l\'amministratore chiude le iscrizioni', async () => {
    await asUser(cls.admin.id, (q) => q(`update public.class_settings set registrations_open = false`));
    await expectError(signUp(), /registrazioni sono momentaneamente chiuse/);
    await asUser(cls.admin.id, (q) => q(`update public.class_settings set registrations_open = true`));
  });
});

describe('approvazione', () => {
  it('non si può approvare chi non ha verificato l\'email', async () => {
    const u = await signUp({ confirmed: false });
    await asUser(cls.rep.id, (q) =>
      expectError(q('select public.approve_user($1)', [u.id]), /non ha ancora verificato/),
    );
  });

  it('un rappresentante approva: l\'utente ottiene accesso, notifica e registro', async () => {
    const u = await signUp({ name: 'Da Approvare' });
    await asUser(cls.rep.id, (q) => q('select public.approve_user($1)', [u.id]));
    await asUser(u.id, async (q) => {
      const [p] = await q(`select status from public.profiles where id = $1`, [u.id]);
      expect(p.status).toBe('approved');
      expect(await q(`select id from public.announcements`)).not.toHaveLength(0);
      const notes = await q(`select kind from public.notifications`);
      expect(notes.map((n) => n.kind)).toContain('account_status');
    });
    await asUser(cls.rep.id, async (q) => {
      const logs = await q(`select action from public.audit_logs where entity_id = $1`, [u.id]);
      expect(logs.map((l) => l.action)).toContain('approve_user');
    });
  });

  it('un rappresentante rifiuta con motivazione; uno studente non può approvare', async () => {
    const u = await signUp();
    await asUser(cls.student.id, (q) =>
      expectError(q('select public.approve_user($1)', [u.id]), /Permesso negato|permission denied/),
    );
    await asUser(cls.rep.id, (q) => q(`select public.reject_user($1, 'Non fa parte della classe')`, [u.id]));
    const [p] = await asSuper((q) => q(`select status, status_reason from public.profiles where id = $1`, [u.id]));
    expect(p).toEqual({ status: 'rejected', status_reason: 'Non fa parte della classe' });
    // Solo un admin può riammettere un utente rifiutato
    await asUser(cls.rep.id, (q) => expectError(q('select public.approve_user($1)', [u.id]), /amministratore/));
    await asUser(cls.admin.id, (q) => q('select public.approve_user($1)', [u.id]));
  });
});

describe('ruoli e privilegi', () => {
  it('uno studente non può modificare ruolo o stato del proprio profilo', async () => {
    await asUser(cls.student.id, (q) =>
      expectError(q(`update public.profiles set role = 'admin' where id = $1`, [cls.student.id]), /permission denied/),
    );
    await asUser(cls.student.id, (q) =>
      expectError(q(`update public.profiles set status = 'approved' where id = $1`, [cls.student.id]), /permission denied/),
    );
    await asUser(cls.pending.id, (q) =>
      expectError(q(`update public.profiles set status = 'approved' where id = $1`, [cls.pending.id]), /permission denied/),
    );
  });

  it('uno studente può modificare il proprio nome ma non quello degli altri', async () => {
    await asUser(cls.student.id, async (q) => {
      await q(`update public.profiles set full_name = 'Studente Uno Bis' where id = $1`, [cls.student.id]);
      const res = await q(`update public.profiles set full_name = 'Hacker' where id = $1 returning id`, [cls.student2.id]);
      expect(res).toHaveLength(0);
    });
    const [p] = await asSuper((q) => q(`select full_name from public.profiles where id = $1`, [cls.student2.id]));
    expect(p.full_name).toBe('Studente Due');
  });

  it('le email dei compagni non sono leggibili dagli studenti', async () => {
    await asUser(cls.student.id, (q) => expectError(q(`select email from public.profiles`), /permission denied/));
    await asUser(cls.student.id, (q) => expectError(q(`select * from public.admin_list_members()`), /Permesso negato/));
    await asUser(cls.rep.id, async (q) => {
      const rows = await q(`select email from public.admin_list_members() where id = $1`, [cls.student.id]);
      expect(rows[0].email).toBe(cls.student.email);
    });
  });

  it('solo l\'amministratore gestisce ruoli e sospensioni', async () => {
    await asUser(cls.rep.id, (q) =>
      expectError(q(`select public.set_user_role($1, 'representative')`, [cls.student2.id]), /Permesso negato/),
    );
    await asUser(cls.rep.id, (q) =>
      expectError(q(`select public.set_user_status($1, 'suspended')`, [cls.student2.id]), /Permesso negato/),
    );
    await asUser(cls.rep.id, (q) =>
      expectError(q(`select public.set_user_role($1, 'admin')`, [cls.rep.id]), /Permesso negato/),
    );
  });

  it('un amministratore non può cambiare il proprio ruolo né sospendersi', async () => {
    await asUser(cls.admin.id, (q) =>
      expectError(q(`select public.set_user_role($1, 'student')`, [cls.admin.id]), /tuo ruolo/),
    );
    await asUser(cls.admin.id, (q) =>
      expectError(q(`select public.set_user_status($1, 'suspended')`, [cls.admin.id]), /tuo account/),
    );
  });

  it('un account sospeso perde immediatamente l\'accesso e lo riottiene se riattivato', async () => {
    const u = await signUp();
    const [a] = await asUser(cls.rep.id, (q) =>
      q<{ id: string }>(`insert into public.assignments (title, due_at) values ('Esercizi', now() + interval '2 days') returning id`),
    );
    await asUser(cls.admin.id, (q) => q('select public.approve_user($1)', [u.id]));
    await asUser(cls.admin.id, (q) => q(`select public.set_user_status($1, 'suspended', 'Test')`, [u.id]));
    await asUser(u.id, async (q) => {
      expect(await q(`select id from public.announcements`)).toHaveLength(0);
      await expectError(
        q(`insert into public.assignment_completions (assignment_id, user_id) values ($1, $2)`, [a.id, u.id]),
        /row-level security/,
      );
    });
    await asUser(cls.admin.id, (q) => q(`select public.set_user_status($1, 'approved')`, [u.id]));
    await asUser(u.id, async (q) => {
      expect(await q(`select id from public.announcements`)).not.toHaveLength(0);
    });
  });

  it('un rappresentante sospeso non può più creare contenuti', async () => {
    const u = await signUp();
    await asUser(cls.admin.id, async (q) => {
      await q('select public.approve_user($1)', [u.id]);
      await q(`select public.set_user_role($1, 'representative')`, [u.id]);
      await q(`select public.set_user_status($1, 'suspended')`, [u.id]);
    });
    await asUser(u.id, (q) =>
      expectError(q(`insert into public.announcements (title, body) values ('x', 'y')`), /row-level security/),
    );
  });

  it('le impostazioni globali sono modificabili solo dall\'amministratore', async () => {
    await asUser(cls.rep.id, async (q) => {
      const res = await q(`update public.class_settings set class_name = 'Hack' returning id`);
      expect(res).toHaveLength(0);
    });
    await asUser(cls.admin.id, async (q) => {
      const [s] = await q(`update public.class_settings set class_name = '4ª B', max_upload_mb = 10 returning class_name, updated_by`);
      expect(s.class_name).toBe('4ª B');
      expect(s.updated_by).toBe(cls.admin.id);
    });
    const [b] = await asSuper((q) => q(`select file_size_limit from storage.buckets where id = 'class-files'`));
    expect(Number(b.file_size_limit)).toBe(10 * 1024 * 1024);
  });
});

describe('primo amministratore', () => {
  it('bootstrap_first_admin non è eseguibile dai client', async () => {
    await asUser(cls.student.id, (q) =>
      expectError(q(`select public.bootstrap_first_admin($1)`, [cls.student.email]), /permission denied/),
    );
    await asAnon((q) => expectError(q(`select public.bootstrap_first_admin('x@y.z')`), /permission denied/));
    await asService((q) => expectError(q(`select public.bootstrap_first_admin('x@y.z')`), /permission denied/));
  });

  it('funziona dall\'SQL Editor solo finché non esiste un amministratore', async () => {
    await asSuper(async (q) => {
      // Simula un database appena creato (senza admin) dentro una transazione annullata
      await q(`update public.profiles set role = 'student' where role = 'admin'`);
      const u = cls.student2;
      const [r] = await q(`select public.bootstrap_first_admin($1) as msg`, [u.email]);
      expect(r.msg).toMatch(/Amministratore impostato/);
      await expectError(q(`select public.bootstrap_first_admin($1)`, [cls.student.email]), /Esiste già/);
      throw new Error('rollback');
    }).catch((e) => {
      if ((e as Error).message !== 'rollback') throw e;
    });
    const [p] = await asSuper((q) => q(`select role from public.profiles where id = $1`, [cls.admin.id]));
    expect(p.role).toBe('admin');
  });
});

describe('accesso anonimo', () => {
  it('un visitatore anonimo legge solo le impostazioni pubbliche', async () => {
    await asAnon(async (q) => {
      const [s] = await q(`select app_name, class_name from public.class_settings`);
      expect(s.app_name).toBeTruthy();
      await expectError(q(`select id from public.profiles`), /permission denied/);
      await expectError(q(`select id from public.assignments`), /permission denied/);
      await expectError(q(`select public.is_approved()`), /permission denied/);
    });
  });
});

describe('eliminazione account', () => {
  it('un account attivo con contenuti si elimina senza bloccarsi e i contenuti restano senza autore', async () => {
    const c = await createClass();
    const [a] = await asUser(c.rep.id, (q) =>
      q<{ id: string }>(`insert into public.assignments (title, due_at, created_by) values ('Da tenere', now() + interval '2 days', $1) returning id`, [c.rep.id]),
    );
    const filePath = `${randomUUID()}/appunti.pdf`;
    await asSuper(async (q) => {
      await q(`insert into storage.objects (bucket_id, name, owner) values ('class-files', $1, $2)`, [filePath, c.rep.id]);
      await q(
        `insert into public.files (name, category, storage_path, mime_type, size_bytes, uploaded_by)
         values ('Appunti', 'notes', $1, 'application/pdf', 10, $2)`,
        [filePath, c.rep.id],
      );
    });
    await asSuper((q) => q(`delete from auth.users where id = $1`, [c.rep.id]));
    const rows = await asSuper((q) => q<{ created_by: string | null }>(`select created_by from public.assignments where id = $1`, [a.id]));
    expect(rows).toHaveLength(1);
    expect(rows[0].created_by).toBeNull();
    expect(await asSuper((q) => q(`select 1 from public.profiles where id = $1`, [c.rep.id]))).toHaveLength(0);
  });

  it('il ruolo service_role (Edge Functions) può leggere i profili e scrivere il registro', async () => {
    const c = await createClass();
    const rows = await asService((q) => q(`select id, role, status from public.profiles where id = $1`, [c.admin.id]));
    expect(rows).toHaveLength(1);
    await asService((q) =>
      q(`insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary) values ($1::uuid, 'delete_user', 'profile', $1::text, 'test')`, [c.admin.id]),
    );
  });
});
