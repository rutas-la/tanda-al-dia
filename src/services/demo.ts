import { Platform } from 'react-native';
import { Repo } from '../data/repo';
import { addDays, addMonths, todayISO } from '../domain/dates';
import { turnDates } from '../domain/schedule';
import { Frequency } from '../domain/types';

/** Web-only demo data (the web build is a public demo for screenshots and previews). */
export async function maybeSeedDemo(repo: Repo): Promise<void> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if ((await repo.listTandas()).length > 0) return;
  await seedDemo(repo, todayISO());
}

export async function seedDemo(repo: Repo, t: string): Promise<void> {
  await repo.saveSettings({ organizerName: 'Rosa', currency: 'MXN', countryCode: '52', onboarded: true, lastBackupAt: new Date().toISOString() });
  const phone = (n: number) => `55 ${String(1200 + n * 37).padStart(4, '0')} ${String(3400 + n * 53).padStart(4, '0')}`;

  /** Pays every share of `who` for turns 1..upTo, `lateBy` days after each turn date (capped at today). */
  const make = async (
    name: string,
    amount: number,
    frequency: Frequency,
    start: string,
    names: string[],
    opts: { recipientPays?: boolean; commission?: number; delivered: number; paidUpTo: (i: number) => number; lateBy?: (i: number) => number },
  ) => {
    const known = await repo.listPeople();
    const tanda = await repo.createTanda(
      { name, amount, frequency, startDate: start, recipientPays: opts.recipientPays ?? true, commission: opts.commission ?? 0 },
      names.map((n, i) => {
        const p = known.find((k) => k.name === n);
        return p ? { personId: p.id } : { name: n, phone: phone(i + name.length) };
      }),
    );
    const slots = (await repo.listSlots()).filter((s) => s.tanda_id === tanda.id);
    const dates = turnDates(start, frequency, names.length);
    for (let round = 1; round <= names.length; round++) {
      for (const s of slots) {
        if (round > opts.paidUpTo(s.position)) continue;
        if (!(opts.recipientPays ?? true) && s.position === round) continue;
        const d = addDays(dates[round - 1], opts.lateBy?.(s.position) ?? -1);
        await repo.addPayment({ slotId: s.id, amount, date: d > t ? t : d, method: s.position % 3 === 0 ? 'transfer' : 'cash' });
      }
    }
    for (let round = 1; round <= opts.delivered; round++) {
      const pot = amount * ((opts.recipientPays ?? true) ? names.length : names.length - 1) - (opts.commission ?? 0);
      const d = dates[round - 1] > t ? t : dates[round - 1];
      await repo.addPayout({ tandaId: tanda.id, round, amount: pot, date: d });
    }
    return tanda;
  };

  const office = ['Rosa Martínez', 'Lupita Hernández', 'Carmen Ruiz', 'Javier Torres', 'Paty Sánchez', 'Miguel Ángel Cruz', 'Sofía Ramírez', 'Don Beto', 'Ana Flores', 'Karla Díaz'];
  // weekly, 5th turn is today: 4 pots delivered, a few people behind
  await make('Tanda de la oficina', 50000, 'weekly', addDays(t, -28), office, {
    delivered: 4,
    paidUpTo: (p) => (p === 4 ? 3 : p === 8 ? 2 : p === 6 ? 4 : 5),
    lateBy: (p) => (p === 5 ? 2 : -1),
  });
  const family = ['Mamá Lucha', 'Tía Rocío', 'Toño', 'Male', 'Rosa Martínez', 'Primo Chuy'];
  await make('Junta familiar', 200000, 'monthly', addMonths(t, -1), family, {
    recipientPays: false,
    delivered: 1,
    paidUpTo: (p) => (p === 3 ? 1 : 2),
  });
  await make('Tanda de las vecinas', 100000, 'biweekly', addDays(t, -14 * 6), ['Doña Mary', 'Leti', 'Claudia', 'Rosa Martínez', 'Gaby', 'Juanita'], {
    delivered: 6,
    paidUpTo: () => 6,
    commission: 0,
  });
}
