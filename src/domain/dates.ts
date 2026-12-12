import { ISODate } from './types';

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidISODate(s: string): boolean {
  const m = RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function parse(s: ISODate): Date {
  if (!isValidISODate(s)) throw new Error(`Fecha inválida: ${s}`);
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmt(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function todayISO(now: Date = new Date()): ISODate {
  // Local calendar date of the device
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(s: ISODate, days: number): ISODate {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + days);
  return fmt(d);
}

/** Adds months clamping to the last day of the month (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(s: ISODate, months: number, anchorDay?: number): ISODate {
  const d = parse(s);
  const day = anchorDay ?? d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return fmt(target);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86400000);
}

export function formatDateHuman(s: ISODate, locale = 'es'): string {
  return parse(s).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// ---------- months ("periods") for monthly dues: "YYYY-MM" ----------
const PERIOD_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidPeriod(p: string): boolean {
  return typeof p === 'string' && PERIOD_RE.test(p) && +p.slice(0, 4) >= 2000 && +p.slice(0, 4) <= 2100;
}

export function periodOf(date: ISODate): string {
  if (!isValidISODate(date)) throw new Error(`Fecha inválida: ${date}`);
  return date.slice(0, 7);
}

export function addPeriods(p: string, n: number): string {
  if (!isValidPeriod(p)) throw new Error(`Mes inválido: ${p}`);
  const idx = +p.slice(0, 4) * 12 + (+p.slice(5, 7) - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** Months from a to b (b - a). */
export function periodsBetween(a: string, b: string): number {
  if (!isValidPeriod(a) || !isValidPeriod(b)) throw new Error('Mes inválido');
  return +b.slice(0, 4) * 12 + +b.slice(5, 7) - (+a.slice(0, 4) * 12 + +a.slice(5, 7));
}

/** Day `day` of the month, clamped to its last day (31 -> Feb 28/29). */
export function dateInPeriod(p: string, day: number): ISODate {
  if (!isValidPeriod(p)) throw new Error(`Mes inválido: ${p}`);
  return addMonths(`${p}-01`, 0, Math.min(Math.max(1, Math.trunc(day)), 31));
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "diciembre 2026" (or "dic" when short). */
export function formatPeriod(p: string, short = false): string {
  if (!isValidPeriod(p)) return p;
  const name = MONTHS[+p.slice(5, 7) - 1];
  return short ? `${name.slice(0, 3)} ${p.slice(2, 4)}` : `${name} ${p.slice(0, 4)}`;
}

/** "sáb 13 dic" */
export function formatDateShort(s: ISODate, locale = 'es'): string {
  return parse(s).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
}

export function isValidTime(t: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}
