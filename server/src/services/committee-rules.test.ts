import { describe, expect, it } from 'vitest';
import { decide, isDisputed, loadPolicy, loadRoles, rulesHash, type Rating } from './committee-rules.js';
import { makeRating } from '../test-utils/rating.js';

const weights = { quality: 0.2, valuation: 0.2, growth: 0.2, risk: 0.2, sentiment: 0.2 };
const action = (score: number, confidence: number, o: Partial<Rating> = {}) => decide(makeRating(score, confidence, o), weights).action;

describe('decide', () => {
  it('turns the weighted score into a stance', () => {
    expect([action(7, 0.8), action(6.9, 0.8), action(3.6, 0.8), action(3.5, 0.8)]).toEqual(['BUY', 'HOLD', 'HOLD', 'SELL']);
  });

  it('abstains on weak evidence instead of lowering the score', () => {
    expect(decide(makeRating(8, 0.4), weights)).toEqual({ action: 'ABSTAIN', score: 8, confidence: 0.4 });
    expect(action(1, 0.49)).toBe('ABSTAIN');
  });

  it('respects a role that abstains', () => {
    expect(action(9, 0.9, { abstain: true })).toBe('ABSTAIN');
  });
});

describe('isDisputed', () => {
  it('compares only the roles that took a view', () => {
    expect(isDisputed([{ action: 'BUY', score: 8 }, { action: 'HOLD', score: 5 }])).toBe(true);
    expect(isDisputed([{ action: 'BUY', score: 7.5 }, { action: 'BUY', score: 7 }])).toBe(false);
    expect(isDisputed([{ action: 'BUY', score: 8 }, { action: 'ABSTAIN', score: 1 }])).toBe(false);
  });
});

describe('roles and policy', () => {
  it('loads four specialists and then the chair', () => {
    const roles = loadRoles();
    expect(roles.map((r) => r.slug)).toEqual(['quality-value', 'growth', 'skeptic', 'portfolio-risk', 'chair']);
    expect(roles.every((r) => r.mandate.length > 0)).toBe(true);
  });

  it('uses defaults without a policy file, and changes the hash with the policy', () => {
    const policy = loadPolicy('/nonexistent.json');
    expect(policy).toEqual({ horizonYears: 10, maxPositionPct: null, constraints: [] });
    expect(rulesHash(loadRoles(), policy)).not.toBe(rulesHash(loadRoles(), { ...policy, maxPositionPct: 10 }));
  });
});
