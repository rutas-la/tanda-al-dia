import Database from 'better-sqlite3';
import { RawDb, serialized, SqlDb } from '../../src/data/db';

type P = (string | number | null)[];

/** better-sqlite3 adapter with the same surface as expo-sqlite's async API. */
export function memoryDb(): SqlDb & { raw: Database.Database } {
  const raw = new Database(':memory:');
  const base: RawDb = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: P = []) {
      const r = raw.prepare(sql).run(...params);
      return { changes: r.changes };
    },
    async getAllAsync<T>(sql: string, params: P = []) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async getFirstAsync<T>(sql: string, params: P = []) {
      const stmt = raw.prepare(sql);
      return ((stmt.reader ? stmt.get(...params) : null) ?? null) as T | null;
    },
  };
  return Object.assign(serialized(base), { raw });
}

export function seqIds() {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

export function fixedClock(start = Date.UTC(2026, 11, 1, 12)) {
  let t = start;
  return () => new Date((t += 1000)).toISOString();
}
