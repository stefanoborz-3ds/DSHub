import { describe, expect, it } from 'vitest';
import { FEEDBACK_COPY, FEEDBACK_STATUSES, FEEDBACK_STATUS_STYLES } from '../feedback';
import { feedbackResponseSchema, feedbackSchema } from '../validation';

describe('feedback', () => {
  it('ogni tipo ha un’etichetta per ogni stato', () => {
    for (const kind of ['suggestion', 'report'] as const) {
      for (const status of FEEDBACK_STATUSES) {
        expect(FEEDBACK_COPY[kind].statusLabels[status]).toBeTruthy();
        expect(FEEDBACK_STATUS_STYLES[status]).toBeTruthy();
      }
    }
  });

  it('valida titolo e testo', () => {
    expect(feedbackSchema.safeParse({ title: 'ab', body: 'x' }).success).toBe(false);
    expect(feedbackSchema.safeParse({ title: 'Più laboratori', body: '   ' }).success).toBe(false);
    expect(feedbackSchema.safeParse({ title: 'Più laboratori', body: 'Servono' }).success).toBe(true);
  });

  it('limita la risposta a 1000 caratteri', () => {
    expect(feedbackResponseSchema.safeParse({ status: 'accepted', response: 'a'.repeat(1001) }).success).toBe(false);
    expect(feedbackResponseSchema.safeParse({ status: 'accepted', response: '' }).success).toBe(true);
  });
});
