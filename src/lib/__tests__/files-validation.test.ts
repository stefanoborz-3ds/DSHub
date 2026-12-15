import { describe, expect, it } from 'vitest';
import { formatBytes, isPreviewable, resolveMime, sanitizeFileName, validateFile } from '../files';
import { assignmentSchema, eventSchema, passwordSchema, pollSchema, registerSchema } from '../validation';

describe('file', () => {
  it('accetta solo i tipi consentiti, in base all’estensione', () => {
    expect(resolveMime({ name: 'Appunti.PDF', type: 'application/pdf' })).toBe('application/pdf');
    expect(resolveMime({ name: 'foto.jpg', type: '' })).toBe('image/jpeg');
    expect(resolveMime({ name: 'virus.exe', type: 'application/x-msdownload' })).toBeNull();
    expect(resolveMime({ name: 'finto.pdf', type: 'text/html' })).toBeNull();
    expect(resolveMime({ name: 'pagina.html', type: 'text/html' })).toBeNull();
  });
  it('controlla dimensione e file vuoti', () => {
    expect(validateFile({ name: 'a.pdf', type: 'application/pdf', size: 0 }, 20)).toMatch(/vuoto/);
    expect(validateFile({ name: 'a.pdf', type: 'application/pdf', size: 21 * 1024 * 1024 }, 20)).toMatch(/20 MB/);
    expect(validateFile({ name: 'a.pdf', type: 'application/pdf', size: 1000 }, 20)).toBeNull();
  });
  it('rende sicuro il nome per lo storage', () => {
    expect(sanitizeFileName('Verifica d’Italiano – 3ª B.pdf')).toBe('Verifica-d-Italiano-3a-B.pdf');
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\temp\\x.pdf')).toBe('x.pdf');
    expect(sanitizeFileName('....pdf')).toMatch(/^[A-Za-z0-9._-]+\.pdf$/);
    expect(sanitizeFileName('a'.repeat(300) + '.png').length).toBeLessThanOrEqual(150);
  });
  it('formati e anteprime', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536 * 1024)).toBe('1,5 MB');
    expect(isPreviewable('application/pdf')).toBe('pdf');
    expect(isPreviewable('image/png')).toBe('image');
    expect(isPreviewable('application/zip')).toBeNull();
  });
});

describe('validazione form', () => {
  const validAssignment = { kind: 'homework', title: 'Esercizi', description: '', subject_id: null, assigned_on: '2026-12-15', due_date: '2026-12-16', due_time: '', priority: 'normal' };
  it('compiti: la scadenza non precede l’assegnazione', () => {
    expect(assignmentSchema.safeParse(validAssignment).success).toBe(true);
    expect(assignmentSchema.safeParse({ ...validAssignment, due_date: '2026-12-14' }).success).toBe(false);
    expect(assignmentSchema.safeParse({ ...validAssignment, title: '   ' }).success).toBe(false);
  });
  it('eventi: la fine non precede l’inizio', () => {
    const base = { kind: 'event', title: 'Gita', description: '', subject_id: null, start_date: '2026-12-15', start_time: '09:00', end_date: '2026-12-15', end_time: '08:00', location: '', priority: 'normal' };
    expect(eventSchema.safeParse(base).success).toBe(false);
    expect(eventSchema.safeParse({ ...base, end_time: '12:00' }).success).toBe(true);
  });
  it('sondaggi: almeno due risposte diverse', () => {
    const base = { title: 'Gita', description: '', allow_multiple: false, max_choices: null, anonymous: false, close_date: '', close_time: '', options: ['Roma', 'roma ', ''] };
    expect(pollSchema.safeParse(base).success).toBe(false);
    expect(pollSchema.safeParse({ ...base, options: ['Roma', 'Firenze'] }).success).toBe(true);
    expect(pollSchema.safeParse({ ...base, allow_multiple: true, max_choices: 3, options: ['Roma', 'Firenze'] }).success).toBe(false);
  });
  it('password e registrazione', () => {
    expect(passwordSchema.safeParse('corta1').success).toBe(false);
    expect(passwordSchema.safeParse('solamentelettere').success).toBe(false);
    expect(passwordSchema.safeParse('Password123').success).toBe(true);
    const reg = { full_name: 'Mario Rossi', email: 'mario@example.com', password: 'Password123', confirm: 'Password123', privacy: true };
    expect(registerSchema.safeParse(reg).success).toBe(true);
    expect(registerSchema.safeParse({ ...reg, confirm: 'Altra123' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...reg, privacy: false }).success).toBe(false);
  });
});
