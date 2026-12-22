import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { and, eq, desc, gte, lte, sum } from 'drizzle-orm';
import { AppError } from '../middleware/error-handler.js';

/**
 * Pillar 3a maximum for employees with a pension fund (BVG), by tax year.
 * Add each new year when the Federal Council publishes it (it moves with AHV pensions).
 */
export const ANNUAL_LIMITS: Readonly<Record<number, number>> = { 2023: 7056, 2024: 7056, 2025: 7258, 2026: 7258 };
export const ANNUAL_LIMIT_2025 = ANNUAL_LIMITS[2025]!;
export const ANNUAL_LIMIT_2026 = ANNUAL_LIMITS[2026]!;
/** Latest published limit; used for forward projections. */
export const ANNUAL_LIMIT = ANNUAL_LIMITS[Math.max(...Object.keys(ANNUAL_LIMITS).map(Number))]!;

/** Limit for a year; years after the last published one reuse it (estimated = true). */
export function annualLimitFor(year: number): { limit: number; estimated: boolean } {
  const years = Object.keys(ANNUAL_LIMITS).map(Number).sort((a, b) => a - b);
  if (ANNUAL_LIMITS[year] !== undefined) return { limit: ANNUAL_LIMITS[year]!, estimated: false };
  const known = years.filter((y) => y <= year).pop() ?? years[0]!;
  return { limit: ANNUAL_LIMITS[known]!, estimated: true };
}

/** Sum of contributions dated in `year` for one account. YTD is derived, so it resets on 1 January. */
async function contributedInYear(accountId: number, year: number): Promise<number> {
  const [row] = await db
    .select({ total: sum(schema.pillar3aContributions.amount) })
    .from(schema.pillar3aContributions)
    .where(and(
      eq(schema.pillar3aContributions.accountId, accountId),
      gte(schema.pillar3aContributions.date, `${year}-01-01`),
      lte(schema.pillar3aContributions.date, `${year}-12-31`),
    ));
  return Number(row?.total ?? 0);
}

export interface CreateAccountData {
  provider: string;
  accountNumber?: string;
  strategy?: string;
  currentBalance?: number;
  linkedToMortgage?: boolean;
  linkedMortgageId?: number;
}

export interface UpdateAccountData {
  provider?: string;
  accountNumber?: string;
  strategy?: string;
  currentBalance?: number;
  linkedToMortgage?: boolean;
  linkedMortgageId?: number | null;
}

export interface AddContributionData {
  amount: number;
  date?: string;
  mortgageTrancheId?: number;
  notes?: string;
}

export async function getAccounts() {
  const year = new Date().getFullYear();
  const accounts = await db.select().from(schema.pillar3a).all();
  return Promise.all(accounts.map(async (a) => ({ ...a, ytdContribution: await contributedInYear(a.id, year) })));
}

export async function createAccount(data: CreateAccountData) {
  const now = new Date().toISOString().split('T')[0];
  const [row] = await db
    .insert(schema.pillar3a)
    .values({
      provider: data.provider,
      accountNumber: data.accountNumber,
      strategy: data.strategy,
      currentBalance: data.currentBalance ?? 0,
      linkedToMortgage: data.linkedToMortgage ?? (data.linkedMortgageId ? true : false),
      linkedMortgageId: data.linkedMortgageId,
      lastUpdated: now,
      annualContribution: 0,
      ytdContribution: 0,
    })
    .returning();

  return row;
}

export async function updateAccount(id: number, data: UpdateAccountData) {
  const existing = await db
    .select()
    .from(schema.pillar3a)
    .where(eq(schema.pillar3a.id, id))
    .get();

  if (!existing) {
    throw new AppError('NOT_FOUND', `Pillar 3a account ${id} not found`, 404);
  }

  const now = new Date().toISOString().split('T')[0];
  const [updated] = await db
    .update(schema.pillar3a)
    .set({ ...data, lastUpdated: now })
    .where(eq(schema.pillar3a.id, id))
    .returning();

  return updated;
}

export async function deleteAccount(id: number) {
  const existing = await db
    .select()
    .from(schema.pillar3a)
    .where(eq(schema.pillar3a.id, id))
    .get();

  if (!existing) {
    throw new AppError('NOT_FOUND', `Pillar 3a account ${id} not found`, 404);
  }

  // Delete contribution history first (FK constraint)
  db.delete(schema.pillar3aContributions)
    .where(eq(schema.pillar3aContributions.accountId, id))
    .run();

  await db.delete(schema.pillar3a).where(eq(schema.pillar3a.id, id));
  return { success: true };
}

export async function addContribution(id: number, data: AddContributionData) {
  const account = await db
    .select()
    .from(schema.pillar3a)
    .where(eq(schema.pillar3a.id, id))
    .get();

  if (!account) {
    throw new AppError('NOT_FOUND', `Pillar 3a account ${id} not found`, 404);
  }

  const now = new Date().toISOString().split('T')[0];
  const date = data.date ?? now;

  // Insert individual contribution record
  await db.insert(schema.pillar3aContributions).values({
    accountId: id,
    date,
    amount: data.amount,
    mortgageTrancheId: data.mortgageTrancheId,
    notes: data.notes,
  });

  // Year totals are derived from contribution rows (a back-dated contribution counts to its own year).
  const currentYear = new Date().getFullYear();
  const newYtd = await contributedInYear(id, currentYear);
  const newAnnual = newYtd;
  const newBalance = (account.currentBalance ?? 0) + data.amount;

  // The limit is per person: compare against this person's accounts (same excluded flag) for that year.
  const contributionYear = Number(date.slice(0, 4));
  const peers = (await db.select().from(schema.pillar3a).all()).filter((a) => !!a.isExcluded === !!account.isExcluded);
  let yearTotal = 0;
  for (const a of peers) yearTotal += await contributedInYear(a.id, contributionYear);
  const { limit } = annualLimitFor(contributionYear);
  const limitWarning = yearTotal > limit
    ? `${contributionYear} contributions total CHF ${yearTotal.toFixed(2)}, above the CHF ${limit} limit.`
    : undefined;

  const [updated] = await db
    .update(schema.pillar3a)
    .set({
      ytdContribution: newYtd,
      annualContribution: newAnnual,
      currentBalance: newBalance,
      lastUpdated: now,
    })
    .where(eq(schema.pillar3a.id, id))
    .returning();

  return limitWarning ? { ...updated!, limitWarning } : updated;
}

export async function getContributions(accountId: number) {
  return db
    .select()
    .from(schema.pillar3aContributions)
    .where(eq(schema.pillar3aContributions.accountId, accountId))
    .orderBy(desc(schema.pillar3aContributions.date))
    .all();
}

export async function getAnnualLimit() {
  const year = new Date().getFullYear();
  return { year, ...annualLimitFor(year) };
}

/** Get all 3a accounts linked to any mortgage tranche (for projection calculations). */
export async function getLinkedAccounts() {
  return db
    .select()
    .from(schema.pillar3a)
    .where(eq(schema.pillar3a.linkedToMortgage, true))
    .all();
}
