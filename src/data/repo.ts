import { isValidISODate, todayISO } from '../domain/dates';
import { isFrequency, MAX_SLOTS } from '../domain/schedule';
import { expectedPerRound } from '../domain/tanda';
import { Cents, Frequency, ISODate, PayMethod, Payment, Payout, Person, Slot, Tanda } from '../domain/types';
import { SqlDb } from './db';

export type IdFn = () => string;
export type ClockFn = () => string;

export interface Settings {
  /** Shown in messages: "te escribe Rosa por la tanda…" */
  organizerName: string;
  currency: string;
  countryCode: string; // phone prefix for WhatsApp, e.g. "52"
  onboarded: boolean;
  receiptSeq: number;
  /** ISO time of the last backup file the user saved ('' = never). */
  lastBackupAt: string;
  /** Last Pro state confirmed by Google Play, used while offline or before RevenueCat answers. */
  proCache: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  organizerName: '',
  currency: 'USD',
  countryCode: '',
  onboarded: false,
  receiptSeq: 0,
  lastBackupAt: '',
  proCache: false,
};

export const LIMITS = { name: 60, phone: 30, note: 300, payNote: 80 };
export const MAX_AMOUNT = 1e13;

export class ValidationError extends Error {}

export function clean(s: string | null | undefined, max: number): string | null {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : null;
}

function need(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new ValidationError(msg);
}

const amountOk = (a: unknown, allowZero = false) => typeof a === 'number' && Number.isSafeInteger(a) && a < MAX_AMOUNT && (allowZero ? a >= 0 : a > 0);
const METHODS: PayMethod[] = ['cash', 'transfer', 'other'];

export const COLUMNS = {
  tandas: 'id,name,amount,frequency,start_date,recipient_pays,commission,closed_at,note,created_at,updated_at,deleted_at',
  people: 'id,name,phone,note,created_at,updated_at,deleted_at',
  slots: 'id,tanda_id,person_id,position,holder_since,created_at,updated_at,deleted_at',
  payments: 'id,slot_id,amount,date,method,note,receipt_no,created_at,updated_at,deleted_at',
  payouts: 'id,tanda_id,round,amount,date,note,created_at,updated_at,deleted_at',
};
const T = COLUMNS;

/** A number in a new tanda: an existing contact, or a new one by name. */
export type MemberRef = { personId: string } | { name: string; phone?: string | null };

export interface TandaInput {
  name: string;
  amount: Cents;
  frequency: Frequency;
  startDate: ISODate;
  recipientPays: boolean;
  commission?: Cents;
  note?: string | null;
}

export class Repo {
  constructor(
    private db: SqlDb,
    private newId: IdFn,
    private now: ClockFn = () => new Date().toISOString(),
    /** Device's local date; payments and deliveries cannot be dated after it. */
    private today: () => string = () => todayISO(),
  ) {}

