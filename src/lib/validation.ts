import { z } from 'zod';

/**
 * Schemi di validazione dei form. Il database applica vincoli equivalenti
 * (CHECK, trigger e funzioni): questi servono a dare errori chiari e immediati.
 */
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data non valida');
const optionalTime = z.union([z.literal(''), z.string().regex(/^\d{2}:\d{2}$/, 'Ora non valida')]);
const title = z.string().trim().min(1, 'Il titolo è obbligatorio').max(200, 'Massimo 200 caratteri');
const description = z.string().max(10000, 'Massimo 10.000 caratteri');

export const assignmentSchema = z
  .object({
    kind: z.enum(['homework', 'test', 'oral']),
    title,
    description,
    subject_id: z.string().uuid().nullable(),
    assigned_on: dayKey,
    due_date: dayKey,
    due_time: optionalTime,
    priority: z.enum(['low', 'normal', 'high']),
  })
  .refine((v) => v.assigned_on <= v.due_date, {
    message: 'La scadenza non può precedere la data di assegnazione',
    path: ['due_date'],
  });
export type AssignmentInput = z.infer<typeof assignmentSchema>;

export const eventSchema = z
  .object({
    kind: z.enum(['event', 'deadline']),
    title,
    description,
    subject_id: z.string().uuid().nullable(),
    start_date: dayKey,
    start_time: optionalTime,
    end_date: z.union([z.literal(''), dayKey]),
    end_time: optionalTime,
    location: z.string().trim().max(200, 'Massimo 200 caratteri'),
    priority: z.enum(['low', 'normal', 'high']),
  })
  .refine((v) => !v.end_date || `${v.end_date}T${v.end_time || '23:59'}` >= `${v.start_date}T${v.start_time || '00:00'}`, {
    message: 'La fine non può precedere l\'inizio',
    path: ['end_date'],
  });
export type EventInput = z.infer<typeof eventSchema>;

export const announcementSchema = z.object({
  title,
  body: z.string().trim().min(1, 'Il testo è obbligatorio').max(20000, 'Massimo 20.000 caratteri'),
  priority: z.enum(['normal', 'important', 'urgent']),
  event_date: z.union([z.literal(''), dayKey]),
});
export type AnnouncementInput = z.infer<typeof announcementSchema>;

export const pollSchema = z
  .object({
    title,
    description: z.string().max(5000, 'Massimo 5.000 caratteri'),
    allow_multiple: z.boolean(),
    max_choices: z.number().int().min(1).nullable(),
    anonymous: z.boolean(),
    close_date: z.union([z.literal(''), dayKey]),
    close_time: optionalTime,
    options: z.array(z.string().trim().max(200, 'Massimo 200 caratteri')),
  })
  .superRefine((v, ctx) => {
    const filled = v.options.filter((o) => o.trim() !== '');
    if (filled.length < 2) ctx.addIssue({ code: 'custom', message: 'Servono almeno due risposte', path: ['options'] });
    if (filled.length > 20) ctx.addIssue({ code: 'custom', message: 'Massimo 20 risposte', path: ['options'] });
    const lower = filled.map((o) => o.trim().toLowerCase());
    if (new Set(lower).size !== lower.length) {
      ctx.addIssue({ code: 'custom', message: 'Le risposte devono essere diverse tra loro', path: ['options'] });
    }
    if (v.allow_multiple && v.max_choices !== null && v.max_choices > filled.length) {
      ctx.addIssue({ code: 'custom', message: 'Il massimo di scelte supera le risposte', path: ['max_choices'] });
    }
  });
export type PollInput = z.infer<typeof pollSchema>;

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Inserisci nome e cognome')
  .max(100, 'Massimo 100 caratteri');

export const passwordSchema = z
  .string()
  .min(8, 'Almeno 8 caratteri')
  .max(72, 'Massimo 72 caratteri')
  .regex(/[A-Za-z]/, 'Deve contenere almeno una lettera')
  .regex(/\d/, 'Deve contenere almeno un numero');

export const registerSchema = z
  .object({
    full_name: fullNameSchema,
    email: z.string().trim().email('Email non valida'),
    password: passwordSchema,
    confirm: z.string(),
    privacy: z.literal(true, { message: 'Devi accettare per continuare' }),
  })
  .refine((v) => v.password === v.confirm, { message: 'Le password non coincidono', path: ['confirm'] });

export const subjectSchema = z.object({
  name: z.string().trim().min(1, 'Il nome è obbligatorio').max(60, 'Massimo 60 caratteri'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colore non valido'),
  sort_order: z.number().int().min(0).max(10000),
});

export const settingsSchema = z.object({
  app_name: z.string().trim().min(1, 'Obbligatorio').max(60, 'Massimo 60 caratteri'),
  class_name: z.string().trim().min(1, 'Obbligatorio').max(60, 'Massimo 60 caratteri'),
  school_name: z.string().trim().max(120, 'Massimo 120 caratteri'),
  school_year: z.string().trim().max(20, 'Massimo 20 caratteri'),
  registrations_open: z.boolean(),
  email_notifications_enabled: z.boolean(),
  max_upload_mb: z.number().int().min(1, 'Minimo 1 MB').max(50, 'Massimo 50 MB'),
});

/** Converte gli errori zod in una mappa campo → messaggio. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export const feedbackSchema = z.object({
  title: z.string().trim().min(3, 'Almeno 3 caratteri').max(120, 'Massimo 120 caratteri'),
  body: z.string().trim().min(1, 'Scrivi un testo').max(2000, 'Massimo 2000 caratteri'),
});
export type FeedbackInput = z.infer<typeof feedbackSchema>;

export const feedbackResponseSchema = z.object({
  status: z.enum(['new', 'in_review', 'accepted', 'rejected']),
  response: z.string().trim().max(1000, 'Massimo 1000 caratteri'),
});
export type FeedbackResponseInput = z.infer<typeof feedbackResponseSchema>;
