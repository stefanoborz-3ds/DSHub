import { describe, expect, it } from 'vitest';
import { errorMessage } from '../errors';
import { can } from '../permissions';

describe('errorMessage', () => {
  it('traduce gli errori noti', () => {
    expect(errorMessage(new Error('Invalid login credentials'))).toBe('Email o password non corretti.');
    expect(errorMessage({ message: 'new row violates row-level security policy for table "x"', code: '42501' })).toMatch(/permessi/);
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/connessione/);
  });
  it('mostra così come sono i messaggi delle funzioni SQL dell’app', () => {
    expect(errorMessage({ message: 'Il sondaggio è chiuso', code: 'P0001' })).toBe('Il sondaggio è chiuso');
  });
  it('non espone messaggi tecnici sconosciuti', () => {
    expect(errorMessage(new Error('relation "foo" does not exist'))).toBe('Si è verificato un errore imprevisto. Riprova.');
    expect(errorMessage(null)).toBe('Si è verificato un errore imprevisto. Riprova.');
  });
});

describe('permessi', () => {
  const p = (role: 'student' | 'representative' | 'admin', status: 'approved' | 'pending' | 'suspended' = 'approved') => ({ role, status });
  it('studente: nessun permesso di gestione', () => {
    for (const perm of ['content.manage', 'users.approve', 'audit.view', 'users.manage', 'settings.manage'] as const) {
      expect(can(p('student'), perm)).toBe(false);
    }
  });
  it('rappresentante: contenuti, approvazioni e registro, non utenti/impostazioni', () => {
    expect(can(p('representative'), 'content.manage')).toBe(true);
    expect(can(p('representative'), 'users.approve')).toBe(true);
    expect(can(p('representative'), 'audit.view')).toBe(true);
    expect(can(p('representative'), 'users.manage')).toBe(false);
    expect(can(p('representative'), 'settings.manage')).toBe(false);
  });
  it('amministratore: tutto', () => {
    expect(can(p('admin'), 'settings.manage')).toBe(true);
    expect(can(p('admin'), 'users.manage')).toBe(true);
  });
  it('account non approvati o sospesi non hanno permessi, qualunque sia il ruolo', () => {
    expect(can(p('admin', 'suspended'), 'content.manage')).toBe(false);
    expect(can(p('representative', 'pending'), 'content.manage')).toBe(false);
    expect(can(null, 'content.manage')).toBe(false);
  });
});

describe('ruoli aggiuntivi', () => {
  it('ogni ruolo ha etichetta, descrizione e stile', async () => {
    const { EXTRA_ROLES, EXTRA_ROLE_DESCRIPTIONS, EXTRA_ROLE_LABELS, EXTRA_ROLE_STYLES } = await import('../permissions');
    expect(EXTRA_ROLES).toHaveLength(3);
    for (const r of EXTRA_ROLES) {
      expect(EXTRA_ROLE_LABELS[r]).toBeTruthy();
      expect(EXTRA_ROLE_DESCRIPTIONS[r]).toBeTruthy();
      expect(EXTRA_ROLE_STYLES[r]).toBeTruthy();
    }
  });
});
