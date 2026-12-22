import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';

export async function listReportSnapshots() {
  return db
    .select()
    .from(schema.reportSnapshots)
    .orderBy(desc(schema.reportSnapshots.year), desc(schema.reportSnapshots.month))
    .all();
}

export async function getReportSnapshot(year: number, month: number) {
  const [row] = await db
    .select()
    .from(schema.reportSnapshots)
    .where(and(eq(schema.reportSnapshots.year, year), eq(schema.reportSnapshots.month, month)))
    .limit(1);
  return row ?? null;
}

export async function saveReportSnapshot(data: {
  year: number;
  month: number;
  title: string;
  summary: unknown;
  report: unknown;
  notes?: string | null;
}) {
  const [row] = await db
    .insert(schema.reportSnapshots)
    .values({
      year: data.year,
      month: data.month,
      title: data.title,
      summaryJson: JSON.stringify(data.summary),
      reportJson: JSON.stringify(data.report),
      notes: data.notes ?? null,
      createdAt: new Date().toISOString(),
    })
    .onConflictDoUpdate({
      target: [schema.reportSnapshots.year, schema.reportSnapshots.month],
      set: {
        title: data.title,
        summaryJson: JSON.stringify(data.summary),
        reportJson: JSON.stringify(data.report),
        notes: data.notes ?? null,
        createdAt: new Date().toISOString(),
      },
    })
    .returning();

  return row;
}
