import { sql, type SQL } from 'drizzle-orm';
import * as schema from '../db/schema.js';

/**
 * Yuh savings pots ("goals") live inside the account: the balance Yuh reports already includes
 * them. Moving money in or out of a pot therefore never changes an account balance.
 */
const POT_RAW_TYPES = ['GOAL_DEPOSIT', 'GOAL_WITHDRAWAL'] as const;

export function isSavingsPotMove(rawType: string | null | undefined): boolean {
  return (POT_RAW_TYPES as readonly string[]).includes(rawType ?? '');
}

/** SQL filter for rows that change an account balance (everything except savings-pot moves). */
export function changesAccountBalance(): SQL {
  return sql`coalesce(${schema.transactions.rawType}, '') not in ('GOAL_DEPOSIT', 'GOAL_WITHDRAWAL')`;
}
