import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asSuper, asUser, closePool, createClass, expectError } from './helpers';

let cls: Awaited<ReturnType<typeof createClass>>;
let classChat: string;

beforeAll(async () => {
  cls = await createClass();
  const [c] = await asSuper((q) => q<{ id: string }>(`select id from public.chat_conversations where kind = 'class'`));
  classChat = c.id;
});
afterAll(closePool);

type Q = Parameters<Parameters<typeof asUser>[1]>[0];
const send = (q: Q, conversation: string, body = 'Ciao a tutti') =>
  q<{ id: string }>(`insert into public.chat_messages (conversation_id, body) values ($1, $2) returning id`, [conversation, body]);

describe('chat di classe', () => {
  it('esiste una sola chat di classe, visibile a tutti gli utenti approvati', async () => {
    expect(await asSuper((q) => q(`select 1 from public.chat_conversations where kind = 'class'`))).toHaveLength(1);
    expect(await asUser(cls.student.id, (q) => q(`select id from public.chat_conversations where kind = 'class'`))).toHaveLength(1);
    expect(await asUser(cls.pending.id, (q) => q(`select id from public.chat_conversations`))).toHaveLength(0);
  });

  it('gli studenti scrivono e leggono; l\'autore è impostato dal database', async () => {
    const [m] = await asUser(cls.student.id, (q) => send(q, classChat));
    const rows = await asUser(cls.student2.id, (q) => q<{ sender_id: string }>(`select sender_id from public.chat_messages where id = $1`, [m.id]));
    expect(rows[0].sender_id).toBe(cls.student.id);
  });

  it('non si scrive a nome di altri, né vuoto, né troppo lungo, né da utenti in attesa', async () => {
    await asUser(cls.student.id, async (q) => {
      await expectError(
        q(`insert into public.chat_messages (conversation_id, body, sender_id) values ($1, 'x', $2)`, [classChat, cls.student2.id]),
        /permission denied/,
      );
      await expectError(send(q, classChat, '   '), /check constraint/);
      await expectError(send(q, classChat, 'a'.repeat(1001)), /check constraint/);
    });
    await asUser(cls.pending.id, (q) => expectError(send(q, classChat), /row-level security/));
  });

  it('i messaggi non si modificano', async () => {
    const [m] = await asUser(cls.student.id, (q) => send(q, classChat, 'Originale'));
    await asUser(cls.student.id, (q) => expectError(q(`update public.chat_messages set body = 'Cambiato' where id = $1`, [m.id]), /permission denied/));
  });

  it('ognuno elimina solo i propri messaggi', async () => {
    const [m] = await asUser(cls.student.id, (q) => send(q, classChat, 'Mio'));
    expect(await asUser(cls.student2.id, (q) => q(`delete from public.chat_messages where id = $1 returning id`, [m.id]))).toHaveLength(0);
    expect(await asUser(cls.student.id, (q) => q(`delete from public.chat_messages where id = $1 returning id`, [m.id]))).toHaveLength(1);
  });

  it('rappresentanti e moderatori chat eliminano i messaggi altrui, con traccia nel registro', async () => {
    const [m1] = await asUser(cls.student.id, (q) => send(q, classChat, 'Inopportuno uno'));
    expect(await asUser(cls.rep.id, (q) => q(`delete from public.chat_messages where id = $1 returning id`, [m1.id]))).toHaveLength(1);

    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'chat_moderator', true)`, [cls.student2.id]));
    const [m2] = await asUser(cls.student.id, (q) => send(q, classChat, 'Inopportuno due'));
    expect(await asUser(cls.student2.id, (q) => q(`delete from public.chat_messages where id = $1 returning id`, [m2.id]))).toHaveLength(1);

    const logs = await asSuper((q) => q(`select details from public.audit_logs where action = 'delete_chat_message' and details ->> 'sender_id' = $1`, [cls.student.id]));
    expect(logs).toHaveLength(2);

    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'chat_moderator', false)`, [cls.student2.id]));
    const [m3] = await asUser(cls.student.id, (q) => send(q, classChat, 'Tre'));
    expect(await asUser(cls.student2.id, (q) => q(`delete from public.chat_messages where id = $1 returning id`, [m3.id]))).toHaveLength(0);
  });

  it('limita i messaggi a 20 al minuto per utente', async () => {
    const spammer = await createClass();
    await asUser(spammer.student.id, async (q) => {
      for (let i = 0; i < 20; i++) await send(q, classChat, `m${i}`);
      await expectError(send(q, classChat, 'ventunesimo'), /troppo in fretta/);
    });
  });
});

