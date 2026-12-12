import { isValidISODate } from '../domain/dates';
import { CURRENCIES } from '../domain/money';
import { isFrequency, MAX_SLOTS } from '../domain/schedule';
import { SqlDb } from './db';
import { DEFAULT_SETTINGS, Settings } from './repo';

export const BACKUP_APP = 'tanda-al-dia';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 30 * 1024 * 1024;

const COLS = {
  tandas: ['id', 'name', 'amount', 'frequency', 'start_date', 'recipient_pays', 'commission', 'closed_at', 'note', 'created_at', 'updated_at'],
  people: ['id', 'name', 'phone', 'note', 'created_at', 'updated_at'],
  slots: ['id', 'tanda_id', 'person_id', 'position', 'holder_since', 'created_at', 'updated_at'],
  payments: ['id', 'slot_id', 'amount', 'date', 'method', 'note', 'receipt_no', 'created_at', 'updated_at'],
  payouts: ['id', 'tanda_id', 'round', 'amount', 'date', 'note', 'created_at', 'updated_at'],
} as const;
export type Table = keyof typeof COLS;
const TABLES = Object.keys(COLS) as Table[];
type Row = Record<string, string | number | null>;

type BackupSettings = Pick<Settings, 'organizerName' | 'currency' | 'countryCode' | 'receiptSeq'>;

export type Backup = {
  app: typeof BACKUP_APP;
  version: number;
  exported_at: string;
  settings: BackupSettings;
} & Record<Table, Row[]>;

export class BackupError extends Error {}

const LIVE_SLOT = 'SELECT s.id FROM slots s JOIN tandas t ON t.id = s.tanda_id WHERE s.deleted_at IS NULL AND t.deleted_at IS NULL';
const LIVE: Record<Table, string> = {
  tandas: 'deleted_at IS NULL',
  people: 'deleted_at IS NULL',
  slots: `id IN (${LIVE_SLOT})`,
  payments: `deleted_at IS NULL AND slot_id IN (${LIVE_SLOT})`,
  payouts: 'deleted_at IS NULL AND tanda_id IN (SELECT id FROM tandas WHERE deleted_at IS NULL)',
};

export async function exportBackup(db: SqlDb, settings: Settings, now = new Date()): Promise<Backup> {
  const out: Partial<Record<Table, Row[]>> = {};
  for (const t of TABLES) out[t] = await db.getAllAsync<Row>(`SELECT ${COLS[t].join(',')} FROM ${t} WHERE ${LIVE[t]}`);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exported_at: now.toISOString(),
    settings: {
      organizerName: settings.organizerName,
      currency: settings.currency,
      countryCode: settings.countryCode,
      receiptSeq: settings.receiptSeq,
    },
    ...(out as Record<Table, Row[]>),
  };
}

// ---------- strict validation: a backup file is untrusted input ----------
const ID = /^[0-9A-Za-z-]{8,64}$/;
const isId = (v: unknown) => typeof v === 'string' && ID.test(v);
const TS = (v: unknown) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const str = (v: unknown, max: number, nullable = true) =>
  (nullable && (v === null || v === undefined)) || (typeof v === 'string' && v.length <= max && (nullable || v.trim().length > 0));
const int = (v: unknown, min: number, max = 1e13) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v < max;
const nul = (v: unknown) => v === null || v === undefined;
const date = (v: unknown) => typeof v === 'string' && isValidISODate(v);

function check(cond: boolean, what: string): asserts cond {
  if (!cond) throw new BackupError(`El archivo no es un respaldo válido (${what}).`);
}

function validRow(t: Table, r: unknown, i: number): Row {
  check(!!r && typeof r === 'object' && !Array.isArray(r), `${t} ${i + 1}`);
  const o = r as Record<string, unknown>;
  const w = `${t} ${i + 1}`;
  check(isId(o.id), `${w}: id`);
  check(TS(o.created_at) && TS(o.updated_at), `${w}: fechas internas`);
  switch (t) {
    case 'tandas':
      check(str(o.name, 60, false), `${w}: nombre`);
      check(int(o.amount, 1) && int(o.commission, 0), `${w}: montos`);
      check(isFrequency(o.frequency) && date(o.start_date), `${w}: frecuencia o inicio`);
      check(o.recipient_pays === 0 || o.recipient_pays === 1, `${w}: quién aporta`);
      check(nul(o.closed_at) || TS(o.closed_at), `${w}: cierre`);
      check(str(o.note, 300), `${w}: nota`);
      break;
    case 'people':
      check(str(o.name, 60, false) && str(o.phone, 30) && str(o.note, 300), `${w}: datos`);
      break;
    case 'slots':
      check(isId(o.tanda_id) && isId(o.person_id), `${w}: referencias`);
      check(int(o.position, 1, MAX_SLOTS + 1), `${w}: turno`);
      check(nul(o.holder_since) || date(o.holder_since), `${w}: titular`);
      break;
    case 'payments':
      check(isId(o.slot_id), `${w}: número`);
      check(int(o.amount, 1) && date(o.date), `${w}: monto o fecha`);
      check(['cash', 'transfer', 'other'].includes(o.method as string), `${w}: medio`);
      check(str(o.note, 80) && (nul(o.receipt_no) || int(o.receipt_no, 1)), `${w}: nota`);
      break;
    case 'payouts':
      check(isId(o.tanda_id) && int(o.round, 1, MAX_SLOTS + 1), `${w}: turno`);
      check(int(o.amount, 0) && date(o.date) && str(o.note, 80), `${w}: monto o fecha`);
      break;
  }
  const row: Row = {};
  for (const c of COLS[t]) row[c] = (o[c] as string | number | null | undefined) ?? null;
  return row;
}

