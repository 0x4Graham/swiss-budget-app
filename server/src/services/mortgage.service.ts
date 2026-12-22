import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { eq, desc } from 'drizzle-orm';
import { AppError } from '../middleware/error-handler.js';
import { getLinkedAccounts, ANNUAL_LIMIT } from './pillar3a.service.js';

export interface CreateMortgageData {
  propertyName?: string;
  propertyValue?: number;
  purchasePrice?: number;
  tranche?: number;
  principal: number;
  interestRate: number;
  rateType?: string;
  fixedRateEndDate?: string;
  startDate: string;
  ownershipShare?: number;
}

export interface UpdateMortgageData {
  propertyName?: string;
  propertyValue?: number;
  purchasePrice?: number;
  tranche?: number;
  principal?: number;
  interestRate?: number;
  rateType?: string;
  fixedRateEndDate?: string;
  startDate?: string;
  ownershipShare?: number;
}

export interface AddAmortizationData {
  date: string;
  amount: number;
  type: string;
  notes?: string;
}

export interface ProjectionRow {
  year: number;
  outstanding: number;
  contribution: number;
  ltv: number;
}

export async function getMortgage() {
  return db.select().from(schema.mortgage).all();
}

export async function createMortgage(data: CreateMortgageData) {
  const monthlyInterest = (data.principal * data.interestRate) / 12;

  const [row] = await db
    .insert(schema.mortgage)
    .values({
      propertyName: data.propertyName,
      propertyValue: data.propertyValue,
      purchasePrice: data.purchasePrice,
      tranche: data.tranche,
      principal: data.principal,
      interestRate: data.interestRate,
      rateType: data.rateType,
      fixedRateEndDate: data.fixedRateEndDate,
      startDate: data.startDate,
      monthlyInterest,
      ownershipShare: data.ownershipShare,
    })
    .returning();

  return row;
}

export async function updateMortgage(id: number, data: UpdateMortgageData) {
  const existing = await db
    .select()
    .from(schema.mortgage)
    .where(eq(schema.mortgage.id, id))
    .get();

  if (!existing) {
    throw new AppError('NOT_FOUND', `Mortgage tranche ${id} not found`, 404);
  }

  const principal = data.principal ?? existing.principal;
  const interestRate = data.interestRate ?? existing.interestRate;
  const monthlyInterest = (principal * interestRate) / 12;

  const [updated] = await db
    .update(schema.mortgage)
    .set({ ...data, monthlyInterest })
    .where(eq(schema.mortgage.id, id))
    .returning();

  return updated;
}

export async function getAmortizationLog(mortgageId: number) {
  return db
    .select()
    .from(schema.amortizationLog)
    .where(eq(schema.amortizationLog.mortgageId, mortgageId))
    .orderBy(desc(schema.amortizationLog.date))
    .all();
}

export async function addAmortization(mortgageId: number, data: AddAmortizationData) {
  const tranche = await db
    .select()
    .from(schema.mortgage)
    .where(eq(schema.mortgage.id, mortgageId))
    .get();

  if (!tranche) {
    throw new AppError('NOT_FOUND', `Mortgage tranche ${mortgageId} not found`, 404);
  }

  const [logEntry] = await db
    .insert(schema.amortizationLog)
    .values({
      mortgageId,
      date: data.date,
      amount: data.amount,
      type: data.type,
      notes: data.notes,
    })
    .returning();

  // Reduce principal for direct amortization payments
  if (data.type === 'direct' || data.type === 'amortization') {
    const newPrincipal = Math.max(0, tranche.principal - data.amount);
    const newMonthlyInterest = (newPrincipal * tranche.interestRate) / 12;
    await db
      .update(schema.mortgage)
      .set({ principal: newPrincipal, monthlyInterest: newMonthlyInterest })
      .where(eq(schema.mortgage.id, mortgageId));
  }

  return logEntry;
}

export async function getProjection(): Promise<ProjectionRow[]> {
  const tranches = await getMortgage();
  if (tranches.length === 0) return [];

  // Property value from first tranche that has it set
  const propertyValue =
    tranches.find((t) => t.propertyValue)?.propertyValue ?? 0;

  // Amortizable tranches are anything above tranche 1 (2nd and 3rd mortgage)
  const amortizablePrincipal = tranches
    .filter((t) => (t.tranche ?? 1) > 1)
    .reduce((sum, t) => sum + t.principal, 0);

  // Look up linked 3a accounts for indirect amortization
  const linked3aAccounts = await getLinkedAccounts();
  // Annual amortization = the 3a limit for each person paying in. The limit is per person, not
  // per account; accounts marked excluded belong to the partner. One person if none are linked.
  const people = new Set(linked3aAccounts.map((a) => !!a.isExcluded)).size;
  const annualContribution = Math.max(1, people) * ANNUAL_LIMIT;
  const annualAmortization = amortizablePrincipal > 0 ? annualContribution : 0;

  const rows: ProjectionRow[] = [];
  const currentYear = new Date().getFullYear();
  const firstMortgagePrincipal = tranches
    .filter((t) => (t.tranche ?? 1) === 1)
    .reduce((sum, t) => sum + t.principal, 0);
  let amortizableRemaining = amortizablePrincipal;

  for (let i = 0; i <= 30; i++) {
    const outstanding = firstMortgagePrincipal + Math.max(0, amortizableRemaining);
    const ltv = propertyValue > 0 ? (outstanding / propertyValue) * 100 : 0;
    rows.push({
      year: currentYear + i,
      outstanding,
      contribution: annualContribution,
      ltv: Math.max(0, ltv),
    });
    // Stop after the row where the amortisable part reaches zero (that payoff year is included).
    if (amortizableRemaining <= 0) break;
    amortizableRemaining -= annualAmortization;
  }

  return rows;
}
