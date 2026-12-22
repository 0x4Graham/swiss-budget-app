import { describe, expect, it } from 'vitest';
import { toLocalIsoDate } from './formatDate';

describe('toLocalIsoDate', () => {
  it('uses the local calendar day just after midnight (toISOString would give the previous day east of UTC)', () => {
    expect(toLocalIsoDate(new Date(2026, 0, 1, 0, 30))).toBe('2026-01-01');
  });

  it('zero-pads month and day', () => {
    expect(toLocalIsoDate(new Date(2026, 2, 5, 12))).toBe('2026-03-05');
  });
});
