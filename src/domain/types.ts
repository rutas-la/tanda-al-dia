/** Money is stored as integers in the currency's minor unit (cents, or pesos for 0-decimal currencies). */
export type Cents = number;
/** Calendar date "YYYY-MM-DD" (device local date). */
export type ISODate = string;

interface Row {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** How often a turn comes around. */
export type Frequency = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';

/** A tanda / junta / pandero / pasanaku: N numbers, each pays `amount` every turn, one number collects per turn. */
export interface Tanda extends Row {
  name: string;
  /** What each number contributes every turn. */
  amount: Cents;
  frequency: Frequency;
  /** Date of turn 1. */
  start_date: ISODate;
  /** 1 = whoever collects also pays their own share that turn (pot = amount × N); 0 = pot = amount × (N − 1). */
  recipient_pays: 0 | 1;
  /** Kept by the organizer from each pot (0 = none). */
  commission: Cents;
  /** Closed early by the organizer (read-only afterwards). Finished tandas (every pot delivered) are closed implicitly. */
  closed_at: string | null;
  note: string | null;
}

/** Someone in the organizer's contacts; can hold numbers in several tandas. */
export interface Person extends Row {
  name: string;
  phone: string | null;
  note: string | null;
}

/** One "número" of a tanda. Its position is the turn in which it collects. A person may hold several. */
export interface Slot extends Row {
  tanda_id: string;
  person_id: string;
  position: number;
  /** Date the current holder took the number over (null = since the start). Earlier turns are not in their history. */
  holder_since: ISODate | null;
}

export type PayMethod = 'cash' | 'transfer' | 'other';

/** Money a number paid into the tanda. Applied to its oldest unpaid turn first. */
export interface Payment extends Row {
  slot_id: string;
  amount: Cents;
  date: ISODate;
  method: PayMethod;
  note: string | null;
  receipt_no: number | null;
}

/** The pot of a turn, handed to whoever's number it is. */
export interface Payout extends Row {
  tanda_id: string;
  round: number;
  amount: Cents;
  date: ISODate;
  note: string | null;
}

export type DueStatus = 'paid' | 'partial' | 'late' | 'due_today' | 'pending' | 'none';

/** What one number owes for one turn, after applying its payments. */
export interface RoundDue {
  round: number;
  date: ISODate;
  due: Cents;
  paid: Cents;
  remaining: Cents;
  status: DueStatus;
  /** Date the turn's share was completed (null while unpaid). */
  paidOn: ISODate | null;
  /** Days after the turn date that it was completed (0 = on time); null while unpaid. */
  daysLate: number | null;
}

export interface SlotSummary {
  slot: Slot;
  person: Person | null;
  rounds: RoundDue[];
  totalDue: Cents;
  paid: Cents;
  /** Everything still to pay until the end of the tanda. */
  remaining: Cents;
  /** Owed for turns whose date already passed. */
  late: Cents;
  lateRounds: number[];
  /** Owed today (late + turn due today). */
  dueNow: Cents;
  /** Oldest late turn, in days (0 when nothing is late). */
  maxDaysLate: number;
  /** The turn in which this number collects. */
  collectDate: ISODate;
  lastPayment: Payment | null;
}

export type RoundState = 'delivered' | 'ready' | 'collecting' | 'upcoming';

export interface RoundSummary {
  round: number;
  date: ISODate;
  slot: Slot | null;
  person: Person | null;
  /** Total that should come in for this turn. */
  expected: Cents;
  collected: Cents;
  /** Pot to hand over: expected − commission. */
  pot: Cents;
  payout: Payout | null;
  state: RoundState;
  /** Numbers that still owe for this turn. */
  missing: { slot: Slot; person: Person | null; remaining: Cents }[];
}

export interface TandaSummary {
  tanda: Tanda;
  slots: SlotSummary[];
  rounds: RoundSummary[];
  size: number;
  /** First turn without a delivered pot; null when every pot was delivered. */
  nextRound: RoundSummary | null;
  /** Payments received − pots delivered. */
  onHand: Cents;
  collected: Cents;
  delivered: Cents;
  lateTotal: Cents;
  lateCount: number;
  finished: boolean;
  /** Closed by the organizer: read-only. (A finished tanda can still collect late debts.) */
  closed: boolean;
  /** Something was paid or delivered: amount, frequency and number of turns are locked. */
  started: boolean;
}
