import { daysBetween } from './dates';
import { turnDates } from './schedule';
import {
  Cents,
  ISODate,
  Payment,
  Payout,
  Person,
  RoundDue,
  RoundSummary,
  Slot,
  SlotSummary,
  Tanda,
  TandaSummary,
} from './types';

/** Numbers of a tanda ordered by turn. */
export function orderedSlots(slots: Slot[], tandaId: string): Slot[] {
  return slots.filter((s) => s.tanda_id === tandaId && !s.deleted_at).sort((a, b) => a.position - b.position);
}

/** What each number pays in a given turn. */
export function shareFor(tanda: Pick<Tanda, 'amount' | 'recipient_pays'>, slotPosition: number, round: number): Cents {
  return !tanda.recipient_pays && slotPosition === round ? 0 : tanda.amount;
}

/** Everything that comes in during one turn. */
export function expectedPerRound(tanda: Pick<Tanda, 'amount' | 'recipient_pays'>, size: number): Cents {
  return tanda.amount * (tanda.recipient_pays ? size : Math.max(0, size - 1));
}

/** Pot handed over each turn (commission already kept). */
export function potPerRound(tanda: Pick<Tanda, 'amount' | 'recipient_pays' | 'commission'>, size: number): Cents {
  return Math.max(0, expectedPerRound(tanda, size) - tanda.commission);
}

function byDate(a: Payment, b: Payment): number {
  return a.date < b.date ? -1 : a.date > b.date ? 1 : a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1;
}

/**
 * Applies a number's payments to its turns, oldest first (a payment always settles the oldest debt).
 * Pure: same input, same output.
 */
export function allocate(
  tanda: Tanda,
  slot: Slot,
  dates: ISODate[],
  payments: Payment[],
  today: ISODate,
): { rounds: RoundDue[]; credit: Cents } {
  const pays = payments.filter((p) => p.slot_id === slot.id && !p.deleted_at).sort(byDate);
  const rounds: RoundDue[] = dates.map((date, i) => {
    const due = shareFor(tanda, slot.position, i + 1);
    return { round: i + 1, date, due, paid: 0, remaining: due, status: 'pending', paidOn: null, daysLate: null };
  });
  let credit = 0;
  for (const p of pays) {
    let left = p.amount;
    for (const r of rounds) {
      if (left <= 0) break;
      if (r.remaining <= 0) continue;
      const take = Math.min(left, r.remaining);
      r.paid += take;
      r.remaining -= take;
      left -= take;
      if (r.remaining === 0) r.paidOn = p.date;
    }
    credit += left;
  }
  for (const r of rounds) {
    if (r.due === 0) {
      r.status = 'none';
      continue;
    }
    if (r.remaining === 0) {
      r.status = 'paid';
      r.daysLate = Math.max(0, daysBetween(r.date, r.paidOn!));
    } else if (r.date < today) r.status = 'late';
    else if (r.date === today) r.status = 'due_today';
    else r.status = r.paid > 0 ? 'partial' : 'pending';
  }
  return { rounds, credit };
}

