import type { ParsedTransaction } from '../types/index.js';

/**
 * Money arriving in a joint account by bank transfer is one of the owners topping it up,
 * not income: salaries are paid elsewhere. Card refunds keep their own type.
 */
export function markJointTopUps(rows: ParsedTransaction[]): ParsedTransaction[] {
  return rows.map((row) =>
    row.transactionType === 'income' &&
    row.amount > 0 &&
    (row.rawType === 'PAYMENT_TRANSACTION_IN' || row.rawType?.toLowerCase() === 'credit')
      ? { ...row, transactionType: 'transfer', category: 'Internal Transfer', categoryConfidence: 0.9, categorySource: 'rule' }
      : row,
  );
}
