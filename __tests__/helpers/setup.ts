import { migrate } from '../../src/data/db';
import { MemberRef, Repo, TandaInput } from '../../src/data/repo';
import { summarizeTanda } from '../../src/domain/tanda';
import { memoryDb, seqIds, fixedClock } from './sqlite';

export async function setup() {
  const db = memoryDb();
  await migrate(db);
  const repo = new Repo(db, seqIds(), fixedClock(), () => '2030-01-01');
  return { db, repo };
}

export const base = (p: Partial<TandaInput> = {}): TandaInput => ({
  name: 'Oficina',
  amount: 1000,
  frequency: 'weekly',
  startDate: '2027-01-04',
  recipientPays: true,
  commission: 0,
  ...p,
});

export const names = (...n: string[]): MemberRef[] => n.map((name) => ({ name, phone: null }));

export async function summary(repo: Repo, tandaId: string, today: string) {
  const [tandas, people, slots, payments, payouts] = await Promise.all([repo.listTandas(), repo.listPeople(), repo.listSlots(), repo.listPayments(), repo.listPayouts()]);
  const t = tandas.find((x) => x.id === tandaId)!;
  return summarizeTanda(t, slots, new Map(people.map((p) => [p.id, p])), payments, payouts, today);
}