  // ---------- settings ----------
  async getSettings(): Promise<Settings> {
    const rows = await this.db.getAllAsync<{ key: string; value: string }>('SELECT key,value FROM settings');
    const out: Settings = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      if (!(r.key in DEFAULT_SETTINGS)) continue;
      try {
        const v = JSON.parse(r.value);
        if (typeof v === typeof DEFAULT_SETTINGS[r.key as keyof Settings]) (out as unknown as Record<string, unknown>)[r.key] = v;
      } catch {
        /* ignore a corrupt value, keep the default */
      }
    }
    return out;
  }

  async saveSettings(p: Partial<Settings>): Promise<Settings> {
    if (p.organizerName !== undefined) p.organizerName = clean(p.organizerName, LIMITS.name) ?? '';
    if (p.countryCode !== undefined) need(/^\d{0,4}$/.test(p.countryCode), 'El código de país son de 1 a 4 números');
    await this.db.withTransactionAsync(async (tx) => {
      for (const [k, v] of Object.entries(p)) {
        if (v === undefined || !(k in DEFAULT_SETTINGS)) continue;
        await tx.runAsync('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, JSON.stringify(v)]);
      }
    });
    return this.getSettings();
  }

  // ---------- reads (live rows only) ----------
  listTandas(): Promise<Tanda[]> {
    return this.db.getAllAsync<Tanda>(`SELECT ${T.tandas} FROM tandas WHERE deleted_at IS NULL ORDER BY created_at`);
  }
  listPeople(): Promise<Person[]> {
    return this.db.getAllAsync<Person>(`SELECT ${T.people} FROM people WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE`);
  }
  listSlots(): Promise<Slot[]> {
    return this.db.getAllAsync<Slot>(
      `SELECT ${T.slots} FROM slots WHERE deleted_at IS NULL AND tanda_id IN (SELECT id FROM tandas WHERE deleted_at IS NULL) ORDER BY tanda_id, position`,
    );
  }
  listPayments(): Promise<Payment[]> {
    return this.db.getAllAsync<Payment>(
      `SELECT ${T.payments} FROM payments WHERE deleted_at IS NULL AND slot_id IN (SELECT s.id FROM slots s JOIN tandas t ON t.id = s.tanda_id WHERE s.deleted_at IS NULL AND t.deleted_at IS NULL) ORDER BY date, created_at`,
    );
  }
  listPayouts(): Promise<Payout[]> {
    return this.db.getAllAsync<Payout>(
      `SELECT ${T.payouts} FROM payouts WHERE deleted_at IS NULL AND tanda_id IN (SELECT id FROM tandas WHERE deleted_at IS NULL) ORDER BY tanda_id, round`,
    );
  }

  // ---------- helpers ----------
  private async tandaTx(tx: SqlDb, id: string): Promise<Tanda> {
    const t = await tx.getFirstAsync<Tanda>(`SELECT ${T.tandas} FROM tandas WHERE id=? AND deleted_at IS NULL`, [id]);
    need(t, 'La tanda no existe');
    return t;
  }
  private async sizeTx(tx: SqlDb, tandaId: string): Promise<number> {
    const r = await tx.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM slots WHERE tanda_id=? AND deleted_at IS NULL', [tandaId]);
    return r?.n ?? 0;
  }
  private async startedTx(tx: SqlDb, tandaId: string): Promise<boolean> {
    const p = await tx.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM payments p JOIN slots s ON s.id = p.slot_id WHERE s.tanda_id=? AND s.deleted_at IS NULL AND p.deleted_at IS NULL',
      [tandaId],
    );
    const o = await tx.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM payouts WHERE tanda_id=? AND deleted_at IS NULL', [tandaId]);
    return (p?.n ?? 0) > 0 || (o?.n ?? 0) > 0;
  }
  private async deliveredTx(tx: SqlDb, tandaId: string): Promise<Set<number>> {
    const rows = await tx.getAllAsync<{ round: number }>('SELECT round FROM payouts WHERE tanda_id=? AND deleted_at IS NULL', [tandaId]);
    return new Set(rows.map((r) => r.round));
  }
  private async writable(tx: SqlDb, tandaId: string): Promise<Tanda> {
    const t = await this.tandaTx(tx, tandaId);
    need(!t.closed_at, 'La tanda está cerrada. Vuelve a abrirla para hacer cambios.');
    return t;
  }
  private async personFor(tx: SqlDb, ref: MemberRef, t: string): Promise<string> {
    if ('personId' in ref) {
      const p = await tx.getFirstAsync<{ id: string }>('SELECT id FROM people WHERE id=? AND deleted_at IS NULL', [ref.personId]);
      need(p, 'El participante no existe');
      return p.id;
    }
    const name = clean(ref.name, LIMITS.name);
    need(name, 'Escribe el nombre de cada participante');
    const id = this.newId();
    await tx.runAsync(`INSERT INTO people (${T.people}) VALUES (?,?,?,?,?,?,NULL)`, [id, name, clean(ref.phone, LIMITS.phone), null, t, t]);
    return id;
  }
  private checkTanda(input: TandaInput) {
    need(clean(input.name, LIMITS.name), 'Escribe un nombre para la tanda');
    need(amountOk(input.amount), 'Escribe el aporte por número');
    need(isFrequency(input.frequency), 'Elige cada cuánto se paga');
    need(isValidISODate(input.startDate), 'Elige la fecha del primer turno');
    need(input.commission === undefined || amountOk(input.commission, true), 'Escribe una comisión válida (o 0)');
  }
  private checkCommission(amount: Cents, recipientPays: boolean, commission: Cents, size: number) {
    need(commission < expectedPerRound({ amount, recipient_pays: recipientPays ? 1 : 0 }, size), 'La comisión no puede ser igual o mayor que el pozo');
  }

  // ---------- tandas ----------
  async createTanda(input: TandaInput, members: MemberRef[]): Promise<Tanda> {
    this.checkTanda(input);
    need(members.length >= 2, 'Una tanda necesita al menos 2 números');
    need(members.length <= MAX_SLOTS, `Máximo ${MAX_SLOTS} números por tanda`);
    const commission = input.commission ?? 0;
    this.checkCommission(input.amount, input.recipientPays, commission, members.length);
    const t = this.now();
    const id = this.newId();
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync(`INSERT INTO tandas (${T.tandas}) VALUES (?,?,?,?,?,?,?,NULL,?,?,?,NULL)`, [
        id,
        clean(input.name, LIMITS.name),
        input.amount,
        input.frequency,
        input.startDate,
        input.recipientPays ? 1 : 0,
        commission,
        clean(input.note, LIMITS.note),
        t,
        t,
      ]);
      let pos = 0;
      for (const m of members) {
        const personId = await this.personFor(tx, m, t);
        await tx.runAsync(`INSERT INTO slots (${T.slots}) VALUES (?,?,?,?,NULL,?,?,NULL)`, [this.newId(), id, personId, ++pos, t, t]);
      }
    });
    return (await this.db.getFirstAsync<Tanda>(`SELECT ${T.tandas} FROM tandas WHERE id=?`, [id]))!;
  }

  /** Name, note and commission can change any time; amount, frequency, start and who pays only before the first payment. */
  async updateTanda(id: string, input: TandaInput): Promise<void> {
    this.checkTanda(input);
    await this.db.withTransactionAsync(async (tx) => {
      const cur = await this.writable(tx, id);
      const started = await this.startedTx(tx, id);
      const changesRules =
        cur.amount !== input.amount || cur.frequency !== input.frequency || cur.start_date !== input.startDate || !!cur.recipient_pays !== input.recipientPays;
      need(!(started && changesRules), 'La tanda ya empezó: el aporte, la frecuencia, la fecha de inicio y quién aporta ya no se pueden cambiar.');
      const commission = input.commission ?? cur.commission;
      this.checkCommission(input.amount, input.recipientPays, commission, await this.sizeTx(tx, id));
      await tx.runAsync(
        'UPDATE tandas SET name=?, amount=?, frequency=?, start_date=?, recipient_pays=?, commission=?, note=?, updated_at=? WHERE id=?',
        [clean(input.name, LIMITS.name), input.amount, input.frequency, input.startDate, input.recipientPays ? 1 : 0, commission, clean(input.note, LIMITS.note), this.now(), id],
      );
    });
  }

  async closeTanda(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      await this.tandaTx(tx, id);
      const t = this.now();
      await tx.runAsync('UPDATE tandas SET closed_at=?, updated_at=? WHERE id=? AND closed_at IS NULL', [t, t, id]);
    });
  }

  async reopenTanda(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      await this.tandaTx(tx, id);
      await tx.runAsync('UPDATE tandas SET closed_at=NULL, updated_at=? WHERE id=?', [this.now(), id]);
    });
  }

  /** Removes the tanda with its numbers, payments and pots. Contacts stay. */
  async deleteTanda(id: string): Promise<void> {
    const t = this.now();
    await this.db.withTransactionAsync(async (tx) => {
      await this.tandaTx(tx, id);
      await tx.runAsync(
        'UPDATE payments SET deleted_at=?, updated_at=? WHERE deleted_at IS NULL AND slot_id IN (SELECT id FROM slots WHERE tanda_id=?)',
        [t, t, id],
      );
      await tx.runAsync('UPDATE payouts SET deleted_at=?, updated_at=? WHERE deleted_at IS NULL AND tanda_id=?', [t, t, id]);
      await tx.runAsync('UPDATE slots SET deleted_at=?, updated_at=? WHERE deleted_at IS NULL AND tanda_id=?', [t, t, id]);
      await tx.runAsync('UPDATE tandas SET deleted_at=?, updated_at=? WHERE id=?', [t, t, id]);
    });
  }

  // ---------- numbers (slots) ----------
  async addSlot(tandaId: string, ref: MemberRef): Promise<Slot> {
    const id = this.newId();
    const t = this.now();
    await this.db.withTransactionAsync(async (tx) => {
      await this.writable(tx, tandaId);
      need(!(await this.startedTx(tx, tandaId)), 'La tanda ya empezó: no se pueden agregar números. Puedes cambiar quién tiene un número.');
      const size = await this.sizeTx(tx, tandaId);
      need(size < MAX_SLOTS, `Máximo ${MAX_SLOTS} números por tanda`);
      const personId = await this.personFor(tx, ref, t);
      await tx.runAsync(`INSERT INTO slots (${T.slots}) VALUES (?,?,?,?,NULL,?,?,NULL)`, [id, tandaId, personId, size + 1, t, t]);
    });
    return (await this.db.getFirstAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE id=?`, [id]))!;
  }

  async removeSlot(slotId: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      const slot = await tx.getFirstAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE id=? AND deleted_at IS NULL`, [slotId]);
      need(slot, 'El número no existe');
      const tanda = await this.writable(tx, slot.tanda_id);
      need(!(await this.startedTx(tx, slot.tanda_id)), 'La tanda ya empezó: no se pueden quitar números. Puedes cambiar quién tiene un número.');
      const size = await this.sizeTx(tx, slot.tanda_id);
      need(size > 2, 'Una tanda necesita al menos 2 números');
      this.checkCommission(tanda.amount, !!tanda.recipient_pays, tanda.commission, size - 1);
      const t = this.now();
      await tx.runAsync('UPDATE slots SET deleted_at=?, updated_at=? WHERE id=?', [t, t, slotId]);
      await tx.runAsync('UPDATE slots SET position = position - 1, updated_at=? WHERE tanda_id=? AND deleted_at IS NULL AND position > ?', [t, slot.tanda_id, slot.position]);
    });
  }

  /**
   * New turn order (draw or manual). Turns whose pot was already delivered keep their number;
   * every other number can move.
   */
  async setOrder(tandaId: string, slotIdsInOrder: string[]): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      await this.writable(tx, tandaId);
      const slots = await tx.getAllAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE tanda_id=? AND deleted_at IS NULL`, [tandaId]);
      need(
        slotIdsInOrder.length === slots.length && new Set(slotIdsInOrder).size === slots.length && slotIdsInOrder.every((id) => slots.some((s) => s.id === id)),
        'El orden no coincide con los números de la tanda',
      );
      const delivered = await this.deliveredTx(tx, tandaId);
      const t = this.now();
      for (let i = 0; i < slotIdsInOrder.length; i++) {
        const s = slots.find((x) => x.id === slotIdsInOrder[i])!;
        const pos = i + 1;
        if (s.position === pos) continue;
        need(!delivered.has(s.position) && !delivered.has(pos), `El turno ${delivered.has(s.position) ? s.position : pos} ya se cobró y no se puede mover.`);
        await tx.runAsync('UPDATE slots SET position=?, updated_at=? WHERE id=?', [pos, t, s.id]);
      }
    });
  }

  /** "Cambio de número": two numbers trade turns (neither pot delivered yet). */
  async swapSlots(slotA: string, slotB: string): Promise<void> {
    const a = await this.db.getFirstAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE id=? AND deleted_at IS NULL`, [slotA]);
    const b = await this.db.getFirstAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE id=? AND deleted_at IS NULL`, [slotB]);
    need(a && b && a.tanda_id === b.tanda_id && a.id !== b.id, 'Elige dos números de la misma tanda');
    const order = (await this.db.getAllAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE tanda_id=? AND deleted_at IS NULL ORDER BY position`, [a.tanda_id])).map((s) =>
      s.id === a.id ? b.id : s.id === b.id ? a.id : s.id,
    );
    await this.setOrder(a.tanda_id, order);
  }

  /** Someone leaves and someone else takes over their number (payments stay with the number). */
  async changeHolder(slotId: string, ref: MemberRef): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      const slot = await tx.getFirstAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE id=? AND deleted_at IS NULL`, [slotId]);
      need(slot, 'El número no existe');
      await this.writable(tx, slot.tanda_id);
      const t = this.now();
      const personId = await this.personFor(tx, ref, t);
      if (personId === slot.person_id) return;
      // turns before today stay out of the new holder's payment history
      await tx.runAsync('UPDATE slots SET person_id=?, holder_since=?, updated_at=? WHERE id=?', [personId, this.today(), t, slotId]);
    });
  }

  // ---------- people ----------
  async updatePerson(id: string, p: { name: string; phone?: string | null; note?: string | null }): Promise<void> {
    const name = clean(p.name, LIMITS.name);
    need(name, 'Escribe el nombre');
    const r = await this.db.runAsync('UPDATE people SET name=?, phone=?, note=?, updated_at=? WHERE id=? AND deleted_at IS NULL', [
      name,
      clean(p.phone, LIMITS.phone),
      clean(p.note, LIMITS.note),
      this.now(),
      id,
    ]);
    need(r.changes === 1, 'El participante no existe');
  }

  /** Only contacts without numbers in any tanda can be removed. */
  async deletePerson(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      const used = await tx.getFirstAsync<{ n: number }>(
        'SELECT COUNT(*) AS n FROM slots s JOIN tandas t ON t.id = s.tanda_id WHERE s.person_id=? AND s.deleted_at IS NULL AND t.deleted_at IS NULL',
        [id],
      );
      need(!used?.n, 'Esta persona tiene números en una tanda. Primero cambia quién tiene ese número.');
      const t = this.now();
      await tx.runAsync('UPDATE people SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL', [t, t, id]);
    });
  }

  // ---------- payments ----------
  /** What a number still has to pay until the end of the tanda. */
  async slotRemaining(slotId: string, tx: SqlDb = this.db): Promise<Cents> {
    const slot = await tx.getFirstAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE id=? AND deleted_at IS NULL`, [slotId]);
    need(slot, 'El número no existe');
    const tanda = await this.tandaTx(tx, slot.tanda_id);
    const size = await this.sizeTx(tx, slot.tanda_id);
    const total = tanda.amount * (tanda.recipient_pays ? size : size - 1);
    const paid = await tx.getFirstAsync<{ s: number | null }>('SELECT SUM(amount) AS s FROM payments WHERE slot_id=? AND deleted_at IS NULL', [slotId]);
    return Math.max(0, total - (paid?.s ?? 0));
  }

  async addPayment(p: { slotId: string; amount: Cents; date: ISODate; method: PayMethod; note?: string | null }): Promise<Payment> {
    need(amountOk(p.amount), 'Escribe un monto válido');
    need(isValidISODate(p.date), 'Fecha inválida');
    need(METHODS.includes(p.method), 'Medio de pago inválido');
    need(p.date <= this.today(), 'La fecha no puede ser futura');
    const t = this.now();
    const id = this.newId();
    await this.db.withTransactionAsync(async (tx) => {
      const slot = await tx.getFirstAsync<Slot>(`SELECT ${T.slots} FROM slots WHERE id=? AND deleted_at IS NULL`, [p.slotId]);
      need(slot, 'El número no existe');
      await this.writable(tx, slot.tanda_id);
      const remaining = await this.slotRemaining(p.slotId, tx);
      need(remaining > 0, 'Este número ya pagó todos sus aportes.');
      need(p.amount <= remaining, 'El pago supera lo que le falta aportar en toda la tanda.');
      const seq = await tx.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key='receiptSeq'");
      const max = await tx.getFirstAsync<{ n: number | null }>('SELECT MAX(receipt_no) AS n FROM payments');
      const next = Math.max(Number(seq?.value) || 0, max?.n ?? 0) + 1;
      await tx.runAsync("INSERT INTO settings (key,value) VALUES ('receiptSeq',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify(next)]);
      await tx.runAsync(`INSERT INTO payments (${T.payments}) VALUES (?,?,?,?,?,?,?,?,?,NULL)`, [
        id,
        p.slotId,
        p.amount,
        p.date,
        p.method,
        clean(p.note, LIMITS.payNote),
        next,
        t,
        t,
      ]);
    });
    return (await this.db.getFirstAsync<Payment>(`SELECT ${T.payments} FROM payments WHERE id=?`, [id]))!;
  }

  async deletePayment(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      const p = await tx.getFirstAsync<{ tanda_id: string }>(
        'SELECT s.tanda_id FROM payments p JOIN slots s ON s.id = p.slot_id WHERE p.id=? AND p.deleted_at IS NULL',
        [id],
      );
      need(p, 'El pago no existe');
      await this.writable(tx, p.tanda_id);
      const t = this.now();
      await tx.runAsync('UPDATE payments SET deleted_at=?, updated_at=? WHERE id=?', [t, t, id]);
    });
  }

  // ---------- pots ----------
  /** Pots are delivered in turn order. */
  async addPayout(p: { tandaId: string; round: number; amount: Cents; date: ISODate; note?: string | null }): Promise<Payout> {
    need(amountOk(p.amount, true), 'Escribe el monto entregado');
    need(isValidISODate(p.date), 'Fecha inválida');
    need(p.date <= this.today(), 'La fecha no puede ser futura');
    const id = this.newId();
    const t = this.now();
    await this.db.withTransactionAsync(async (tx) => {
      await this.writable(tx, p.tandaId);
      const size = await this.sizeTx(tx, p.tandaId);
      need(Number.isInteger(p.round) && p.round >= 1 && p.round <= size, 'Turno inválido');
      const delivered = await this.deliveredTx(tx, p.tandaId);
      need(!delivered.has(p.round), `El pozo del turno ${p.round} ya se entregó`);
      let next = 1;
      while (delivered.has(next)) next++;
      need(p.round === next, `Primero entrega el pozo del turno ${next}`);
      await tx.runAsync(`INSERT INTO payouts (${T.payouts}) VALUES (?,?,?,?,?,?,?,?,NULL)`, [id, p.tandaId, p.round, p.amount, p.date, clean(p.note, LIMITS.payNote), t, t]);
    });
    return (await this.db.getFirstAsync<Payout>(`SELECT ${T.payouts} FROM payouts WHERE id=?`, [id]))!;
  }

  /** Undo a delivery: only the latest one, so turns stay in order. */
  async deletePayout(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      const p = await tx.getFirstAsync<Payout>(`SELECT ${T.payouts} FROM payouts WHERE id=? AND deleted_at IS NULL`, [id]);
      need(p, 'La entrega no existe');
      await this.writable(tx, p.tanda_id);
      const last = await tx.getFirstAsync<{ r: number }>('SELECT MAX(round) AS r FROM payouts WHERE tanda_id=? AND deleted_at IS NULL', [p.tanda_id]);
      need(last?.r === p.round, 'Solo se puede deshacer la última entrega');
      const t = this.now();
      await tx.runAsync('UPDATE payouts SET deleted_at=?, updated_at=? WHERE id=?', [t, t, id]);
    });
  }
}
