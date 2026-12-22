import { describe, expect, it } from 'vitest';
import { classifyFreshness } from './freshness.service.js';

const now = new Date('2026-11-08T12:00:00Z');
const input = (lastUpdated: string | null, expectedEveryDays = 7) =>
  ({ group: 'Derived' as const, source: 's', hint: 'h', lastUpdated, expectedEveryDays });

describe('classifyFreshness', () => {
  it('is ok within the window and stale after it', () => {
    const [ok, edge, stale] = classifyFreshness([input('2026-11-05'), input('2026-11-01'), input('2026-10-31')], now);
    expect(ok).toMatchObject({ status: 'ok', ageDays: 3 });
    expect(edge).toMatchObject({ status: 'ok', ageDays: 7 });
    expect(stale).toMatchObject({ status: 'stale', ageDays: 8 });
  });

  it('accepts full timestamps and reports never-updated sources as missing', () => {
    const [ts, missing, junk] = classifyFreshness([input('2026-11-07T23:00:00.000Z', 1), input(null), input('not a date')], now);
    expect(ts).toMatchObject({ status: 'ok', ageDays: 0 });
    expect(missing).toMatchObject({ status: 'missing', ageDays: null });
    expect(junk.status).toBe('missing');
  });
});
