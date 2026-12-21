import { describe, expect, it } from 'vitest';
import { buildCalendar, buildJsonFeed, escapeText, foldLine, romeDay, type FeedItem } from '../../../supabase/functions/_shared/ics';

const base: FeedItem = {
  uid: 'event-1@dshub',
  kind: 'event',
  title: 'Uscita al museo',
  description: 'Ritrovo; portare, panino\nOre 8',
  start: '2026-12-22T07:30:00Z',
  end: '2026-12-22T11:00:00Z',
  allDay: false,
  location: 'Museo, Roma',
  url: 'https://example.test/eventi/1',
  updated: '2026-12-20T10:00:00Z',
};

const now = new Date('2026-12-21T09:00:00Z');

describe('ics', () => {
  it('produce un calendario valido con righe terminate da CRLF', () => {
    const text = buildCalendar([base], 'Agenda · 4B', now);
    expect(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text).not.toMatch(/[^\r]\n/);
    expect(text).toContain('UID:event-1@dshub');
    expect(text).toContain('DTSTART:20261222T073000Z');
    expect(text).toContain('DTEND:20261222T110000Z');
    expect(text).toContain('SUMMARY:Evento: Uscita al museo');
    expect(text).toContain('LOCATION:Museo\\, Roma');
    expect(text).toContain('DESCRIPTION:Ritrovo\\; portare\\, panino\\nOre 8');
    expect(text).toContain('X-WR-CALNAME:Agenda · 4B');
  });

  it('gli eventi di una giornata intera usano date e fine esclusiva', () => {
    const text = buildCalendar([{ ...base, uid: 'a@dshub', kind: 'homework', allDay: true, start: '2026-12-22T23:00:00Z', end: null }], 'x', now);
    expect(text).toContain('DTSTART;VALUE=DATE:20261223');
    expect(text).toContain('DTEND;VALUE=DATE:20261224');
  });

  it('senza fine l\'evento con orario dura un\'ora', () => {
    const text = buildCalendar([{ ...base, end: null }], 'x', now);
    expect(text).toContain('DTEND:20261222T083000Z');
  });

  it('calcola il giorno nel fuso di Roma', () => {
    expect(romeDay('2026-12-22T23:30:00Z')).toBe('2026-12-23');
    expect(romeDay('2026-07-01T21:30:00Z')).toBe('2026-07-01');
    expect(romeDay('2026-07-01T22:30:00Z')).toBe('2026-07-02');
  });

  it('esegue l\'escape dei caratteri speciali', () => {
    expect(escapeText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
  });

  it('spezza le righe lunghe a 75 byte senza dividere i caratteri', () => {
    const folded = foldLine(`SUMMARY:${'è'.repeat(80)}`);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    const encoder = new TextEncoder();
    for (const [i, part] of parts.entries()) expect(encoder.encode(i === 0 ? part : part.slice(1)).length).toBeLessThanOrEqual(i === 0 ? 75 : 74);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(`SUMMARY:${'è'.repeat(80)}`);
  });

  it('il formato JSON per agenti esterni espone gli stessi elementi', () => {
    const json = buildJsonFeed([base], 'Agenda');
    expect(json.timezone).toBe('Europe/Rome');
    expect(json.items).toHaveLength(1);
    expect(json.items[0]).toMatchObject({ id: 'event-1@dshub', type: 'event', title: 'Uscita al museo', all_day: false, location: 'Museo, Roma' });
  });
});