describe('chat private', () => {
  it('start_direct_chat è idempotente e simmetrica', async () => {
    const [a] = await asUser(cls.student.id, (q) => q<{ id: string }>(`select public.start_direct_chat($1) as id`, [cls.student2.id]));
    const [b] = await asUser(cls.student2.id, (q) => q<{ id: string }>(`select public.start_direct_chat($1) as id`, [cls.student.id]));
    const [c] = await asUser(cls.student.id, (q) => q<{ id: string }>(`select public.start_direct_chat($1) as id`, [cls.student2.id]));
    expect(a.id).toBe(b.id);
    expect(a.id).toBe(c.id);
  });

  it('non si apre una chat con sé stessi o con utenti non approvati', async () => {
    await asUser(cls.student.id, async (q) => {
      await expectError(q(`select public.start_direct_chat($1)`, [cls.student.id]), /te stesso/);
      await expectError(q(`select public.start_direct_chat($1)`, [cls.pending.id]), /non trovato/);
    });
    await asUser(cls.pending.id, (q) => expectError(q(`select public.start_direct_chat($1)`, [cls.student.id]), /non consentita/));
  });

  it('solo i due partecipanti leggono e scrivono; né rappresentanti né amministratori', async () => {
    const [chat] = await asUser(cls.student.id, (q) => q<{ id: string }>(`select public.start_direct_chat($1) as id`, [cls.student2.id]));
    const [m] = await asUser(cls.student.id, (q) => send(q, chat.id, 'Riservato'));

    expect(await asUser(cls.student2.id, (q) => q(`select id from public.chat_messages where id = $1`, [m.id]))).toHaveLength(1);
    for (const outsider of [cls.rep.id, cls.admin.id]) {
      expect(await asUser(outsider, (q) => q(`select id from public.chat_messages where id = $1`, [m.id]))).toHaveLength(0);
      expect(await asUser(outsider, (q) => q(`select id from public.chat_conversations where id = $1`, [chat.id]))).toHaveLength(0);
      await asUser(outsider, (q) => expectError(send(q, chat.id), /row-level security/));
      expect(await asUser(outsider, (q) => q(`delete from public.chat_messages where id = $1 returning id`, [m.id]))).toHaveLength(0);
    }
  });

  it('un moderatore chat non può eliminare i messaggi privati', async () => {
    const [chat] = await asUser(cls.student.id, (q) => q<{ id: string }>(`select public.start_direct_chat($1) as id`, [cls.student2.id]));
    const [m] = await asUser(cls.student.id, (q) => send(q, chat.id, 'Privato'));
    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'chat_moderator', true)`, [cls.student2.id]));
    expect(await asUser(cls.student2.id, (q) => q(`delete from public.chat_messages where id = $1 returning id`, [m.id]))).toHaveLength(0);
    await asUser(cls.rep.id, (q) => q(`select public.set_extra_role($1, 'chat_moderator', false)`, [cls.student2.id]));
  });

  it('i messaggi non letti si contano e si azzerano con mark_chat_read', async () => {
    const solo = await createClass();
    const [chat] = await asUser(solo.student.id, (q) => q<{ id: string }>(`select public.start_direct_chat($1) as id`, [solo.student2.id]));
    await asUser(solo.student.id, async (q) => {
      await send(q, chat.id, 'uno');
      await send(q, chat.id, 'due');
    });
    const count = (user: string) =>
      asUser(user, async (q) => {
        const rows = await q<{ conversation_id: string; unread: string }>(`select * from public.chat_unread_counts()`);
        return Number(rows.find((r) => r.conversation_id === chat.id)?.unread ?? 0);
      });
    expect(await count(solo.student2.id)).toBe(2);
    expect(await count(solo.student.id)).toBe(0);
    await asUser(solo.student2.id, (q) => q(`select public.mark_chat_read($1)`, [chat.id]));
    expect(await count(solo.student2.id)).toBe(0);
    await asUser(solo.student2.id, (q) => expectError(q(`select public.mark_chat_read($1)`, ['00000000-0000-0000-0000-000000000000']), /non disponibile/));
  });
});
