import type { ParsedTransaction, ParseError } from '../types/index.js';

export interface ParseResult {
  transactions: ParsedTransaction[];
  errors: ParseError[];
  summary?: {
    totalValue?: number;
    performanceMwr?: number;
    absolutePerformance?: number;
  };
}
