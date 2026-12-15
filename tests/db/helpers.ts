import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { TEST_DB_URL } from './config';

const pool = new pg.Pool({ connectionString: TEST_DB_URL, max: 4 });
pool.on('error', () => {});

export type Q = <R extends pg.QueryResultRow = Record<string, unknown>>(
  sql: string,
  params?: unknown[],
) => Promise<R[]>;

async function withClient<T>(setup: (c: pg.PoolClient) => Promise<void>, fn: (q: Q) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await setup(client);
    // Ogni istruzione in un savepoint: un errore atteso non annulla la transazione
    const q: Q = async (sql, params) => {
      await client.query('savepoint q');
      try {
        const res = await client.query(sql, params);
        await client.query('release savepoint q');
        return res.rows;
      } catch (err) {
        await client.query('rollback to savepoint q');
        throw err;
      }
    };
    const result = await fn(q);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Esegue come superutente (equivale al ruolo postgres / SQL Editor). */
export function asSuper<T>(fn: (q: Q) => Promise<T>) {
  return withClient(async () => {}, fn);
}

/** Esegue come utente autenticato (come farebbe PostgREST con il JWT dell'utente). */
export function asUser<T>(userId: string, fn: (q: Q) => Promise<T>) {
  return withClient(async (c) => {
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
    await c.query('set local role authenticated');
  }, fn);
}

/** Esegue come visitatore anonimo (chiave pubblica senza login). */
export function asAnon<T>(fn: (q: Q) => Promise<T>) {
  return withClient(async (c) => {
    await c.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`);
    await c.query('set local role anon');
  }, fn);
}

/** Esegue come service_role (Edge Function con chiave segreta). */
export function asService<T>(fn: (q: Q) => Promise<T>) {
  return withClient(async (c) => {
    await c.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`);
    await c.query('set local role service_role');
  }, fn);
}

/** Simula la registrazione tramite Supabase Auth. */
export async function signUp(opts: { name?: string; confirmed?: boolean; meta?: Record<string, unknown> } = {}) {
  const email = `user-${randomUUID().slice(0, 8)}@example.test`;
  const meta = { full_name: opts.name ?? 'Utente Test', ...(opts.meta ?? {}) };
  const rows = await asSuper((q) =>
    q<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
       values ($1, $2, case when $3 then now() end) returning id`,
      [email, JSON.stringify(meta), opts.confirmed ?? true],
    ),
  );
  return { id: rows[0].id, email };
}

export async function confirmEmail(userId: string) {
  await asSuper((q) => q(`update auth.users set email_confirmed_at = now() where id = $1`, [userId]));
}

/** Crea un insieme di utenti con ruoli diversi, indipendente per ogni file di test. */
export async function createClass() {
  const admin = await signUp({ name: 'Admin Test' });
  // Equivale all'intervento manuale dall'SQL Editor (vedi bootstrap_first_admin).
  await asSuper((q) => q(`update public.profiles set role = 'admin', status = 'approved' where id = $1`, [admin.id]));

  const rep = await signUp({ name: 'Rappresentante Test' });
  const student = await signUp({ name: 'Studente Uno' });
  const student2 = await signUp({ name: 'Studente Due' });
  const pending = await signUp({ name: 'In Attesa' });

  await asUser(admin.id, async (q) => {
    for (const u of [rep, student, student2]) await q('select public.approve_user($1)', [u.id]);
    await q(`select public.set_user_role($1, 'representative')`, [rep.id]);
  });
  return { admin, rep, student, student2, pending };
}

export async function expectError(promise: Promise<unknown>, pattern?: RegExp): Promise<string> {
  try {
    await promise;
  } catch (err) {
    const msg = (err as Error).message;
    if (pattern && !pattern.test(msg)) throw new Error(`Errore inatteso: ${msg}`);
    return msg;
  }
  throw new Error('Era atteso un errore, ma l\'operazione è riuscita');
}

export async function closePool() {
  await pool.end();
}
