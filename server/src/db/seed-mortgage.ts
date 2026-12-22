/**
 * Seed script: Insert the ZKB mortgage structure.
 *
 * All figures — property name, prices, tranches and rates — come from
 * `server/config/property.local.json`, which is gitignored. See
 * `property.example.json` for the shape.
 *
 * Run with: npx tsx src/db/seed-mortgage.ts
 */
import { db, sqlite } from './connection.js';
import * as schema from './schema.js';
import { loadPropertyConfig } from './property-config.js';

const cfg = loadPropertyConfig();

async function seed() {
  // Clear existing data (pillar3a has FK to mortgage)
  db.delete(schema.pillar3a).run();
  db.delete(schema.amortizationLog).run();
  db.delete(schema.mortgage).run();

  console.log('Cleared existing mortgage + pillar 3a data.\n');

  let totalPrincipal = 0;
  let totalMonthlyInterest = 0;

  for (const t of cfg.tranches) {
    // SARON tranches store the margin in interestRate, so monthly interest has
    // to use the estimated all-in rate instead.
    const interestBasis = t.estimatedFullRate ?? t.interestRate;
    const monthlyInterest = Math.round((t.principal * interestBasis / 12) * 100) / 100;

    const [row] = await db.insert(schema.mortgage).values({
      propertyName: cfg.propertyName,
      propertyValue: cfg.currentMarketValue,
      purchasePrice: cfg.purchasePrice,
      tranche: t.tranche,
      principal: t.principal,
      interestRate: t.interestRate,
      rateType: t.rateType,
      fixedRateEndDate: t.fixedRateEndDate,
      startDate: t.startDate,
      monthlyInterest,
      ownershipShare: cfg.ownershipShare,
    }).returning();

    totalPrincipal += t.principal;
    totalMonthlyInterest += row!.monthlyInterest ?? 0;

    const rateLabel = t.rateType === 'saron'
      ? `SARON+${(t.interestRate * 100).toFixed(1)}% (est. ${(interestBasis * 100).toFixed(2)}%)`
      : `${(t.interestRate * 100).toFixed(3)}% fixed → ${t.fixedRateEndDate?.slice(0, 4) ?? 'open'}`;
    console.log(`Tranche ${t.tranche} (id=${row!.id}): CHF ${t.principal.toLocaleString('de-CH')} @ ${rateLabel}`);
  }

  // Summary
  const yourEquity = (cfg.currentMarketValue - totalPrincipal) * cfg.ownershipShare;
  const twoThirdsTarget = Math.round(cfg.currentMarketValue * 2 / 3);
  const mustAmortize = Math.max(0, totalPrincipal - twoThirdsTarget);

  console.log(`\n--- Summary ---`);
  console.log(`Purchase price:        CHF ${cfg.purchasePrice.toLocaleString('de-CH')}`);
  console.log(`Current market value:  CHF ${cfg.currentMarketValue.toLocaleString('de-CH')}`);
  console.log(`Total mortgage:        CHF ${totalPrincipal.toLocaleString('de-CH')}`);
  console.log(`LTV:                   ${(totalPrincipal / cfg.currentMarketValue * 100).toFixed(1)}%`);
  console.log(`2/3 LTV target:        CHF ${twoThirdsTarget.toLocaleString('de-CH')} (${(twoThirdsTarget / cfg.currentMarketValue * 100).toFixed(1)}%)`);
  console.log(`Must amortize:         CHF ${mustAmortize.toLocaleString('de-CH')}`);
  console.log(`Your equity (${cfg.ownershipShare * 100}%):    CHF ${yourEquity.toLocaleString('de-CH')}`);
  console.log(`Monthly interest:      CHF ${totalMonthlyInterest.toFixed(2)}`);
  console.log(`Quarterly interest:    CHF ${(totalMonthlyInterest * 3).toFixed(2)}`);
  console.log(`Amortization:          CHF ${cfg.annualAmortization.toLocaleString('de-CH')}/year (indirect via 2× Pillar 3a)`);

  sqlite.close();
}

seed().catch(console.error);
