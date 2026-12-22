import { describe, expect, it } from 'vitest';
import { buildMerchantProfiles, isAlwaysWorkMerchant, mayRetype, merchantKey, type HistoryRow } from './merchant-memory.js';

let nextId = 1;
const row = (v: Partial<HistoryRow> & Pick<HistoryRow, 'date'>): HistoryRow => ({
  id: nextId++,
  description: 'desc',
  merchant: 'EKZ',
  category: 'Utilities',
  transactionType: 'spending',
  personalShare: null,
  spreadMonths: null,
  ...v,
});

describe('merchantKey', () => {
  it('normalises case and whitespace, and falls back to the description', () => {
    expect(merchantKey('  Salt  Mobile SA ', 'x')).toBe('salt mobile sa');
    expect(merchantKey(null, 'Twint to  FOO')).toBe('twint to foo');
    expect(merchantKey('   ', 'Bar')).toBe('bar');
  });
});

describe('buildMerchantProfiles', () => {
  it('uses the most recent rows, so a change of mind beats old habit', () => {
    const profiles = buildMerchantProfiles([
      row({ merchant: 'Sam & Robin', date: '2026-08-09', category: 'Groceries' }),
      row({ merchant: 'Sam & Robin', date: '2026-08-22', category: 'Groceries' }),
      row({ merchant: 'Sam & Robin', date: '2026-09-27', category: 'Groceries' }),
      ...['2026-10-27', '2026-10-29', '2026-11-06', '2026-11-07'].map((date) =>
        row({ merchant: 'Sam & Robin', date, category: 'Internal Transfer', transactionType: 'transfer' }),
      ),
    ]);
    const p = profiles.get('sam & robin')!;
    expect(p.category).toBe('Internal Transfer');
    expect(p.agreement).toBe(0.8);
    expect(p.transactionType).toBe('transfer');
  });

  it('gives no profile when recent rows disagree', () => {
    const profiles = buildMerchantProfiles([
      row({ merchant: 'Amazon', date: '2026-01-01', category: 'Shopping' }),
      row({ merchant: 'Amazon', date: '2026-01-02', category: 'Entertainment' }),
    ]);
    expect(profiles.has('amazon')).toBe(false);
  });

  it('ignores uncategorised rows', () => {
    const profiles = buildMerchantProfiles([
      row({ date: '2026-01-01' }),
      row({ date: '2026-02-01', category: null }),
    ]);
    expect(profiles.get('ekz')).toMatchObject({ category: 'Utilities', samples: 1 });
  });

  it('carries the personal share when two of the last three bills were split', () => {
    const profiles = buildMerchantProfiles([
      row({ date: '2026-06-24', personalShare: 0.5 }),
      row({ date: '2026-08-24', personalShare: 0.5 }),
      row({ date: '2026-10-09', personalShare: null }), // imported later, never fixed
    ]);
    expect(profiles.get('ekz')!.personalShare).toBe(0.5);
  });

  it('stops carrying the share once the latest bills are no longer split', () => {
    const profiles = buildMerchantProfiles([
      row({ date: '2026-06-24', personalShare: 0.5 }),
      row({ date: '2026-08-24', personalShare: null }),
      row({ date: '2026-10-09', personalShare: null }),
    ]);
    expect(profiles.get('ekz')!.personalShare).toBeUndefined();
  });

  it('carries a multi-month spread for recurring lumpy bills', () => {
    const profiles = buildMerchantProfiles([
      row({ merchant: 'Parking', date: '2026-02-27', spreadMonths: 3 }),
      row({ merchant: 'Parking', date: '2026-05-27', spreadMonths: 3 }),
    ]);
    expect(profiles.get('parking')!.spreadMonths).toBe(3);
  });

  it('does not infer a type from a single row', () => {
    const profiles = buildMerchantProfiles([row({ date: '2026-01-01', transactionType: 'transfer' })]);
    expect(profiles.get('ekz')!.transactionType).toBeUndefined();
  });
});

describe('mayRetype', () => {
  it('lets history turn misread spending/income into transfers', () => {
    expect(mayRetype('spending', 'transfer', -1000)).toBe(true);
    expect(mayRetype('income', 'transfer', 5000)).toBe(true);
  });
  it('lets a broker debit become an investment', () => {
    expect(mayRetype('spending', 'investment', -1000.5)).toBe(true);
    expect(mayRetype('income', 'investment', 100)).toBe(false);
  });
  it('never flips income and spending', () => {
    expect(mayRetype('income', 'spending', 100)).toBe(false);
    expect(mayRetype('spending', 'income', -100)).toBe(false);
    expect(mayRetype('transfer', 'spending', -100)).toBe(false);
  });
});

describe('work expenses', () => {
  it('carries the work flag only when the latest rows were all work', () => {
    const allWork = buildMerchantProfiles([
      row({ merchant: 'Desk Co', date: '2026-09-21', isWorkRelated: true }),
      row({ merchant: 'Desk Co', date: '2026-10-14', isWorkRelated: true }),
    ]);
    expect(allWork.get('desk co')!.workRelated).toBe(true);
    const mixed = buildMerchantProfiles([
      row({ merchant: 'Cab', date: '2026-09-21', isWorkRelated: true }),
      row({ merchant: 'Cab', date: '2026-10-14', isWorkRelated: false }),
      row({ merchant: 'Cab', date: '2026-10-20', isWorkRelated: true }),
    ]);
    expect(mixed.get('cab')!.workRelated).toBeUndefined();
  });

  it('knows coworking is work on first sight', () => {
    expect(isAlwaysWorkMerchant('Regus', 'REGUS MANAGEMENT, ZURICH')).toBe(true);
    expect(isAlwaysWorkMerchant('Spaces Example', 'x')).toBe(true);
    expect(isAlwaysWorkMerchant('Parking Spaces AG', 'x')).toBe(false);
    expect(isAlwaysWorkMerchant(null, 'Migros')).toBe(false);
  });
});
