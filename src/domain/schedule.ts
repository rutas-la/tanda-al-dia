import { addDays, addMonths, isValidISODate } from './dates';
import { Frequency, ISODate } from './types';

export const FREQUENCIES: { key: Frequency; label: string; every: string }[] = [
  { key: 'weekly', label: 'Semanal', every: 'cada semana' },
  { key: 'biweekly', label: 'Cada 14 días', every: 'cada 14 días' },
  { key: 'semimonthly', label: 'Quincenal', every: 'cada quincena' },
  { key: 'monthly', label: 'Mensual', every: 'cada mes' },
];

export function frequencyLabel(f: Frequency): string {
  return FREQUENCIES.find((x) => x.key === f)?.label ?? f;
}

export function isFrequency(v: unknown): v is Frequency {
  return FREQUENCIES.some((f) => f.key === v);
}

export const MAX_SLOTS = 100;

function lastDayOfMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function iso(y: number, m: number, d: number): ISODate {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Two paydays a month. A start on the 15th or on the last day of a month follows the classic
 * "quincena" (15th and last day). Any other day X follows X and X + 15 (clamped to the month's end).
 * The first turn is always the start date itself.
 */
function semimonthly(start: ISODate, count: number): ISODate[] {
  const [y0, m0, d0] = start.split('-').map(Number);
  const last0 = lastDayOfMonth(y0, m0);
  const quincena = d0 === 15 || d0 === last0;
  const x = d0 <= 15 ? d0 : d0 - 15;
  const out: ISODate[] = [start];
  let y = y0;
  let m = m0;
  while (out.length < count) {
    const last = lastDayOfMonth(y, m);
    const days = quincena ? [15, last] : [x, Math.min(x + 15, last)];
    for (const d of days) {
      const date = iso(y, m, d);
      if (date > start && out.length < count && date !== out[out.length - 1]) out.push(date);
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Dates of turns 1..count. */
export function turnDates(start: ISODate, frequency: Frequency, count: number): ISODate[] {
  if (!isValidISODate(start)) throw new Error(`Fecha inválida: ${start}`);
  if (!Number.isInteger(count) || count < 0) throw new Error('Cantidad de turnos inválida');
  if (count === 0) return [];
  switch (frequency) {
    case 'weekly':
      return Array.from({ length: count }, (_, i) => addDays(start, 7 * i));
    case 'biweekly':
      return Array.from({ length: count }, (_, i) => addDays(start, 14 * i));
    case 'monthly': {
      const day = Number(start.slice(8, 10));
      return Array.from({ length: count }, (_, i) => addMonths(start, i, day));
    }
    case 'semimonthly':
      return semimonthly(start, count);
    default:
      throw new Error(`Frecuencia inválida: ${String(frequency)}`);
  }
}
