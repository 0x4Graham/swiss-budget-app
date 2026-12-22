import { describe, it, expect } from 'vitest';
import { parseSwissNumber, round2, parseAmount } from './currency.js';

// These tests document CURRENT behavior of parseSwissNumber.

describe('parseSwissNumber', () => {
  it("parses Swiss apostrophe-grouped numbers: \"1'234.56\" -> 1234.56", () => {
    expect(parseSwissNumber("1'234.56")).toBe(1234.56);
  });

  it('parses plain decimal numbers: "100.50" -> 100.5', () => {
    expect(parseSwissNumber('100.50')).toBe(100.5);
  });

  it("parses negative amounts: \"-1'000.25\" -> -1000.25", () => {
    expect(parseSwissNumber("-1'000.25")).toBe(-1000.25);
  });

  it('strips commas as thousands separators: "1,234.56" -> 1234.56', () => {
    // Note: commas are removed entirely, so a European decimal comma like
    // "100,50" would parse as 10050 — current (documented) behavior.
    expect(parseSwissNumber('1,234.56')).toBe(1234.56);
  });
});

describe('round2', () => {
  it('rounds to 2 decimal places', () => {
    expect(round2(1.234)).toBe(1.23);
    expect(round2(1.236)).toBe(1.24);
    expect(round2(-2.499)).toBe(-2.5);
  });
});

describe('parseAmount', () => {
  it.each([
    ["1'234.50", 1234.5], ['1,234.50', 1234.5], ['1.234,50', 1234.5], ['1234,50', 1234.5], ['-12.30', -12.3],
    ['1,234', 1234], ['1,234,567.80', 1234567.8], ['1.234.567', 1234567], ['0,5', 0.5], ['\u22125.00', -5], ['', NaN],
  ])('%s', (text, expected) => {
    expect(parseAmount(text)).toEqual(expected);
  });
});
