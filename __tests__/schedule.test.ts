import { turnDates } from '../src/domain/schedule';

describe('turnDates', () => {
  it('weekly and every 14 days', () => {
    expect(turnDates('2026-12-28', 'weekly', 3)).toEqual(['2026-12-28', '2027-01-04', '2027-01-11']);
    expect(turnDates('2026-12-28', 'biweekly', 3)).toEqual(['2026-12-28', '2027-01-11', '2027-01-25']);
  });
  it('monthly keeps the start day, clamped to short months', () => {
    expect(turnDates('2027-01-31', 'monthly', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(turnDates('2028-01-30', 'monthly', 3)).toEqual(['2028-01-30', '2028-02-29', '2028-03-30']);
    expect(turnDates('2026-11-15', 'monthly', 3)).toEqual(['2026-11-15', '2026-12-15', '2027-01-15']);
  });
  it('semimonthly from the 15th follows the quincena (15 and last day)', () => {
    expect(turnDates('2027-01-15', 'semimonthly', 5)).toEqual(['2027-01-15', '2027-01-31', '2027-02-15', '2027-02-28', '2027-03-15']);
  });
  it('semimonthly from the last day of the month', () => {
    expect(turnDates('2027-02-28', 'semimonthly', 4)).toEqual(['2027-02-28', '2027-03-15', '2027-03-31', '2027-04-15']);
    expect(turnDates('2026-11-30', 'semimonthly', 3)).toEqual(['2026-11-30', '2026-12-15', '2026-12-31']);
  });
  it('semimonthly from another day: X and X+15', () => {
    expect(turnDates('2027-01-05', 'semimonthly', 4)).toEqual(['2027-01-05', '2027-01-20', '2027-02-05', '2027-02-20']);
    expect(turnDates('2027-01-20', 'semimonthly', 3)).toEqual(['2027-01-20', '2027-02-05', '2027-02-20']);
    // 14 + 15 = 29 does not exist in February: clamp, never skip or repeat
    expect(turnDates('2027-01-29', 'semimonthly', 5)).toEqual(['2027-01-29', '2027-02-14', '2027-02-28', '2027-03-14', '2027-03-29']);
    // a 30th in a 31-day month is not the last day: 15 and 30
    expect(turnDates('2027-01-30', 'semimonthly', 3)).toEqual(['2027-01-30', '2027-02-15', '2027-02-28']);
  });
  it('dates are strictly increasing for every frequency and start day of a year', () => {
    for (const f of ['weekly', 'biweekly', 'semimonthly', 'monthly'] as const)
      for (let d = 0; d < 366; d += 1) {
        const start = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
        const ds = turnDates(start, f, 30);
        expect(ds[0]).toBe(start);
        expect(ds).toHaveLength(30);
        for (let i = 1; i < ds.length; i++) {
          expect(ds[i] > ds[i - 1]).toBe(true);
          const gap = (Date.parse(ds[i]) - Date.parse(ds[i - 1])) / 86400000;
          if (f === 'semimonthly') {
            expect(gap).toBeGreaterThanOrEqual(13);
            expect(gap).toBeLessThanOrEqual(17);
          }
        }
      }
  });
  it('rejects bad input', () => {
    expect(() => turnDates('2027-02-30', 'weekly', 3)).toThrow();
    expect(() => turnDates('2027-02-01', 'weekly', -1)).toThrow();
    expect(() => turnDates('2027-02-01', 'daily' as never, 2)).toThrow();
    expect(turnDates('2027-02-01', 'weekly', 0)).toEqual([]);
  });
});
