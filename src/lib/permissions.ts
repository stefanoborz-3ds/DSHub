import type { Profile, Role } from '@/types/db';

/** Azioni soggette a ruolo. Il database applica le STESSE regole tramite RLS. */
export type Permission =
  | 'content.manage' // compiti, verifiche, eventi, comunicazioni, sondaggi, materiali, materie
  | 'users.approve' // approvare/rifiutare registrazioni
  | 'audit.view' // registro attività
  | 'users.manage' // ruoli, sospensioni, eliminazioni
  | 'settings.manage'; // impostazioni globali

const MATRIX: Record<Role, Permission[]> = {
  student: [],
  representative: ['content.manage', 'users.approve', 'audit.view'],
  admin: ['content.manage', 'users.approve', 'audit.view', 'users.manage', 'settings.manage'],
};

export function can(profile: Pick<Profile, 'role' | 'status'> | null | undefined, permission: Permission): boolean {
  if (!profile || profile.status !== 'approved') return false;
  return MATRIX[profile.role].includes(permission);
}

export const ROLE_LABELS: Record<Role, string> = {
  student: 'Studente',
  representative: 'Rappresentante',
  admin: 'Amministratore',
};