export function summarizeTanda(
  tanda: Tanda,
  allSlots: Slot[],
  people: Map<string, Person>,
  payments: Payment[],
  payouts: Payout[],
  today: ISODate,
): TandaSummary {
  const slots = orderedSlots(allSlots, tanda.id);
  const size = slots.length;
  const dates = turnDates(tanda.start_date, tanda.frequency, size);
  const slotIds = new Set(slots.map((s) => s.id));
  const pays = payments.filter((p) => slotIds.has(p.slot_id) && !p.deleted_at);
  const outs = payouts.filter((p) => p.tanda_id === tanda.id && !p.deleted_at);

  const slotSummaries: SlotSummary[] = slots.map((slot) => {
    const { rounds } = allocate(tanda, slot, dates, pays, today);
    const mine = pays.filter((p) => p.slot_id === slot.id).sort(byDate);
    const lateRounds = rounds.filter((r) => r.status === 'late');
    const late = lateRounds.reduce((a, r) => a + r.remaining, 0);
    const today_ = rounds.filter((r) => r.status === 'due_today').reduce((a, r) => a + r.remaining, 0);
    const totalDue = rounds.reduce((a, r) => a + r.due, 0);
    const paid = mine.reduce((a, p) => a + p.amount, 0);
    return {
      slot,
      person: people.get(slot.person_id) ?? null,
      rounds,
      totalDue,
      paid,
      remaining: Math.max(0, totalDue - paid),
      late,
      lateRounds: lateRounds.map((r) => r.round),
      dueNow: late + today_,
      maxDaysLate: lateRounds.length ? daysBetween(lateRounds[0].date, today) : 0,
      collectDate: dates[slot.position - 1] ?? tanda.start_date,
      lastPayment: mine.length ? mine[mine.length - 1] : null,
    };
  });

  const expected = expectedPerRound(tanda, size);
  const pot = potPerRound(tanda, size);
  const rounds: RoundSummary[] = dates.map((date, i) => {
    const round = i + 1;
    const holder = slotSummaries[i];
    const payout = outs.find((p) => p.round === round) ?? null;
    let collected = 0;
    const missing: RoundSummary['missing'] = [];
    for (const s of slotSummaries) {
      const r = s.rounds[i];
      collected += r.paid;
      if (r.remaining > 0) missing.push({ slot: s.slot, person: s.person, remaining: r.remaining });
    }
    const state: RoundSummary['state'] = payout ? 'delivered' : collected >= expected ? 'ready' : collected > 0 || date <= today ? 'collecting' : 'upcoming';
    return { round, date, slot: holder?.slot ?? null, person: holder?.person ?? null, expected, collected, pot, payout, state, missing };
  });

  const collected = pays.reduce((a, p) => a + p.amount, 0);
  const delivered = outs.reduce((a, p) => a + p.amount, 0);
  const finished = size > 0 && rounds.every((r) => r.payout);
  const late = slotSummaries.filter((s) => s.late > 0);
  return {
    tanda,
    slots: slotSummaries,
    rounds,
    size,
    nextRound: rounds.find((r) => !r.payout) ?? null,
    onHand: collected - delivered,
    collected,
    delivered,
    lateTotal: late.reduce((a, s) => a + s.late, 0),
    lateCount: late.length,
    finished,
    closed: !!tanda.closed_at,
    started: pays.length > 0 || outs.length > 0,
  };
}

/** Counts toward the free plan: not closed and not finished. */
export function isActive(s: TandaSummary): boolean {
  return !s.closed && !s.finished;
}

export interface PersonGroup {
  person: Person | null;
  personId: string;
  slots: SlotSummary[];
  late: Cents;
  dueNow: Cents;
  remaining: Cents;
  lateRounds: number[];
  maxDaysLate: number;
}

/** A person may hold several numbers: one line (and one message) per person. Keeps turn order. */
export function groupByPerson(slots: SlotSummary[]): PersonGroup[] {
  const map = new Map<string, PersonGroup>();
  for (const s of slots) {
    const id = s.slot.person_id;
    const g = map.get(id) ?? { person: s.person, personId: id, slots: [], late: 0, dueNow: 0, remaining: 0, lateRounds: [], maxDaysLate: 0 };
    g.slots.push(s);
    g.late += s.late;
    g.dueNow += s.dueNow;
    g.remaining += s.remaining;
    g.lateRounds = [...new Set([...g.lateRounds, ...s.lateRounds])].sort((a, b) => a - b);
    g.maxDaysLate = Math.max(g.maxDaysLate, s.maxDaysLate);
    map.set(id, g);
  }
  return [...map.values()];
}

export interface Reliability {
  /** Turn shares that were due (date passed or paid). */
  counted: number;
  onTime: number;
  late: number;
  /** Still unpaid and past the date. */
  unpaid: number;
  avgDaysLate: number;
  /** 0..100, or null with nothing to judge yet. */
  score: number | null;
}

/** How someone pays across every tanda they took part in: on time, late, or still owed. */
export function reliability(slotSummaries: SlotSummary[], graceDays = 0): Reliability {
  let onTime = 0;
  let late = 0;
  let unpaid = 0;
  let daysSum = 0;
  for (const s of slotSummaries)
    for (const r of s.rounds) {
      if (r.due === 0) continue;
      // turns before the current holder took the number over belong to someone else's history
      if (s.slot.holder_since && r.date < s.slot.holder_since) continue;
      if (r.status === 'paid') {
        if ((r.daysLate ?? 0) > graceDays) {
          late += 1;
          daysSum += r.daysLate ?? 0;
        } else onTime += 1;
      } else if (r.status === 'late') unpaid += 1;
    }
  const counted = onTime + late + unpaid;
  return {
    counted,
    onTime,
    late,
    unpaid,
    avgDaysLate: late ? Math.round(daysSum / late) : 0,
    score: counted ? Math.round(((onTime + late * 0.5) / counted) * 100) : null,
  };
}

/** Fisher–Yates with an injectable random source (tests pass a seeded one). */
export function shuffled<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
