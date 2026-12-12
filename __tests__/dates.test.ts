import { addDays, addMonths, daysBetween, isValidISODate, todayISO } from '../src/domain/dates';

describe('dates', () => {
  it('validates ISO dates', () => {
    expect(isValidISODate('2026-02-28')).toBe(true);
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('2026-2-3')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
  });
  it('adds days across months and years', () => {
    expect(addDays('2026-12-25', 7)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('adds months clamping to month end and keeping the anchor day', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });
  it('computes days between', () => {
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
    expect(daysBetween('2026-12-11', '2026-12-01')).toBe(-10);
  });
  it('todayISO uses the local calendar date', () => {
    expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
  it('throws on invalid input', () => {
    expect(() => addDays('nope', 1)).toThrow();
  });
});

import { addPeriods, dateInPeriod, formatPeriod, isValidPeriod, isValidTime, periodOf, periodsBetween } from '../src/domain/dates';

describe('periods (months)', () => {
  it('validates YYYY-MM', () => {
    expect(isValidPeriod('2026-12')).toBe(true);
    expect(isValidPeriod('2026-13')).toBe(false);
    expect(isValidPeriod('2026-00')).toBe(false);
    expect(isValidPeriod('2026-1')).toBe(false);
    expect(isValidPeriod('1999-05')).toBe(false);
    expect(isValidPeriod('2026-12-01')).toBe(false);
  });
  it('adds months across years both ways', () => {
    expect(addPeriods('2026-12', 1)).toBe('2027-01');
    expect(addPeriods('2026-01', -1)).toBe('2025-12');
    expect(addPeriods('2026-06', -18)).toBe('2024-12');
    expect(addPeriods('2026-06', 0)).toBe('2026-06');
    expect(() => addPeriods('nope', 1)).toThrow();
  });
  it('counts months between', () => {
    expect(periodsBetween('2025-11', '2026-02')).toBe(3);
    expect(periodsBetween('2026-02', '2025-11')).toBe(-3);
  });
  it('gets the period of a date', () => {
    expect(periodOf('2026-12-31')).toBe('2026-12');
    expect(() => periodOf('2026-12-32')).toThrow();
  });
  it('clamps due day to month end, including leap years', () => {
    expect(dateInPeriod('2026-02', 31)).toBe('2026-02-28');
    expect(dateInPeriod('2028-02', 30)).toBe('2028-02-29');
    expect(dateInPeriod('2026-04', 31)).toBe('2026-04-30');
    expect(dateInPeriod('2026-12', 10)).toBe('2026-12-10');
    expect(dateInPeriod('2026-12', 0)).toBe('2026-12-01');
  });
  it('formats months in Spanish', () => {
    expect(formatPeriod('2026-12')).toBe('diciembre 2026');
    expect(formatPeriod('2026-09', true)).toBe('sep 26');
    expect(formatPeriod('bad')).toBe('bad');
  });
  it('validates times', () => {
    expect(isValidTime('18:30')).toBe(true);
    expect(isValidTime('00:00')).toBe(true);
    expect(isValidTime('24:00')).toBe(false);
    expect(isValidTime('8:30')).toBe(false);
    expect(isValidTime('18:60')).toBe(false);
  });
});
