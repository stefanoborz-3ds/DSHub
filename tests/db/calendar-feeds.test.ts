import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asService, asSuper, asUser, closePool, createClass, expectError } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;

beforeAll(async () => {
  cls = await createClass();
});
afterAll(closePool);

const myToken = (userId: string) =>
  asUser(userId, async (q) => (await q<{ token: string }>(`select token from public.calendar_feeds`))[0]?.token);

describe('collegamento al calendario', () => {
  it('ogni utente approvato crea il proprio collegamento con un token casuale di 64 caratteri', async () => {
    const [{ rotate_calendar_feed: token }] = await asUser(cls.student.id, (q) => q<{ rotate_calendar_feed: string }>(`select public.rotate_calendar_feed()`));
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(await myToken(cls.student.id)).toBe(token);
  });

  it('il token è leggibile solo dal proprietario', async () => {
    await asUser(cls.student.id, (q) => q(`select public.rotate_calendar_feed()`));
    expect(await myToken(cls.student2.id)).toBeUndefined();
    expect(await asUser(cls.rep.id, (q) => q(`select token from public.calendar_feeds where user_id = $1`, [cls.student.id]))).toHaveLength(0);
  });

  it('rigenerare il token invalida il precedente', async () => {
    const [{ rotate_calendar_feed: first }] = await asUser(cls.student2.id, (q) => q<{ rotate_calendar_feed: string }>(`select public.rotate_calendar_feed()`));
    const [{ rotate_calendar_feed: second }] = await asUser(cls.student2.id, (q) => q<{ rotate_calendar_feed: string }>(`select public.rotate_calendar_feed()`));
    expect(second).not.toBe(first);
    const found = await asService((q) => q(`select user_id from public.calendar_feeds where token = $1`, [first]));
    expect(found).toHaveLength(0);
  });

  it('si può disattivare il collegamento', async () => {
    await asUser(cls.rep.id, (q) => q(`select public.rotate_calendar_feed()`));
    await asUser(cls.rep.id, (q) => q(`select public.revoke_calendar_feed()`));
    expect(await myToken(cls.rep.id)).toBeUndefined();
  });

  it('gli utenti non approvati non possono crearlo e non c\'è scrittura diretta', async () => {
    await asUser(cls.pending.id, (q) => expectError(q(`select public.rotate_calendar_feed()`), /non consentita/));
    await asUser(cls.student.id, (q) => expectError(q(`update public.calendar_feeds set token = 'x'`), /permission denied/));
    await asUser(cls.student.id, (q) => expectError(q(`insert into public.calendar_feeds (user_id) values ($1)`, [cls.student2.id]), /permission denied/));
  });

  it('la Edge Function (service_role) risolve il token nell\'utente e lo perde con l\'eliminazione dell\'account', async () => {
    const extra = await createClass();
    const [{ rotate_calendar_feed: token }] = await asUser(extra.student.id, (q) => q<{ rotate_calendar_feed: string }>(`select public.rotate_calendar_feed()`));
    const [row] = await asService((q) => q<{ user_id: string }>(`select user_id from public.calendar_feeds where token = $1`, [token]));
    expect(row.user_id).toBe(extra.student.id);
    await asSuper((q) => q(`delete from auth.users where id = $1`, [extra.student.id]));
    expect(await asService((q) => q(`select 1 from public.calendar_feeds where token = $1`, [token]))).toHaveLength(0);
  });
});
