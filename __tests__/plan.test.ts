import { canAddTanda, FREE_ACTIVE_TANDAS, hasFeature, PRICING, PRO_FEATURES } from '../src/domain/plan';

describe('plan limits', () => {
  it('allows one active tanda for free', () => {
    expect(FREE_ACTIVE_TANDAS).toBe(1);
    expect(canAddTanda(0, false)).toBe(true);
    expect(canAddTanda(1, false)).toBe(false);
    expect(canAddTanda(40, true)).toBe(true);
  });
  it('gates Pro features', () => {
    for (const f of Object.keys(PRO_FEATURES) as (keyof typeof PRO_FEATURES)[]) {
      expect(hasFeature(f, false)).toBe(false);
      expect(hasFeature(f, true)).toBe(true);
    }
  });
  it('keeps store ids and prices in sync with the docs', () => {
    expect(PRICING.productIds).toEqual({ monthly: 'tanda_pro_mensual', lifetime: 'tanda_pro_vitalicio' });
    expect(PRICING.packageName).toBe('com.rutasla.tandaaldia');
    expect(PRICING.monthlyUSD).toBe(1.99);
    expect(PRICING.lifetimeUSD).toBe(9.99);
  });
});
