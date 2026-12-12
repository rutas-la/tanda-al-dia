import { formatMoney, parseAmount, splitEvenly } from '../src/domain/money';

describe('parseAmount', () => {
  it.each([
    ['10', 'USD', 1000],
    ['10.5', 'USD', 1050],
    ['10,50', 'USD', 1050],
    ['1.500', 'USD', 150000],
    ['1,500', 'USD', 150000],
    ['1.234,56', 'EUR', 123456],
    ['1,234.56', 'USD', 123456],
    ['1.234.567', 'USD', 123456700],
    ['10.555', 'USD', 1055500],
    [' $ 25 ', 'USD', 2500],
    ['0.01', 'USD', 1],
    ['15000', 'COP', 15000],
    ['15.000', 'COP', 15000],
    ['1.500.000', 'CLP', 1500000],
  ])('%s (%s) -> %d', (input, cur, expected) => {
    expect(parseAmount(input, cur)).toBe(expected);
  });

  it.each([[''], ['abc'], ['-5'], ['0'], ['0,00'], ['1.2.3'], ['12,5', ], ['1e5'], ['10.5555'], ['1,23,4'], ['0,5'], ['0.500'], ['1..2']])(
    'rejects %s',
    (input) => {
      const cur = input === '12,5' || input === '0,5' ? 'COP' : 'USD';
      expect(parseAmount(input, cur)).toBeNull();
    },
  );
});

describe('formatMoney', () => {
  it('formats with currency symbol and decimals', () => {
    expect(formatMoney(150050, 'USD', 'es')).toMatch(/1[.\s ]?500,50/);
    expect(formatMoney(15000, 'COP', 'es-CO')).toMatch(/15[.\s ]000/);
  });
  it('falls back for unknown currency codes', () => {
    expect(formatMoney(100, 'XXXX')).toContain('1');
  });
});

describe('splitEvenly', () => {
  it('splits exactly with remainder on first parts', () => {
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEvenly(1000, 3).reduce((a, b) => a + b)).toBe(1000);
    expect(splitEvenly(5, 5)).toEqual([1, 1, 1, 1, 1]);
  });
  it('validates input', () => {
    expect(() => splitEvenly(100, 0)).toThrow();
    expect(() => splitEvenly(0, 2)).toThrow();
    expect(() => splitEvenly(100, 1.5)).toThrow();
  });
  it('property: always sums to total and parts differ by at most 1', () => {
    for (let i = 0; i < 500; i++) {
      const total = 1 + Math.floor(Math.random() * 10_000_000);
      const n = 1 + Math.floor(Math.random() * 120);
      const p = splitEvenly(total, n);
      expect(p.reduce((a, b) => a + b, 0)).toBe(total);
      expect(Math.max(...p) - Math.min(...p)).toBeLessThanOrEqual(1);
    }
  });
});

describe('formatMoney per currency locale', () => {
  it.each([
    [123456750, 'MXN', '$1,234,567.50'],
    [1234568, 'COP', '$ 1.234.568'],
    [123456750, 'EUR', '1.234.567,50 €'],
    [99, 'USD', '$0.99'],
  ])('%d %s -> %s', (c, cur, out) => {
    expect(formatMoney(c, cur)).toBe(out);
  });
});

import { formatMoneyCompact } from '../src/domain/money';

describe('formatMoneyCompact', () => {
  it('keeps cents for small amounts and drops them for big ones', () => {
    expect(formatMoneyCompact(99999, 'USD')).toBe('$999.99');
    expect(formatMoneyCompact(25750000, 'USD')).toBe('$257,500');
    expect(formatMoneyCompact(-150000, 'USD')).toBe('-$1,500');
    expect(formatMoneyCompact(1500000, 'COP')).toMatch(/1\.500\.000/);
  });
});

import { centsToInput } from '../src/domain/money';

describe('centsToInput', () => {
  it('prefills whole amounts without decimals and keeps cents when there are any', () => {
    expect(centsToInput(300000)).toBe('3000');
    expect(centsToInput(1050)).toBe('10.50');
    expect(centsToInput(0)).toBe('0');
  });
});
