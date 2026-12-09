import { describe, expect, it } from 'vitest';
import {
  GRADING_STATUSES,
  gradingStatusLabel,
  isBackwardMove,
  nextGradingStep,
  noteRequiredFor,
  validateSubmissionDraft,
} from '~/components/admin/grading/grading-status';

describe('grading status helpers', () => {
  it('has a Vietnamese label for every status', () => {
    for (const s of GRADING_STATUSES) {
      expect(gradingStatusLabel(s)).not.toBe(s);
    }
    expect(gradingStatusLabel('RECEIVED')).toBe('Đã nhận thẻ');
  });

  it('detects backward moves along the main flow', () => {
    expect(isBackwardMove('IN_REVIEW', 'RECEIVED')).toBe(true);
    expect(isBackwardMove('RECEIVED', 'IN_REVIEW')).toBe(false);
    expect(isBackwardMove('CANCELLED', 'SUBMITTED')).toBe(true); // re-opening a closed file
    expect(isBackwardMove('SUBMITTED', 'NEEDS_INFO')).toBe(false);
  });

  it('requires a note for backward, cancel and reject', () => {
    expect(noteRequiredFor('GRADED', 'IN_REVIEW')).toBe(true);
    expect(noteRequiredFor('SUBMITTED', 'CANCELLED')).toBe(true);
    expect(noteRequiredFor('SUBMITTED', 'REJECTED')).toBe(true);
    expect(noteRequiredFor('SUBMITTED', 'AWAITING_CARDS')).toBe(false);
    expect(noteRequiredFor('SUBMITTED', 'SUBMITTED')).toBe(false);
  });

  it('suggests the next step of the main flow', () => {
    expect(nextGradingStep('SUBMITTED')).toBe('AWAITING_CARDS');
    expect(nextGradingStep('GRADED')).toBe('CERTIFIED');
    expect(nextGradingStep('COMPLETED')).toBeNull();
    expect(nextGradingStep('CANCELLED')).toBeNull();
  });

  it('validates a submission draft', () => {
    const ok = validateSubmissionDraft({
      userId: 'u1',
      contactName: 'An',
      contactPhone: '0901234567',
      shippingAddress: '1 Lê Lợi',
      items: [{ cardName: 'Pikachu', setName: 'Base' }],
    });
    expect(ok).toEqual({});
    const bad = validateSubmissionDraft({
      userId: '',
      contactName: ' ',
      contactPhone: '12',
      shippingAddress: '',
      items: [{ cardName: '', setName: 'Base' }],
    });
    expect(Object.keys(bad).sort()).toEqual(['contactName', 'contactPhone', 'items.0.cardName', 'shippingAddress', 'userId']);
  });
});
