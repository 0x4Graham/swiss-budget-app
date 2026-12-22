/**
 * Seed script: Insert the Pillar 3a accounts linked to the mortgage for
 * indirect amortization.
 *
 * Providers, balances and contributions come from
 * `server/config/property.local.json`, which is gitignored. See
 * `property.example.json` for the shape.
 *
 * Run with: npx tsx src/db/seed-pillar3a.ts
 */
import { db, sqlite } from './connection.js';
import * as schema from './schema.js';
import { eq } from 'drizzle-orm';
import { loadPropertyConfig } from './property-config.js';

const cfg = loadPropertyConfig();

async function seed() {
  // Find the SARON tranche to link to
  const saronTranche = await db
    .select()
    .from(schema.mortgage)
    .where(eq(schema.mortgage.rateType, 'saron'))
    .get();

  if (!saronTranche) {
    console.error('No SARON mortgage tranche found. Run seed-mortgage.ts first.');
    sqlite.close();
    process.exit(1);
  }

  console.log(`Found SARON tranche (id=${saronTranche.id}): CHF ${saronTranche.principal.toLocaleString('de-CH')}\n`);

  // Clear existing pillar 3a data (contributions first due to FK)
  db.delete(schema.pillar3aContributions).run();
  db.delete(schema.pillar3a).run();
  console.log('Cleared existing Pillar 3a data.\n');

  const { provider, strategy, annualLimit, accounts } = cfg.pillar3a;
  let totalBalance = 0;

  for (const acct of accounts) {
    const [row] = await db.insert(schema.pillar3a).values({
      provider,
      accountNumber: acct.accountNumber,
      strategy,
      currentBalance: acct.currentBalance,
      linkedToMortgage: true,
      linkedMortgageId: saronTranche.id,
      lastUpdated: acct.lastUpdated,
      annualContribution: acct.annualContribution,
      ytdContribution: acct.ytdContribution,
    }).returning();

    for (const c of acct.contributions) {
      await db.insert(schema.pillar3aContributions).values({
        accountId: row!.id,
        date: c.date,
        amount: c.amount,
        mortgageTrancheId: saronTranche.id,
        notes: c.notes,
      });
    }

    totalBalance += acct.currentBalance;

    console.log(`${acct.accountNumber} (id=${row!.id}): ${provider} — CHF ${acct.currentBalance.toLocaleString('de-CH')}`);
    console.log(`  YTD contribution: CHF ${acct.ytdContribution.toLocaleString('de-CH')} / CHF ${annualLimit.toLocaleString('de-CH')}`);
    console.log(`  ${acct.contributions.length} contribution records seeded`);
    console.log(`  Linked to mortgage tranche ${saronTranche.id} (SARON)`);
  }

  const maxAnnual = annualLimit * accounts.length;

  console.log(`\n--- Summary ---`);
  console.log(`Total 3a balance:      CHF ${totalBalance.toLocaleString('de-CH')}`);
  console.log(`Annual amortization:   ${accounts.length} × CHF ${annualLimit.toLocaleString('de-CH')} = CHF ${maxAnnual.toLocaleString('de-CH')}/year`);
  console.log(`Linked to tranche:     #${saronTranche.id} (SARON, CHF ${saronTranche.principal.toLocaleString('de-CH')})`);

  sqlite.close();
}

seed().catch(console.error);
