/**
 * Sondaggi (voto unico, multiplo, anonimato) e file condivisi (storage privato).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { asAnon, asSuper, asUser, closePool, createClass, expectError } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;

beforeAll(async () => {
  cls = await createClass();
});
afterAll(closePool);

async function createPoll(opts: { multiple?: boolean; max?: number | null; anonymous?: boolean; closes?: string | null } = {}) {
  const [row] = await asUser(cls.rep.id, (q) =>
    q<{ id: string }>(`select public.create_poll($1, $2, $3, $4, $5, $6, $7) as id`, [
      'Meta della gita',
      'Scegli la destinazione',
      opts.multiple ?? false,
      opts.max ?? null,
      opts.anonymous ?? false,
      opts.closes === undefined ? new Date(Date.now() + 86400e3).toISOString() : opts.closes,
      ['Roma', 'Firenze', 'Napoli'],
    ]),
  );
  const options = await asSuper((q) =>
    q<{ id: string; label: string; vote_count: number }>(`select id, label, vote_count from public.poll_options where poll_id = $1 order by position`, [row.id]),
  );
  return { id: row.id, options };
}

describe('sondaggi', () => {
  it('solo i rappresentanti creano sondaggi, con almeno due risposte distinte', async () => {
    await asUser(cls.student.id, (q) =>
      expectError(q(`select public.create_poll('x', '', false, null, false, null, array['a','b'])`), /Permesso negato/),
    );
    await asUser(cls.rep.id, async (q) => {
      await expectError(q(`select public.create_poll('x', '', false, null, false, null, array['a'])`), /almeno due/);
      await expectError(q(`select public.create_poll('x', '', false, null, false, null, array['a','A'])`), /diverse/);
      await expectError(q(`select public.create_poll('x', '', false, null, false, now() - interval '1 day', array['a','b'])`), /futuro/);
    });
    await asUser(cls.rep.id, (q) =>
      expectError(q(`insert into public.poll_options (poll_id, label) select id, 'x' from public.polls limit 1`), /permission denied|row-level/),
    );
  });

  it('scelta singola: una sola partecipazione, il voto può essere cambiato', async () => {
    const poll = await createPoll();
    await asUser(cls.student.id, async (q) => {
      await expectError(q(`select public.cast_vote($1, $2)`, [poll.id, [poll.options[0].id, poll.options[1].id]]), /una sola risposta/);
      await q(`select public.cast_vote($1, $2)`, [poll.id, [poll.options[0].id]]);
      await q(`select public.cast_vote($1, $2)`, [poll.id, [poll.options[1].id]]);
      const votes = await q(`select option_id from public.poll_votes where poll_id = $1`, [poll.id]);
      expect(votes).toEqual([{ option_id: poll.options[1].id }]);
      // Inserimento diretto non consentito
      await expectError(
        q(`insert into public.poll_votes (poll_id, option_id, user_id) values ($1, $2, $3)`, [poll.id, poll.options[0].id, cls.student.id]),
        /permission denied|row-level/,
      );
    });
    const opts = await asSuper((q) => q(`select vote_count from public.poll_options where poll_id = $1 order by position`, [poll.id]));
    expect(opts.map((o) => o.vote_count)).toEqual([0, 1, 0]);
    const [p] = await asSuper((q) => q(`select voters_count, updated_by from public.polls where id = $1`, [poll.id]));
    expect(p.voters_count).toBe(1);
    expect(p.updated_by).toBe(cls.rep.id); // un voto non cambia l'autore dell'ultima modifica
  });

  it('scelta multipla con limite massimo', async () => {
    const poll = await createPoll({ multiple: true, max: 2 });
    await asUser(cls.student.id, async (q) => {
      await expectError(q(`select public.cast_vote($1, $2)`, [poll.id, poll.options.map((o) => o.id)]), /al massimo 2/);
      await q(`select public.cast_vote($1, $2)`, [poll.id, [poll.options[0].id, poll.options[2].id]]);
    });
    const [p] = await asSuper((q) => q(`select voters_count from public.polls where id = $1`, [poll.id]));
    expect(p.voters_count).toBe(1);
  });

  it('rifiuta risposte di altri sondaggi e voti a sondaggi chiusi', async () => {
    const a = await createPoll();
    const b = await createPoll();
    await asUser(cls.student.id, (q) =>
      expectError(q(`select public.cast_vote($1, $2)`, [a.id, [b.options[0].id]]), /non valida/),
    );
    await asSuper((q) => q(`update public.polls set closes_at = now() - interval '1 minute' where id = $1`, [a.id]));
    await asUser(cls.student.id, (q) =>
      expectError(q(`select public.cast_vote($1, $2)`, [a.id, [a.options[0].id]]), /chiuso/),
    );
  });

  it('sondaggio anonimo: nessuno vede le preferenze, i rappresentanti vedono solo chi ha votato', async () => {
    const poll = await createPoll({ anonymous: true });
    await asUser(cls.student.id, (q) => q(`select public.cast_vote($1, $2)`, [poll.id, [poll.options[0].id]]));
    await asUser(cls.student2.id, async (q) => {
      expect(await q(`select * from public.poll_votes where poll_id = $1`, [poll.id])).toHaveLength(0);
      expect(await q(`select * from public.poll_vote_details($1)`, [poll.id])).toHaveLength(0);
      await expectError(q(`select * from public.poll_participants($1)`, [poll.id]), /Permesso negato/);
    });
    for (const id of [cls.rep.id, cls.admin.id]) {
      await asUser(id, async (q) => {
        expect(await q(`select * from public.poll_vote_details($1)`, [poll.id])).toHaveLength(0);
        const parts = await q(`select user_id from public.poll_participants($1)`, [poll.id]);
        expect(parts).toEqual([{ user_id: cls.student.id }]);
      });
    }
    // Non può diventare pubblico dopo i voti, né via RPC né con UPDATE diretto
    await asUser(cls.rep.id, async (q) => {
      await expectError(
        q(`select public.update_poll($1, 'Meta', '', false, null, false, null, null)`, [poll.id]),
        /anonimo/,
      );
      await expectError(q(`update public.polls set anonymous = false where id = $1`, [poll.id]), /anonimo/);
    });
  });

  it('sondaggio pubblico: i dettagli nominativi sono visibili ai membri', async () => {
    const poll = await createPoll({ anonymous: false });
    await asUser(cls.student.id, (q) => q(`select public.cast_vote($1, $2)`, [poll.id, [poll.options[2].id]]));
    await asUser(cls.student2.id, async (q) => {
      const d = await q(`select option_id, user_id from public.poll_vote_details($1)`, [poll.id]);
      expect(d).toEqual([{ option_id: poll.options[2].id, user_id: cls.student.id }]);
    });
  });

  it('le risposte non si modificano dopo i voti; il contatore non è falsificabile', async () => {
    const poll = await createPoll();
    await asUser(cls.rep.id, (q) =>
      q(`select public.update_poll($1, 'Titolo aggiornato', '', false, null, false, null, $2)`, [poll.id, ['A', 'B']]),
    );
    const opts = await asSuper((q) => q<{ id: string }>(`select id from public.poll_options where poll_id = $1`, [poll.id]));
    expect(opts).toHaveLength(2);
    await asUser(cls.student.id, (q) => q(`select public.cast_vote($1, $2)`, [poll.id, [opts[0].id]]));
    await asUser(cls.rep.id, async (q) => {
      await expectError(
        q(`select public.update_poll($1, 'T', '', false, null, false, null, $2)`, [poll.id, ['A', 'B', 'C']]),
        /dopo che sono arrivati voti/,
      );
      await q(`update public.polls set voters_count = 99 where id = $1`, [poll.id]);
    });
    const [p] = await asSuper((q) => q(`select voters_count, title from public.polls where id = $1`, [poll.id]));
    expect(p).toEqual({ voters_count: 1, title: 'Titolo aggiornato' });
  });

  it('l\'utente può ritirare il proprio voto', async () => {
    const poll = await createPoll();
    await asUser(cls.student.id, async (q) => {
      await q(`select public.cast_vote($1, $2)`, [poll.id, [poll.options[0].id]]);
      await q(`select public.retract_vote($1)`, [poll.id]);
      expect(await q(`select * from public.poll_votes where poll_id = $1`, [poll.id])).toHaveLength(0);
    });
  });
});

describe('file condivisi', () => {
  const PDF = 'application/pdf';

  async function uploadObject(userId: string, path: string) {
    return asUser(userId, (q) =>
      q(`insert into storage.objects (bucket_id, name, owner) values ('class-files', $1, $2) returning id`, [path, userId]),
    );
  }

  it('il bucket è privato', async () => {
    const [b] = await asSuper((q) => q(`select public from storage.buckets where id = 'class-files'`));
    expect(b.public).toBe(false);
  });

  it('tutti gli approvati caricano e scaricano; gli utenti in attesa no', async () => {
    const path = `${randomUUID()}/appunti.pdf`;
    await expectError(uploadObject(cls.pending.id, path), /row-level security/);
    await uploadObject(cls.student.id, path);
    const [file] = await asUser(cls.student.id, (q) =>
      q<{ id: string; uploaded_by: string }>(
        `insert into public.files (name, storage_path, mime_type, size_bytes, category) values ('Appunti', $1, $2, 1000, 'notes')
         returning id, uploaded_by`, [path, PDF]),
    );
    expect(file.uploaded_by).toBe(cls.student.id);

    await asUser(cls.student2.id, async (q) => {
      expect(await q(`select id from storage.objects where name = $1`, [path])).toHaveLength(1);
      expect(await q(`select id from public.files where id = $1`, [file.id])).toHaveLength(1);
    });
    await asUser(cls.pending.id, async (q) => {
      expect(await q(`select id from storage.objects where name = $1`, [path])).toHaveLength(0);
      expect(await q(`select id from public.files`)).toHaveLength(0);
    });
    await asAnon((q) => expectError(q(`select id from storage.objects`), /permission denied|row-level/).catch(async () => {
      expect(await q(`select id from storage.objects`)).toHaveLength(0);
    }));
  });

  it('ognuno gestisce solo i propri materiali; i rappresentanti anche quelli degli altri', async () => {
    const path = `${randomUUID()}/mio.pdf`;
    await uploadObject(cls.student.id, path);
    const [file] = await asUser(cls.student.id, (q) =>
      q<{ id: string }>(`insert into public.files (name, storage_path, mime_type, size_bytes) values ('Mio', $1, $2, 100) returning id`, [path, PDF]),
    );
    // un altro studente non può modificare né eliminare
    await asUser(cls.student2.id, async (q) => {
      expect(await q(`update public.files set name = 'x' where id = $1 returning id`, [file.id])).toHaveLength(0);
      expect(await q(`delete from public.files where id = $1 returning id`, [file.id])).toHaveLength(0);
      expect(await q(`delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(0);
    });
    // l'autore può modificare i propri metadati ma non il percorso né agganciarlo a un compito
    await asUser(cls.student.id, async (q) => {
      expect(await q(`update public.files set name = 'Rinominato' where id = $1 returning id`, [file.id])).toHaveLength(1);
      await expectError(q(`update public.files set storage_path = 'a' where id = $1`, [file.id]), /permission denied/);
    });
    // un rappresentante rimuove un materiale non idoneo (file e riga), con traccia nel registro
    await asUser(cls.rep.id, async (q) => {
      expect(await q(`delete from public.files where id = $1 returning id`, [file.id])).toHaveLength(1);
      expect(await q(`delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(1);
      const logs = await q(`select actor_id from public.audit_logs where entity_type = 'files' and entity_id = $1 and action = 'delete'`, [file.id]);
      expect(logs).toEqual([{ actor_id: cls.rep.id }]);
    });
  });

  it('l\'autore elimina il proprio materiale (riga prima, poi oggetto) e ripulisce gli orfani', async () => {
    const path = `${randomUUID()}/da-togliere.pdf`;
    await uploadObject(cls.student.id, path);
    const [file] = await asUser(cls.student.id, (q) =>
      q<{ id: string }>(`insert into public.files (name, storage_path, mime_type, size_bytes) values ('X', $1, $2, 100) returning id`, [path, PDF]),
    );
    await asUser(cls.student.id, async (q) => {
      // finché la riga esiste l'oggetto non è eliminabile direttamente
      expect(await q(`delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(0);
      expect(await q(`delete from public.files where id = $1 returning id`, [file.id])).toHaveLength(1);
      expect(await q(`delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(1);
    });
  });

  it('gli studenti non allegano file a compiti ed eventi, non usano l\'oggetto di un altro, né percorsi non validi', async () => {
    const [a] = await asUser(cls.rep.id, (q) =>
      q<{ id: string }>(`insert into public.assignments (title, due_at) values ('T', now() + interval '2 days') returning id`));
    const path = `${randomUUID()}/allegato.pdf`;
    await uploadObject(cls.student.id, path);
    await asUser(cls.student.id, async (q) => {
      await expectError(
        q(`insert into public.files (name, storage_path, mime_type, size_bytes, assignment_id) values ('x', $1, $2, 10, $3)`, [path, PDF, a.id]),
        /row-level security/,
      );
    });
    // un altro studente non può registrare l'oggetto caricato da qualcun altro
    await asUser(cls.student2.id, async (q) => {
      await expectError(
        q(`insert into public.files (name, storage_path, mime_type, size_bytes) values ('rubato', $1, $2, 10)`, [path, PDF]),
        /non trovato/,
      );
    });
    // percorsi fuori dal formato "<uuid>/<nome>"
    await expectError(uploadObject(cls.student.id, 'qualunque/cosa.pdf'), /row-level security/);
    await expectError(uploadObject(cls.student.id, `${randomUUID()}/../x.pdf`), /row-level security/);
  });

  it('valida tipo, dimensione, percorso ed esistenza dell\'oggetto', async () => {
    const path = `${randomUUID()}/documento.pdf`;
    await asUser(cls.rep.id, async (q) => {
      await expectError(
        q(`insert into public.files (name, storage_path, mime_type, size_bytes) values ('x', $1, $2, 10)`, [path, PDF]),
        /non trovato/,
      );
    });
    await uploadObject(cls.rep.id, path);
    await asUser(cls.rep.id, async (q) => {
      await expectError(
        q(`insert into public.files (name, storage_path, mime_type, size_bytes) values ('x', $1, 'text/html', 10)`, [path]),
        /non consentito/,
      );
      await expectError(
        q(`insert into public.files (name, storage_path, mime_type, size_bytes) values ('x', $1, $2, $3)`, [path, PDF, 60 * 1024 * 1024]),
        /supera il limite/,
      );
      await expectError(
        q(`insert into public.files (name, storage_path, mime_type, size_bytes) values ('x', '../etc/passwd', $1, 10)`, [PDF]),
        /check constraint|non trovato/,
      );
      const [f] = await q<{ id: string }>(
        `insert into public.files (name, storage_path, mime_type, size_bytes) values ('x', $1, $2, 10) returning id`, [path, PDF]);
      // Percorso, tipo e dimensione non sono modificabili dopo il caricamento
      await expectError(q(`update public.files set storage_path = 'a' where id = $1`, [f.id]), /permission denied/);
      await expectError(q(`update public.files set uploaded_by = null where id = $1`, [f.id]), /permission denied/);
    });
  });
});
