import { expectedPerRound, groupByPerson, isActive, potPerRound, reliability, shuffled } from '../src/domain/tanda';
import { base, names, setup, summary } from './helpers/setup';

describe('pot math', () => {
  it('pot = amount × numbers (or numbers − 1) minus commission', () => {
    expect(expectedPerRound({ amount: 500, recipient_pays: 1 }, 10)).toBe(5000);
    expect(expectedPerRound({ amount: 500, recipient_pays: 0 }, 10)).toBe(4500);
    expect(potPerRound({ amount: 500, recipient_pays: 1, commission: 200 }, 10)).toBe(4800);
  });
});

describe('summarizeTanda', () => {
  it('a fresh tanda: turn 1 is next, nothing late before its date', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto', 'Caro'));
    const x = await summary(repo, t.id, '2027-01-03');
    expect(x.size).toBe(3);
    expect(x.rounds.map((r) => [r.round, r.date, r.person?.name, r.expected, r.pot, r.state])).toEqual([
      [1, '2027-01-04', 'Ana', 3000, 3000, 'upcoming'],
      [2, '2027-01-11', 'Beto', 3000, 3000, 'upcoming'],
      [3, '2027-01-18', 'Caro', 3000, 3000, 'upcoming'],
    ]);
    expect(x.nextRound?.round).toBe(1);
    expect(x.lateTotal).toBe(0);
    expect(x.started).toBe(false);
    expect(x.slots.map((s) => s.totalDue)).toEqual([3000, 3000, 3000]);
    expect(isActive(x)).toBe(true);
  });

  it('due today is not late; the day after it is', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    let x = await summary(repo, t.id, '2027-01-04');
    expect(x.slots[0].rounds[0].status).toBe('due_today');
    expect(x.slots[0].dueNow).toBe(1000);
    expect(x.slots[0].late).toBe(0);
    expect(x.rounds[0].state).toBe('collecting');
    x = await summary(repo, t.id, '2027-01-05');
    expect(x.slots[0].rounds[0].status).toBe('late');
    expect(x.slots[0].late).toBe(1000);
    expect(x.slots[0].maxDaysLate).toBe(1);
    expect(x.lateCount).toBe(2);
    expect(x.lateTotal).toBe(2000);
  });

  it('payments settle the oldest turn first, partials included, and record lateness', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto', 'Caro'));
    const [ana] = (await repo.listSlots()).filter((s) => s.tanda_id === t.id);
    await repo.addPayment({ slotId: ana.id, amount: 1500, date: '2027-01-06', method: 'cash' });
    const x = await summary(repo, t.id, '2027-01-12');
    const r = x.slots[0].rounds;
    expect(r[0]).toMatchObject({ paid: 1000, remaining: 0, status: 'paid', paidOn: '2027-01-06', daysLate: 2 });
    expect(r[1]).toMatchObject({ paid: 500, remaining: 500, status: 'late' });
    expect(r[2]).toMatchObject({ paid: 0, remaining: 1000, status: 'pending' });
    expect(x.slots[0]).toMatchObject({ paid: 1500, remaining: 1500, late: 500, lateRounds: [2], maxDaysLate: 1 });
    expect(x.rounds[0].collected).toBe(1000);
    expect(x.rounds[0].missing.map((m) => m.person?.name)).toEqual(['Beto', 'Caro']);
  });

  it('prepaying future turns marks them paid on time', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const [ana] = await repo.listSlots();
    await repo.addPayment({ slotId: ana.id, amount: 2000, date: '2027-01-01', method: 'transfer' });
    const x = await summary(repo, t.id, '2027-01-20');
    expect(x.slots[0].rounds.map((r) => [r.status, r.daysLate])).toEqual([
      ['paid', 0],
      ['paid', 0],
    ]);
    expect(x.slots[0].remaining).toBe(0);
  });

  it('when the recipient does not pay their own turn, that share is 0 and the pot is smaller', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base({ recipientPays: false }), names('Ana', 'Beto', 'Caro'));
    const slots = await repo.listSlots();
    let x = await summary(repo, t.id, '2027-01-04');
    expect(x.rounds[0].expected).toBe(2000);
    expect(x.slots[0].rounds[0]).toMatchObject({ due: 0, status: 'none' });
    expect(x.slots[0].totalDue).toBe(2000);
    // Ana's first payment goes to turn 2 (turn 1 is hers and costs her nothing)
    await repo.addPayment({ slotId: slots[0].id, amount: 1000, date: '2027-01-04', method: 'cash' });
    await repo.addPayment({ slotId: slots[1].id, amount: 1000, date: '2027-01-04', method: 'cash' });
    await repo.addPayment({ slotId: slots[2].id, amount: 1000, date: '2027-01-04', method: 'cash' });
    x = await summary(repo, t.id, '2027-01-04');
    expect(x.slots[0].rounds[1]).toMatchObject({ paid: 1000, status: 'paid' });
    expect(x.rounds[0]).toMatchObject({ collected: 2000, state: 'ready' });
    expect(x.rounds[1].collected).toBe(1000);
  });

  it('delivering pots moves the next turn, tracks cash on hand, and finishes the tanda', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base({ commission: 100 }), names('Ana', 'Beto'));
    const slots = await repo.listSlots();
    for (const s of slots) await repo.addPayment({ slotId: s.id, amount: 2000, date: '2027-01-04', method: 'cash' });
    let x = await summary(repo, t.id, '2027-01-04');
    expect(x.rounds[0]).toMatchObject({ expected: 2000, pot: 1900, state: 'ready' });
    expect(x.onHand).toBe(4000);
    await repo.addPayout({ tandaId: t.id, round: 1, amount: 1900, date: '2027-01-04' });
    x = await summary(repo, t.id, '2027-01-05');
    expect(x.nextRound?.round).toBe(2);
    expect(x.rounds[0].state).toBe('delivered');
    expect(x.onHand).toBe(2100);
    await repo.addPayout({ tandaId: t.id, round: 2, amount: 1900, date: '2027-01-11' });
    x = await summary(repo, t.id, '2027-01-11');
    expect(x.finished).toBe(true);
    expect(x.nextRound).toBeNull();
    expect(x.onHand).toBe(200); // the organizer's commission
    expect(isActive(x)).toBe(false);
  });

  it('groups numbers of the same person', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const ana = (await repo.listPeople()).find((p) => p.name === 'Ana')!;
    await repo.addSlot(t.id, { personId: ana.id });
    const x = await summary(repo, t.id, '2027-01-12');
    const g = groupByPerson(x.slots);
    expect(g.map((y) => [y.person?.name, y.slots.length, y.late, y.lateRounds])).toEqual([
      ['Ana', 2, 4000, [1, 2]],
      ['Beto', 1, 2000, [1, 2]],
    ]);
  });
});

