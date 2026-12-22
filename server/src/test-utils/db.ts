/**
 * Shared helpers for service tests that need a real (temporary) SQLite DB.
 *
 * The DB connection module opens `process.env.DATABASE_PATH` at import time,
 * so each test file must set that env var inside `vi.hoisted` *before* it
 * imports `../db/connection.js` (see `createTempDbDir`). This module never
 * imports the connection itself, so it is safe to import from anywhere.
 */
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type * as schema from '../db/schema.js';

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** Create a temp dir and point DATABASE_PATH at a DB file inside it. Call from `vi.hoisted`. */
export function createTempDbDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `${prefix}-`));
  process.env.DATABASE_PATH = join(dir, 'test.db');
  return dir;
}

export function migrateTestDb(db: BetterSQLite3Database<typeof schema>): void {
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

/** Delete every row from every application table (keeps the migrations journal). */
export function clearAllTables(sqlite: Database.Database): void {
  const tables = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'",
    )
    .all() as { name: string }[];
  sqlite.pragma('foreign_keys = OFF');
  try {
    for (const { name } of tables) sqlite.prepare(`DELETE FROM "${name}"`).run();
    // Reset AUTOINCREMENT counters so ids are predictable per test.
    const hasSeq = sqlite
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'")
      .get();
    if (hasSeq) sqlite.prepare('DELETE FROM sqlite_sequence').run();
  } finally {
    sqlite.pragma('foreign_keys = ON');
  }
}

export function closeAndRemove(sqlite: Database.Database, dir: string): void {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
}
