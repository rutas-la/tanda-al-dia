import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import { migrate, serialized, SqlDb } from '../data/db';
import { Repo } from '../data/repo';

let repoPromise: Promise<{ repo: Repo; db: SqlDb }> | null = null;

export function openRepo(): Promise<{ repo: Repo; db: SqlDb }> {
  if (!repoPromise) {
    repoPromise = (async () => {
      const native = await SQLite.openDatabaseAsync('tanda.db');
      await native.execAsync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
      const db: SqlDb = serialized({
        execAsync: (sql) => native.execAsync(sql),
        runAsync: async (sql, params = []) => {
          const r = await native.runAsync(sql, params);
          return { changes: r.changes };
        },
        getAllAsync: (sql, params = []) => native.getAllAsync(sql, params),
        getFirstAsync: (sql, params = []) => native.getFirstAsync(sql, params),
      });
      await migrate(db);
      return { repo: new Repo(db, () => Crypto.randomUUID()), db };
    })();
  }
  return repoPromise;
}
