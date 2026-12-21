import type { ExtraRole, Profile, Role } from '@/types/db';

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

export const EXTRA_ROLES: ExtraRole[] = ['chat_moderator', 'material_moderator', 'green_manager'];

export const EXTRA_ROLE_LABELS: Record<ExtraRole, string> = {
  chat_moderator: 'Moderatore chat',
  material_moderator: 'Moderatore materiale',
  green_manager: 'Green manager',
};

export const EXTRA_ROLE_DESCRIPTIONS: Record<ExtraRole, string> = {
  chat_moderator: 'Può eliminare i messaggi della chat di classe.',
  material_moderator: 'Può rimuovere e rinominare i materiali non idonei.',
  green_manager: 'Ruolo simbolico, senza permessi aggiuntivi.',
};

export const EXTRA_ROLE_STYLES: Record<ExtraRole, string> = {
  chat_moderator: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  material_moderator: 'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300',
  green_manager: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
};
