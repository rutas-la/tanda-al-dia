// Web build = public demo. Uses sql.js (pure JavaScript SQLite, no WebAssembly or special
// headers needed) and keeps the demo notebook in localStorage when the browser allows it.
import { migrate, RawDb, serialized, SqlDb } from '../data/db';
import { Repo } from '../data/repo';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const initSqlJs = require('sql.js/dist/sql-asm.js');

const KEY = 'tanda-demo-db-v1';
let repoPromise: Promise<{ repo: Repo; db: SqlDb }> | null = null;

function load(): Uint8Array | undefined {
  try {
    const b64 = window.localStorage.getItem(KEY);
    if (!b64) return undefined;
    const bin = atob(b64);
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return undefined;
  }
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function openRepo(): Promise<{ repo: Repo; db: SqlDb }> {
  if (!repoPromise) {
    repoPromise = (async () => {
      const SQL = await initSqlJs();
      const native = new SQL.Database(load());
      let timer: ReturnType<typeof setTimeout> | null = null;
      const persist = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          try {
            const bytes: Uint8Array = native.export();
            let bin = '';
            for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            window.localStorage.setItem(KEY, btoa(bin));
          } catch {
            /* storage unavailable: the demo just won't be remembered */
          }
        }, 400);
      };
      const all = <T,>(sql: string, params: (string | number | null)[] = []): T[] => {
        const stmt = native.prepare(sql);
        try {
          stmt.bind(params);
          const rows: T[] = [];
          while (stmt.step()) rows.push(stmt.getAsObject() as T);
          return rows;
        } finally {
          stmt.free();
        }
      };
      const raw: RawDb = {
        async execAsync(sql) {
          native.exec(sql);
          persist();
        },
        async runAsync(sql, params = []) {
          native.run(sql, params);
          persist();
          return { changes: native.getRowsModified() };
        },
        async getAllAsync<T>(sql: string, params: (string | number | null)[] = []) {
          return all<T>(sql, params);
        },
        async getFirstAsync<T>(sql: string, params: (string | number | null)[] = []) {
          return all<T>(sql, params)[0] ?? null;
        },
      };
      const db = serialized(raw);
      await migrate(db);
      return { repo: new Repo(db, uuid), db };
    })();
  }
  return repoPromise;
}
