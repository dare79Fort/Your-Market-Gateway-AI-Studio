// Thin synchronous-to-async adapter so shared YmgAsyncDb services run identically
// on Express (better-sqlite3) and Cloudflare Workers (D1).

import type Database from 'better-sqlite3';
import type { YmgAsyncDb, YmgRunResult } from '../../worker/db.ts';

function normalizeParam(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

export function createSqliteAsyncAdapter(db: Database.Database): YmgAsyncDb {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      const stmt = db.prepare(sql);
      const row = params.length > 0 ? stmt.get(...params.map(normalizeParam)) : stmt.get();
      return (row as T | undefined) ?? undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      const stmt = db.prepare(sql);
      const rows = params.length > 0 ? stmt.all(...params.map(normalizeParam)) : stmt.all();
      return Array.isArray(rows) ? (rows as T[]) : [];
    },
    async run(sql: string, ...params: unknown[]): Promise<YmgRunResult> {
      const stmt = db.prepare(sql);
      const res = params.length > 0 ? stmt.run(...params.map(normalizeParam)) : stmt.run();
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowid: Number(res.lastInsertRowid ?? 0),
      };
    },
    async batch(statements: Array<{ sql: string; params?: unknown[] }>): Promise<void> {
      const tx = db.transaction(() => {
        for (const s of statements) {
          const stmt = db.prepare(s.sql);
          if (s.params && s.params.length > 0) {
            stmt.run(...s.params.map(normalizeParam));
          } else {
            stmt.run();
          }
        }
      });
      tx();
    },
  };
}
