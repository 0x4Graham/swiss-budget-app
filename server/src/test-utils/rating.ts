import type { Rating } from '../services/committee-rules.js';

/** An invented committee answer with the same score and confidence on every criterion. */
export function makeRating(score: number, confidence: number, overrides: Partial<Rating> = {}): Rating {
  const criterion = { score, confidence, rationale: 'Invented.' };
  return {
    abstain: false, abstainReason: '', conclusion: 'Invented conclusion.',
    quality: criterion, valuation: criterion, growth: criterion, risk: criterion, sentiment: criterion,
    bearCase: 'Invented bear case.', changeMyMind: ['An invented event'], missingInformation: [],
    ...overrides,
  };
}
