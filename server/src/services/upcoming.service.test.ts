import { describe, expect, it, vi } from 'vitest';

vi.mock('../db/connection.js', () => ({ db: {} }));

import { addMonthsClamped, detectRecurring, type LedgerEvent } from './upcoming.service.js';

const ev = (date: string, amountChf: number, merchant: string, over: Partial<LedgerEvent> = {}): LedgerEvent => ({
  date, amountChf, merchant, description: merchant, category: null, transactionType: amountChf < 0 ? 'spending' : 'income', accountId: 1, share: 1, ...over,
});
const monthly = (merchant: string, amount: number, dates: string[], over: Partial<LedgerEvent> = {}) => dates.map((d) => ev(d, amount, merchant, over));
const TODAY = '2026-12-01';

describe('addMonthsClamped', () => {
  it('keeps the day of the month and clamps to short months', () => {
    expect(addMonthsClamped('2026-11-27', 1)).toBe('2026-12-27');
    expect(addMonthsClamped('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsClamped('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonthsClamped('2026-12-01', -26)).toBe('2024-10-01');
  });
});

describe('detectRecurring', () => {
  it('finds a monthly bill and expects it one month after the last payment', () => {
    const [r] = detectRecurring(monthly('Health Insurer', -420.5, ['2026-09-01', '2026-10-01', '2026-10-31', '2026-12-01']), TODAY);
    expect(r).toMatchObject({ name: 'Health Insurer', direction: 'out', cadence: 'monthly', amount: 420.5, lastDate: '2026-12-01', nextDate: '2027-01-01', occurrences: 4 });
  });

  it('accepts two large like payments a quarter apart, at the personal share', () => {
    const [r] = detectRecurring(
      [ev('2026-06-28', -9000, 'Gemeinde Beispiel, Hauptstrasse 1', { share: 0.5 }), ev('2026-09-28', -9000, 'Gemeinde Beispiel, Hauptstrasse 1', { share: 0.5 })],
      TODAY,
    );
    expect(r).toMatchObject({ name: 'Gemeinde Beispiel', cadence: 'quarterly', amount: 9000, personalAmount: 4500, nextDate: '2026-12-28' });
  });

  it('does not call two small payments a pattern', () => {
    expect(detectRecurring(monthly('Kiosk', -20, ['2026-10-01', '2026-11-01']), TODAY)).toEqual([]);
  });

  it('separates two bills from the same payee by amount', () => {
    const dates = ['2026-08-27', '2026-09-27', '2026-10-27', '2026-11-27'];
    const result = detectRecurring([...monthly('Mobile Co', -50, dates), ...monthly('Mobile Co', -40, dates)], TODAY);
    expect(result.map((r) => r.amount).sort()).toEqual([40, 50]);
  });

  it('ignores a day-to-day merchant with irregular visits', () => {
    const dates = ['2026-08-02', '2026-08-05', '2026-08-30', '2026-09-28', '2026-10-01', '2026-11-20'];
    expect(detectRecurring(monthly('Supermarket', -80, dates), TODAY)).toEqual([]);
  });

  it('drops a bill that has stopped', () => {
    expect(detectRecurring(monthly('Old Landlord', -2000, ['2025-10-29', '2025-11-29', '2025-12-29']), TODAY)).toEqual([]);
  });

  it('follows a price change instead of losing the bill', () => {
    const [r] = detectRecurring(
      [...monthly('Streaming', -17.2, ['2026-06-10', '2026-07-10', '2026-08-10']), ...monthly('Streaming', -18.2, ['2026-09-10', '2026-10-10', '2026-11-10'])],
      TODAY,
    );
    expect(r).toMatchObject({ amount: 18.2, nextDate: '2026-12-10' });
  });

  it('detects a yearly bill from two payments', () => {
    const [r] = detectRecurring([ev('2025-01-05', -338, 'Road Tax'), ev('2026-01-05', -338, 'Road Tax')], TODAY);
    expect(r).toMatchObject({ cadence: 'yearly', nextDate: '2027-01-05' });
  });

  it('recognises salary as recurring income', () => {
    const [r] = detectRecurring([ev('2026-10-28', 8000, 'Employer AG'), ev('2026-11-27', 8001, 'Employer AG')], TODAY);
    expect(r).toMatchObject({ direction: 'in', cadence: 'monthly', nextDate: '2026-12-27' });
  });
});