export function parseBackup(text: string): Backup {
  check(text.length <= MAX_BACKUP_BYTES, 'demasiado grande');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('El archivo no es un respaldo válido (no se puede leer).');
  }
  check(!!data && typeof data === 'object' && !Array.isArray(data), 'formato');
  const d = data as Record<string, unknown>;
  check(d.app === BACKUP_APP, 'no es de Tanda al Día');
  check(typeof d.version === 'number' && d.version >= 1, 'versión');
  if ((d.version as number) > BACKUP_VERSION) throw new BackupError('Este respaldo es de una versión más nueva de la app. Actualiza la app e inténtalo de nuevo.');
  for (const t of TABLES) check(Array.isArray(d[t]), t);
  const s = (d.settings && typeof d.settings === 'object' ? d.settings : {}) as Record<string, unknown>;
  const settings: BackupSettings = {
    organizerName: typeof s.organizerName === 'string' ? s.organizerName.slice(0, 60) : DEFAULT_SETTINGS.organizerName,
    currency: CURRENCIES.some((c) => c.code === s.currency) ? (s.currency as string) : DEFAULT_SETTINGS.currency,
    countryCode: typeof s.countryCode === 'string' && /^\d{0,4}$/.test(s.countryCode) ? s.countryCode : '',
    receiptSeq: int(s.receiptSeq, 0) ? (s.receiptSeq as number) : 0,
  };
  const rows = {} as Record<Table, Row[]>;
  for (const t of TABLES) rows[t] = (d[t] as unknown[]).map((r, i) => validRow(t, r, i));

  // unique ids and referential integrity
  const ids = (t: Table) => new Set(rows[t].map((r) => r.id as string));
  for (const t of TABLES) check(ids(t).size === rows[t].length, `${t}: ids repetidos`);
  const tandaIds = ids('tandas');
  const personIds = ids('people');
  const slotIds = ids('slots');
  rows.slots.forEach((s, i) => check(tandaIds.has(s.tanda_id as string) && personIds.has(s.person_id as string), `slots ${i + 1}: referencia`));
  rows.payments.forEach((p, i) => check(slotIds.has(p.slot_id as string), `payments ${i + 1}: número inexistente`));
  rows.payouts.forEach((p, i) => check(tandaIds.has(p.tanda_id as string), `payouts ${i + 1}: tanda inexistente`));
  // every tanda: turns 1..N with no gaps, pots only for existing turns, each turn delivered at most once
  for (const t of rows.tandas) {
    const pos = rows.slots.filter((s) => s.tanda_id === t.id).map((s) => s.position as number).sort((a, b) => a - b);
    check(pos.length >= 2 && pos.every((p, i) => p === i + 1), `tanda ${t.name}: turnos`);
    const rounds = rows.payouts.filter((p) => p.tanda_id === t.id).map((p) => p.round as number);
    const sorted = [...rounds].sort((a, b) => a - b);
    // pots are delivered in order: turns 1..k, no gaps or repeats
    check(sorted.every((r, i) => r === i + 1) && sorted.length <= pos.length, `tanda ${t.name}: entregas`);
    const size = pos.length;
    check((t.commission as number) < (t.amount as number) * (t.recipient_pays ? size : size - 1), `tanda ${t.name}: comisión`);
    const total = (t.amount as number) * (t.recipient_pays ? size : size - 1);
    for (const s of rows.slots.filter((x) => x.tanda_id === t.id)) {
      const paid = rows.payments.filter((p) => p.slot_id === s.id).reduce((a, p) => a + (p.amount as number), 0);
      check(paid <= total, `tanda ${t.name}: pagos de más`);
    }
  }
  return { app: BACKUP_APP, version: d.version as number, exported_at: String(d.exported_at ?? ''), settings, ...rows };
}

/** Replaces everything on this phone with the backup, atomically (all or nothing). */
export async function restoreBackup(db: SqlDb, backup: Backup): Promise<{ tandas: number; payments: number }> {
  await db.withTransactionAsync(async (tx) => {
    for (const t of ['payments', 'payouts', 'slots', 'people', 'tandas'] as Table[]) await tx.runAsync(`DELETE FROM ${t}`);
    for (const t of TABLES) {
      const cols = COLS[t];
      for (const r of backup[t]) {
        await tx.runAsync(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => r[c] ?? null));
      }
    }
    for (const [k, v] of Object.entries(backup.settings)) {
      await tx.runAsync('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, JSON.stringify(v)]);
    }
    await tx.runAsync('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', ['onboarded', 'true']);
  });
  return { tandas: backup.tandas.length, payments: backup.payments.length };
}
