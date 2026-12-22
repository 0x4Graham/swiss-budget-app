import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { isSelfTransfer, resetSelfNamePatterns } from './self-transfer.js';

// Fictional stand-ins for the real account-holder names, which live in .env.
// The patterns mirror the real shape: forename/surname in either order, an
// optional middle name, and a hyphenated double-barrelled surname.
const TEST_NAME_PATTERNS = [
  String.raw`sam\s*(alex\s*)?rivera`,
  String.raw`rivera\s*(alex\s*)?sam`,
  String.raw`morgan\s*quill`,
  String.raw`quill[\s-]*hart\s*morgan`,
].join(',');

describe('isSelfTransfer', () => {
  const previous = process.env.SELF_NAME_PATTERNS;

  beforeAll(() => {
    process.env.SELF_NAME_PATTERNS = TEST_NAME_PATTERNS;
    resetSelfNamePatterns();
  });

  afterAll(() => {
    if (previous === undefined) delete process.env.SELF_NAME_PATTERNS;
    else process.env.SELF_NAME_PATTERNS = previous;
    resetSelfNamePatterns();
  });

  it.each([
    'Sam Rivera',
    'Payment from Sam Rivera',
    'SAM ALEX RIVERA',
    'Rivera Sam',
    'Morgan Quill-Hart',
    'Transfer to Revolut',
    'Transfer from ZKB',
    'Virement vers compte epargne',
    'Transfer to Sam rivera (saxo Bank)',
    'Transfer from Saxo Bank',
  ])('returns true for %j', (description) => {
    expect(isSelfTransfer(description)).toBe(true);
  });

  it.each([
    'Acme Corp Salary',
    'Alpine Grocers Zurich',
    'Coffee Corner',
    'Refund from Gadget Hub',
    '',
  ])('returns false for %j', (description) => {
    expect(isSelfTransfer(description)).toBe(false);
  });

  it('matches nothing by name when SELF_NAME_PATTERNS is unset', () => {
    process.env.SELF_NAME_PATTERNS = '';
    resetSelfNamePatterns();
    expect(isSelfTransfer('Sam Rivera')).toBe(false);
    // Bank phrases still work without any configured names.
    expect(isSelfTransfer('Transfer to Revolut')).toBe(true);
    // Funding the own Saxo account is a transfer even when the holder name is not configured.
    expect(isSelfTransfer('Transfer to Sam rivera (saxo Bank)')).toBe(true);

    process.env.SELF_NAME_PATTERNS = TEST_NAME_PATTERNS;
    resetSelfNamePatterns();
  });
});
