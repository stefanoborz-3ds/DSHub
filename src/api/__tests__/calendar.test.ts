import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const { buildCalendarItems } = await import('../calendar');

const authored = { created_by: null, updated_by: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };

describe('buildCalendarItems', () => {
  it('colloca compiti ed eventi nel giorno di Roma corretto', () => {
    const items = buildCalendarItems(
      [{ ...authored, id: 'a', kind: 'test', title: 'Verifica', description: '', subject_id: null, assigned_on: '2026-12-01', due_at: '2026-12-10T23:30:00Z', all_day: false, priority: 'high' }],
      [],
      [],
      '2026-12-01',
      '2026-12-31',
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ day: '2026-12-11', time: '00:30', category: 'test', highPriority: true, href: '/compiti/a' });
  });

  it('espande gli eventi su più giorni e filtra per intervallo', () => {
    const items = buildCalendarItems(
      [],
      [{ ...authored, id: 'e', kind: 'event', title: 'Gita', description: '', subject_id: null, starts_at: '2026-12-30T08:00:00Z', ends_at: '2027-01-02T16:00:00Z', all_day: false, location: null, priority: 'normal' }],
      [{ id: 'n', title: 'Assemblea', event_date: '2027-01-05', priority: 'normal' }],
      '2026-12-01',
      '2026-12-31',
    );
    expect(items.map((i) => i.day)).toEqual(['2026-12-30', '2026-12-31']);
    expect(items[0].span).toEqual({ index: 1, total: 4 });
    expect(items[0].time).toBe('09:00');
    expect(items[1].time).toBeNull();
  });

  it('le comunicazioni con data compaiono nel calendario', () => {
    const items = buildCalendarItems([], [], [{ id: 'n', title: 'Assemblea', event_date: '2026-12-18', priority: 'important' }], '2026-12-14', '2026-12-20');
    expect(items[0]).toMatchObject({ type: 'announcement', category: 'announcement', day: '2026-12-18', href: '/comunicazioni/n' });
  });
});
