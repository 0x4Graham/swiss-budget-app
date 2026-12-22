/** The committee's rules: roles, owner policy, and how scores become a stance. No model calls and no database. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const ROLES_DIR = resolve(import.meta.dirname, '../../committee');
const POLICY_FILE = resolve(import.meta.dirname, '../../config/committee-policy.local.json');

export const CRITERIA = ['quality', 'valuation', 'growth', 'risk', 'sentiment'] as const;
export type Criterion = (typeof CRITERIA)[number];
export type Action = 'BUY' | 'HOLD' | 'SELL' | 'ABSTAIN';

const weight = z.number().min(0).max(1);
const rolesSchema = z.array(z.object({
  slug: z.string().regex(/^[a-z-]+$/),
  name: z.string().min(1),
  weights: z.object({ quality: weight, valuation: weight, growth: weight, risk: weight, sentiment: weight })
    .refine((w) => Math.abs(CRITERIA.reduce((sum, c) => sum + w[c], 0) - 1) < 0.001, 'Weights must add up to 1'),
})).refine((roles) => roles.at(-1)?.slug === 'chair', 'The chair must come last');

export type Role = z.infer<typeof rolesSchema>[number] & { mandate: string };

/** The specialists, then the chair. */
export function loadRoles(): Role[] {
  const roles = rolesSchema.parse(JSON.parse(readFileSync(resolve(ROLES_DIR, 'roles.json'), 'utf8')));
  return roles.map((role) => ({ ...role, mandate: readFileSync(resolve(ROLES_DIR, `${role.slug}.md`), 'utf8').trim() }));
}

const policySchema = z.object({
  horizonYears: z.number().int().positive().default(10),
  maxPositionPct: z.number().positive().max(100).nullable().default(null),
  constraints: z.array(z.string()).default([]),
});
export type Policy = z.infer<typeof policySchema>;

export function loadPolicy(file = POLICY_FILE): Policy {
  return policySchema.parse(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
}

export function rulesHash(roles: Role[], policy: Policy): string {
  return createHash('sha256').update(JSON.stringify([roles, policy])).digest('hex');
}

const criterion = (description: string) => z.object({
  score: z.number().min(0).max(10),
  confidence: z.number().min(0).max(1),
  rationale: z.string().describe('One sentence'),
}).describe(description);

/** What every role must answer. */
export const ratingSchema = z.object({
  abstain: z.boolean(),
  abstainReason: z.string().describe('Empty unless abstaining'),
  conclusion: z.string(),
  quality: criterion('10 = exceptionally durable'),
  valuation: criterion('10 = deeply undervalued, 0 = extremely expensive'),
  growth: criterion('10 = strong and durable growth'),
  risk: criterion('10 = little downside, 0 = fragile'),
  sentiment: criterion('10 = uncrowded, 0 = euphoric and crowded'),
  bearCase: z.string().describe('The strongest case against owning it, in two sentences'),
  changeMyMind: z.array(z.string()).describe('Concrete, checkable events that would change the conclusion'),
  missingInformation: z.array(z.string()),
});
export type Rating = z.infer<typeof ratingSchema>;

const MIN_CONFIDENCE = 0.5;
const BUY_FROM = 7;
const SELL_UP_TO = 3.5;

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Score and confidence stay separate: weak evidence leads to ABSTAIN, never to a lower score,
 * so a neutral view held with little confidence cannot turn into a sell.
 */
export function decide(rating: Rating, weights: Role['weights']): { action: Action; score: number; confidence: number } {
  const weighted = (field: 'score' | 'confidence') => round2(CRITERIA.reduce((sum, c) => sum + rating[c][field] * weights[c], 0));
  const score = weighted('score');
  const confidence = weighted('confidence');
  let action: Action = 'HOLD';
  if (rating.abstain || confidence < MIN_CONFIDENCE) action = 'ABSTAIN';
  else if (score >= BUY_FROM) action = 'BUY';
  else if (score <= SELL_UP_TO) action = 'SELL';
  return { action, score, confidence };
}

/** The roles that took a view differ by a standard deviation of a point or more. */
export function isDisputed(votes: { action: Action; score: number }[]): boolean {
  const scores = votes.filter((v) => v.action !== 'ABSTAIN').map((v) => v.score);
  if (scores.length < 2) return false;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  return Math.sqrt(scores.reduce((sum, s) => sum + (s - mean) ** 2, 0) / scores.length) >= 1;
}
