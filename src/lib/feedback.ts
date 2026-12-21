import type { FeedbackKind, FeedbackStatus } from '@/types/db';

export interface FeedbackCopy {
  singular: string;
  plural: string;
  create: string;
  mineTitle: string;
  allTitle: string;
  emptyMine: string;
  emptyAll: string;
  intro: string;
  statusLabels: Record<FeedbackStatus, string>;
}

export const FEEDBACK_COPY: Record<FeedbackKind, FeedbackCopy> = {
  suggestion: {
    singular: 'suggerimento',
    plural: 'suggerimenti',
    create: 'Nuovo suggerimento',
    mineTitle: 'I miei suggerimenti',
    allTitle: 'Tutti i suggerimenti',
    emptyMine: 'Non hai ancora inviato suggerimenti.',
    emptyAll: 'Nessun suggerimento ricevuto.',
    intro: 'Proponi idee per migliorare la classe o l’app. Solo tu e i rappresentanti potete leggere i tuoi suggerimenti; qui trovi anche l’esito.',
    statusLabels: { new: 'Ricevuto', in_review: 'In valutazione', accepted: 'Accolto', rejected: 'Non accolto' },
  },
  report: {
    singular: 'segnalazione',
    plural: 'segnalazioni',
    create: 'Nuova segnalazione',
    mineTitle: 'Le mie segnalazioni',
    allTitle: 'Tutte le segnalazioni',
    emptyMine: 'Non hai ancora inviato segnalazioni.',
    emptyAll: 'Nessuna segnalazione ricevuta.',
    intro: 'Segnala ai rappresentanti una situazione in classe. Solo tu e i rappresentanti potete leggere le tue segnalazioni e seguirne lo stato.',
    statusLabels: { new: 'Ricevuta', in_review: 'In esame', accepted: 'Risolta', rejected: 'Archiviata' },
  },
};

export const FEEDBACK_STATUS_STYLES: Record<FeedbackStatus, string> = {
  new: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-600/40',
  in_review: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
  accepted: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30',
  rejected: 'bg-red-50 text-red-800 ring-red-600/20 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30',
};

export const FEEDBACK_STATUSES: FeedbackStatus[] = ['new', 'in_review', 'accepted', 'rejected'];
