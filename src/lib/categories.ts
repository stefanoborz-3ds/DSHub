import {
  BookOpen,
  ClipboardCheck,
  Mic,
  CalendarDays,
  Flag,
  Megaphone,
  type LucideIcon,
} from 'lucide-react';
import type { AnnouncementPriority, CalendarCategory, FileCategory, Priority } from '@/types/db';

export interface CategoryMeta {
  label: string;
  plural: string;
  icon: LucideIcon;
  /** Pallino/indicatore */
  dot: string;
  /** Badge tenue */
  badge: string;
  /** Elemento nel calendario */
  chip: string;
}

/** Ogni categoria ha colore e icona propri (anche per chi non distingue i colori). */
export const CATEGORY_META: Record<CalendarCategory, CategoryMeta> = {
  homework: {
    label: 'Compito',
    plural: 'Compiti',
    icon: BookOpen,
    dot: 'bg-sky-500',
    badge: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/20',
    chip: 'bg-sky-50 text-sky-800 border-l-sky-500 dark:bg-sky-500/10 dark:text-sky-200',
  },
  test: {
    label: 'Verifica',
    plural: 'Verifiche',
    icon: ClipboardCheck,
    dot: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/20',
    chip: 'bg-rose-50 text-rose-800 border-l-rose-500 dark:bg-rose-500/10 dark:text-rose-200',
  },
  oral: {
    label: 'Interrogazione',
    plural: 'Interrogazioni',
    icon: Mic,
    dot: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20',
    chip: 'bg-amber-50 text-amber-900 border-l-amber-500 dark:bg-amber-500/10 dark:text-amber-200',
  },
  event: {
    label: 'Evento',
    plural: 'Eventi',
    icon: CalendarDays,
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20',
    chip: 'bg-emerald-50 text-emerald-800 border-l-emerald-500 dark:bg-emerald-500/10 dark:text-emerald-200',
  },
  deadline: {
    label: 'Scadenza',
    plural: 'Scadenze',
    icon: Flag,
    dot: 'bg-violet-500',
    badge: 'bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/20',
    chip: 'bg-violet-50 text-violet-800 border-l-violet-500 dark:bg-violet-500/10 dark:text-violet-200',
  },
  announcement: {
    label: 'Comunicazione',
    plural: 'Comunicazioni',
    icon: Megaphone,
    dot: 'bg-zinc-500',
    badge: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-500/10 dark:text-zinc-300 dark:ring-zinc-400/20',
    chip: 'bg-zinc-100 text-zinc-800 border-l-zinc-500 dark:bg-zinc-500/10 dark:text-zinc-200',
  },
};

export const CALENDAR_CATEGORIES: CalendarCategory[] = ['homework', 'test', 'oral', 'event', 'deadline', 'announcement'];

export const PRIORITY_LABELS: Record<Priority, string> = { low: 'Bassa', normal: 'Normale', high: 'Alta' };

export const ANNOUNCEMENT_PRIORITY: Record<AnnouncementPriority, { label: string; badge: string }> = {
  normal: { label: 'Normale', badge: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-600/40' },
  important: { label: 'Importante', badge: 'bg-amber-50 text-amber-800 ring-amber-600/30 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/30' },
  urgent: { label: 'Urgente', badge: 'bg-red-600 text-white ring-red-700 dark:bg-red-500 dark:ring-red-400' },
};

export const FILE_CATEGORY_LABELS: Record<FileCategory, string> = {
  notes: 'Appunti',
  exercises: 'Esercizi',
  slides: 'Presentazioni',
  tests: 'Verifiche e simulazioni',
  other: 'Altro',
};

export const REMINDER_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 15, label: '15 minuti prima' },
  { value: 60, label: '1 ora prima' },
  { value: 1440, label: '24 ore prima' },
  { value: 2880, label: '48 ore prima' },
  { value: 10080, label: '7 giorni prima' },
];
