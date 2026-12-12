export type SqlParams = (string | number | null)[];

/** Raw async SQL connection: expo-sqlite (app) or better-sqlite3 (tests). */
export interface RawDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SqlParams): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, params?: SqlParams): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: SqlParams): Promise<T | null>;
}

/**
 * Serialized database handle. Every statement and every transaction runs one at a time,
 * so a user write can never slip into (or be rolled back with) a transaction that is still running (e.g. a backup restore).
 * Inside a transaction, use the `tx` handle passed to the callback.
 */
export interface SqlDb extends RawDb {
  withTransactionAsync(fn: (tx: SqlDb) => Promise<void>): Promise<void>;
}

export function serialized(raw: RawDb): SqlDb {
  let tail: Promise<unknown> = Promise.resolve();
  const lock = <T>(job: () => Promise<T>): Promise<T> => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
  let sp = 0;
  const txHandle = (depth: number): SqlDb => ({
    execAsync: (sql) => raw.execAsync(sql),
    runAsync: (sql, p) => raw.runAsync(sql, p),
    getAllAsync: (sql, p) => raw.getAllAsync(sql, p),
    getFirstAsync: (sql, p) => raw.getFirstAsync(sql, p),
    withTransactionAsync: async (fn) => {
      const name = `sp_${depth}_${sp++}`;
      await raw.execAsync(`SAVEPOINT ${name}`);
      try {
        await fn(txHandle(depth + 1));
        await raw.execAsync(`RELEASE ${name}`);
      } catch (e) {
        await raw.execAsync(`ROLLBACK TO ${name}`);
        await raw.execAsync(`RELEASE ${name}`);
        throw e;
      }
    },
  });
  return {
    execAsync: (sql) => lock(() => raw.execAsync(sql)),
    runAsync: (sql, p) => lock(() => raw.runAsync(sql, p)),
    getAllAsync: (sql, p) => lock(() => raw.getAllAsync(sql, p)),
    getFirstAsync: (sql, p) => lock(() => raw.getFirstAsync(sql, p)),
    withTransactionAsync: (fn) =>
      lock(async () => {
        await raw.execAsync('BEGIN IMMEDIATE');
        try {
          await fn(txHandle(1));
          await raw.execAsync('COMMIT');
        } catch (e) {
          await raw.execAsync('ROLLBACK');
          throw e;
        }
      }),
  };
}

export const SCHEMA_VERSION = 1;

const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS tandas (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    frequency TEXT NOT NULL CHECK (frequency IN ('weekly','biweekly','semimonthly','monthly')),
    start_date TEXT NOT NULL,
    recipient_pays INTEGER NOT NULL DEFAULT 1 CHECK (recipient_pays IN (0,1)),
    commission INTEGER NOT NULL DEFAULT 0 CHECK (commission >= 0),
    closed_at TEXT,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS slots (
    id TEXT PRIMARY KEY NOT NULL,
    tanda_id TEXT NOT NULL REFERENCES tandas(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    position INTEGER NOT NULL CHECK (position >= 1),
    holder_since TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_slots_tanda ON slots(tanda_id);
  CREATE INDEX IF NOT EXISTS idx_slots_person ON slots(person_id);
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY NOT NULL,
    slot_id TEXT NOT NULL REFERENCES slots(id),
    amount INTEGER NOT NULL CHECK (amount > 0),
    date TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('cash','transfer','other')),
    note TEXT,
    receipt_no INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_payments_slot ON payments(slot_id);
  CREATE TABLE IF NOT EXISTS payouts (
    id TEXT PRIMARY KEY NOT NULL,
    tanda_id TEXT NOT NULL REFERENCES tandas(id),
    round INTEGER NOT NULL CHECK (round >= 1),
    amount INTEGER NOT NULL CHECK (amount >= 0),
    date TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_round ON payouts(tanda_id, round) WHERE deleted_at IS NULL;
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
];

export async function migrate(db: SqlDb): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(MIGRATIONS[v]);
    });
    await db.execAsync(`PRAGMA user_version = ${v + 1}`);
  }
}
