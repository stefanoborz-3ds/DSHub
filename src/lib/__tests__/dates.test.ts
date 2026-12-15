import { describe, expect, it } from 'vitest';
import {
  addDays, addMonths, dayKey, diffDays, formatDate, formatDateTime, formatDayKey, greeting, monthGrid,
  relativeDay, romeToDate, startOfWeek, timeAgo, timeKey, weekDays,
} from '../dates';

describe('date e fuso orario Europe/Rome', () => {
  it('converte ora di Roma ↔ UTC con ora solare e legale', () => {
    expect(romeToDate('2026-01-15', '08:00').toISOString()).toBe('2026-01-15T07:00:00.000Z'); // CET +1
    expect(romeToDate('2026-07-15', '08:00').toISOString()).toBe('2026-07-15T06:00:00.000Z'); // CEST +2
    // Giorno del cambio d'ora (29/03/2026): alle 03:00 è già ora legale
    expect(romeToDate('2026-03-29', '03:00').toISOString()).toBe('2026-03-29T01:00:00.000Z');
    expect(romeToDate('2026-10-25', '12:00').toISOString()).toBe('2026-10-25T11:00:00.000Z');
  });

  it('calcola il giorno e l’ora di Roma indipendentemente dal fuso del browser', () => {
    expect(dayKey('2026-03-10T23:30:00Z')).toBe('2026-03-11');
    expect(timeKey('2026-03-10T23:30:00Z')).toBe('00:30');
    expect(dayKey('2026-03-10T22:59:00Z')).toBe('2026-03-10');
  });

  it('formatta in GG/MM/AAAA', () => {
    expect(formatDate('2026-12-05T10:00:00Z')).toBe('05/12/2026');
    expect(formatDayKey('2026-02-01')).toBe('01/02/2026');
    expect(formatDateTime('2026-12-05T10:00:00Z')).toBe('05/12/2026 alle 11:00');
  });

  it('aritmetica dei giorni e dei mesi', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 1)).toMatch(/^2026-0[23]-/);
    expect(diffDays('2026-03-30', '2026-03-28')).toBe(2); // attraversa il cambio d'ora
  });

  it('settimane da lunedì e griglia mensile completa', () => {
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14'); // domenica → lunedì precedente
    expect(startOfWeek('2026-12-14')).toBe('2026-12-14');
    expect(weekDays('2026-12-17')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    const grid = monthGrid('2026-12-15');
    expect(grid[0]).toBe('2026-11-30');
    expect(grid.length % 7).toBe(0);
    expect(grid).toContain('2026-12-31');
  });

  it('etichette relative', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    expect(relativeDay('2026-12-15T20:00:00Z', now)).toBe('oggi');
    expect(relativeDay('2026-12-16T08:00:00Z', now)).toBe('domani');
    expect(relativeDay('2026-12-17T08:00:00Z', now)).toBe('dopodomani');
    expect(relativeDay('2026-12-20T08:00:00Z', now)).toBe('tra 5 giorni');
    expect(relativeDay('2026-12-14T08:00:00Z', now)).toBe('ieri');
    expect(timeAgo('2026-12-15T09:59:30Z', now)).toBe('adesso');
    expect(timeAgo('2026-12-15T09:00:00Z', now)).toBe('1 ora fa');
    expect(timeAgo('2026-12-01T09:00:00Z', now)).toBe('01/12/2026');
  });

  it('saluto secondo l’ora italiana', () => {
    expect(greeting(new Date('2026-12-15T07:00:00Z'))).toBe('Buongiorno');
    expect(greeting(new Date('2026-12-15T14:00:00Z'))).toBe('Buon pomeriggio');
    expect(greeting(new Date('2026-12-15T19:00:00Z'))).toBe('Buonasera');
  });
});