describe('reliability', () => {
  it('scores on time, late and unpaid shares', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const [ana] = await repo.listSlots();
    await repo.addPayment({ slotId: ana.id, amount: 1000, date: '2027-01-04', method: 'cash' });
    await repo.addPayment({ slotId: ana.id, amount: 1000, date: '2027-01-15', method: 'cash' });
    let x = await summary(repo, t.id, '2027-01-20');
    expect(reliability([x.slots[0]])).toEqual({ counted: 2, onTime: 1, late: 1, unpaid: 0, avgDaysLate: 4, score: 75 });
    expect(reliability([x.slots[1]])).toMatchObject({ counted: 2, unpaid: 2, score: 0 });
    x = await summary(repo, t.id, '2027-01-01');
    expect(reliability([x.slots[1]]).score).toBeNull();
  });
});

describe('shuffled', () => {
  it('keeps every item and is deterministic with a seeded source', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = shuffled([1, 2, 3, 4, 5, 6], rnd);
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    seed = 7;
    expect(shuffled([1, 2, 3, 4, 5, 6], rnd)).toEqual(out);
  });
  it('every position is reachable (rough uniformity)', () => {
    const counts = Array(4).fill(0);
    for (let i = 0; i < 4000; i++) counts[shuffled([0, 1, 2, 3]).indexOf(0)]++;
    for (const c of counts) expect(c).toBeGreaterThan(800);
  });
});
