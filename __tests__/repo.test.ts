import { ValidationError } from '../src/data/repo';
import { reliability } from '../src/domain/tanda';
import { base, names, setup, summary } from './helpers/setup';

const slotsOf = async (repo: Awaited<ReturnType<typeof setup>>['repo'], tandaId: string) =>
  (await repo.listSlots()).filter((s) => s.tanda_id === tandaId).sort((a, b) => a.position - b.position);

describe('createTanda', () => {
  it('creates people and numbers in order, reusing contacts', async () => {
    const { repo } = await setup();
    const t1 = await repo.createTanda(base(), names('Ana', 'Beto'));
    const ana = (await repo.listPeople()).find((p) => p.name === 'Ana')!;
    const t2 = await repo.createTanda(base({ name: 'Familia' }), [{ personId: ana.id }, { name: '  Caro   López ', phone: ' 55 1234 5678 ' }, { personId: ana.id }]);
    expect((await repo.listPeople()).map((p) => [p.name, p.phone])).toEqual([
      ['Ana', null],
      ['Beto', null],
      ['Caro López', '55 1234 5678'],
    ]);
    expect((await slotsOf(repo, t2.id)).map((s) => [s.position, s.person_id === ana.id])).toEqual([
      [1, true],
      [2, false],
      [3, true],
    ]);
    expect((await slotsOf(repo, t1.id)).length).toBe(2);
  });

  it.each([
    [base({ name: '  ' }), 'nombre'],
    [base({ amount: 0 }), 'aporte'],
    [base({ amount: 1.5 }), 'aporte'],
    [base({ frequency: 'daily' as never }), 'cada cuánto'],
    [base({ startDate: '2027-02-30' }), 'primer turno'],
    [base({ commission: -1 }), 'comisión'],
    [base({ commission: 2000 }), 'pozo'],
  ])('validates %#', async (input, msg) => {
    const { repo } = await setup();
    await expect(repo.createTanda(input, names('Ana', 'Beto'))).rejects.toThrow(new RegExp(msg));
    expect(await repo.listTandas()).toEqual([]);
    expect(await repo.listPeople()).toEqual([]);
  });

  it('needs 2..100 numbers and real names, all or nothing', async () => {
    const { repo } = await setup();
    await expect(repo.createTanda(base(), names('Ana'))).rejects.toThrow('al menos 2');
    await expect(repo.createTanda(base(), names(...Array.from({ length: 101 }, (_, i) => `P${i}`)))).rejects.toThrow('Máximo 100');
    await expect(repo.createTanda(base(), names('Ana', ' '))).rejects.toThrow('nombre');
    await expect(repo.createTanda(base(), [{ name: 'Ana' }, { personId: 'nope-0000' }])).rejects.toThrow('no existe');
    expect(await repo.listPeople()).toEqual([]);
    expect(await repo.listTandas()).toEqual([]);
  });
});

describe('updating rules', () => {
  it('everything can change before the first payment; afterwards only name, note and commission', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    await repo.updateTanda(t.id, base({ name: 'Nueva', amount: 2000, frequency: 'monthly', startDate: '2027-02-01', recipientPays: false }));
    expect((await repo.listTandas())[0]).toMatchObject({ name: 'Nueva', amount: 2000, frequency: 'monthly', start_date: '2027-02-01', recipient_pays: 0 });
    const [ana] = await slotsOf(repo, t.id);
    await repo.addPayment({ slotId: ana.id, amount: 500, date: '2027-02-01', method: 'cash' });
    const now = base({ name: 'Nueva', amount: 2000, frequency: 'monthly', startDate: '2027-02-01', recipientPays: false });
    await expect(repo.updateTanda(t.id, { ...now, amount: 3000 })).rejects.toThrow('ya empezó');
    await expect(repo.updateTanda(t.id, { ...now, frequency: 'weekly' })).rejects.toThrow('ya empezó');
    await expect(repo.updateTanda(t.id, { ...now, startDate: '2027-02-02' })).rejects.toThrow('ya empezó');
    await expect(repo.updateTanda(t.id, { ...now, recipientPays: true })).rejects.toThrow('ya empezó');
    await repo.updateTanda(t.id, { ...now, name: 'Otra', commission: 100, note: 'viernes' });
    expect((await repo.listTandas())[0]).toMatchObject({ name: 'Otra', commission: 100, note: 'viernes' });
    await expect(repo.updateTanda(t.id, { ...now, commission: 2000 })).rejects.toThrow('pozo');
  });

  it('adding or removing numbers only before it starts; removing renumbers the turns', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto', 'Caro'));
    const [, beto] = await slotsOf(repo, t.id);
    await repo.removeSlot(beto.id);
    expect((await summary(repo, t.id, '2027-01-01')).slots.map((s) => [s.slot.position, s.person?.name])).toEqual([
      [1, 'Ana'],
      [2, 'Caro'],
    ]);
    await expect(repo.removeSlot((await slotsOf(repo, t.id))[0].id)).rejects.toThrow('al menos 2');
    await repo.addSlot(t.id, { name: 'Dani' });
    const slots = await slotsOf(repo, t.id);
    expect(slots.map((s) => s.position)).toEqual([1, 2, 3]);
    await repo.addPayment({ slotId: slots[0].id, amount: 1000, date: '2027-01-04', method: 'cash' });
    await expect(repo.addSlot(t.id, { name: 'Eli' })).rejects.toThrow('ya empezó');
    await expect(repo.removeSlot(slots[2].id)).rejects.toThrow('ya empezó');
  });

  it('removing a number cannot leave the commission larger than the pot', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base({ commission: 2500 }), names('Ana', 'Beto', 'Caro'));
    const [, beto] = await slotsOf(repo, t.id);
    await expect(repo.removeSlot(beto.id)).rejects.toThrow('pozo');
  });
});

describe('turn order', () => {
  it('setOrder reorders; swap trades two turns; delivered turns are fixed', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto', 'Caro', 'Dani'));
    const [a, b, c, d] = await slotsOf(repo, t.id);
    await repo.setOrder(t.id, [d.id, c.id, b.id, a.id]);
    const order = async () => (await summary(repo, t.id, '2027-01-01')).rounds.map((r) => r.person?.name);
    expect(await order()).toEqual(['Dani', 'Caro', 'Beto', 'Ana']);
    await repo.swapSlots(a.id, c.id);
    expect(await order()).toEqual(['Dani', 'Ana', 'Beto', 'Caro']);
    await repo.addPayout({ tandaId: t.id, round: 1, amount: 0, date: '2027-01-04' });
    await expect(repo.swapSlots(d.id, b.id)).rejects.toThrow('turno 1 ya se cobró');
    await expect(repo.setOrder(t.id, [a.id, d.id, b.id, c.id])).rejects.toThrow('ya se cobró');
    await repo.swapSlots(b.id, c.id);
    expect(await order()).toEqual(['Dani', 'Ana', 'Caro', 'Beto']);
    await expect(repo.setOrder(t.id, [a.id, b.id, c.id])).rejects.toThrow('no coincide');
    await expect(repo.setOrder(t.id, [a.id, a.id, b.id, c.id])).rejects.toThrow('no coincide');
    await expect(repo.swapSlots(a.id, a.id)).rejects.toThrow(ValidationError);
  });

  it('swapping keeps every payment and each number’s total, even when the recipient does not pay', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base({ recipientPays: false }), names('Ana', 'Beto', 'Caro'));
    const [a, , c] = await slotsOf(repo, t.id);
    await repo.addPayment({ slotId: c.id, amount: 1000, date: '2027-01-04', method: 'cash' });
    await repo.swapSlots(a.id, c.id);
    const x = await summary(repo, t.id, '2027-01-04');
    expect(x.slots.map((s) => [s.person?.name, s.paid, s.totalDue])).toEqual([
      ['Caro', 1000, 2000],
      ['Beto', 0, 2000],
      ['Ana', 0, 2000],
    ]);
    // Caro now collects turn 1, so her payment goes to turn 2
    expect(x.slots[0].rounds[1].paid).toBe(1000);
  });

  it('changeHolder hands the number (and its payments) to someone else', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const [a] = await slotsOf(repo, t.id);
    await repo.addPayment({ slotId: a.id, amount: 1000, date: '2027-01-04', method: 'cash' });
    await repo.changeHolder(a.id, { name: 'Eli', phone: '5512345678' });
    const x = await summary(repo, t.id, '2027-01-04');
    expect(x.slots[0]).toMatchObject({ paid: 1000 });
    expect(x.slots[0].person?.name).toBe('Eli');
    expect((await repo.listPeople()).map((p) => p.name)).toEqual(['Ana', 'Beto', 'Eli']);
    await repo.deletePerson((await repo.listPeople())[0].id);
    expect((await repo.listPeople()).map((p) => p.name)).toEqual(['Beto', 'Eli']);
    await expect(repo.deletePerson((await repo.listPeople())[0].id)).rejects.toThrow('tiene números');
  });
});

describe('payments', () => {
  it('validates, numbers receipts and never lets a number pay more than its total', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const [a, b] = await slotsOf(repo, t.id);
    await expect(repo.addPayment({ slotId: a.id, amount: 0, date: '2027-01-04', method: 'cash' })).rejects.toThrow('monto');
    await expect(repo.addPayment({ slotId: a.id, amount: 10, date: '2027-13-01', method: 'cash' })).rejects.toThrow('Fecha');
    await expect(repo.addPayment({ slotId: a.id, amount: 10, date: '2027-01-04', method: 'card' as never })).rejects.toThrow('Medio');
    await expect(repo.addPayment({ slotId: 'nope-0000', amount: 10, date: '2027-01-04', method: 'cash' })).rejects.toThrow('no existe');
    await expect(repo.addPayment({ slotId: a.id, amount: 2001, date: '2027-01-04', method: 'cash' })).rejects.toThrow('supera');
    const p1 = await repo.addPayment({ slotId: a.id, amount: 1500, date: '2027-01-04', method: 'cash', note: ' en  mano ' });
    const p2 = await repo.addPayment({ slotId: b.id, amount: 500, date: '2027-01-04', method: 'transfer' });
    expect([p1.receipt_no, p2.receipt_no, p1.note]).toEqual([1, 2, 'en mano']);
    await expect(repo.addPayment({ slotId: a.id, amount: 501, date: '2027-01-05', method: 'cash' })).rejects.toThrow('supera');
    await repo.addPayment({ slotId: a.id, amount: 500, date: '2027-01-05', method: 'cash' });
    await expect(repo.addPayment({ slotId: a.id, amount: 1, date: '2027-01-05', method: 'cash' })).rejects.toThrow('ya pagó todos');
    expect((await repo.getSettings()).receiptSeq).toBe(3);
    // deleting a payment never reuses its receipt number
    await repo.deletePayment(p2.id);
    const p4 = await repo.addPayment({ slotId: b.id, amount: 100, date: '2027-01-06', method: 'cash' });
    expect(p4.receipt_no).toBe(4);
    expect(await repo.slotRemaining(b.id)).toBe(1900);
  });
});

describe('dates and holders', () => {
  it('payments and deliveries cannot be dated in the future', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const [a] = await slotsOf(repo, t.id);
    await expect(repo.addPayment({ slotId: a.id, amount: 100, date: '2030-01-02', method: 'cash' })).rejects.toThrow('futura');
    await expect(repo.addPayout({ tandaId: t.id, round: 1, amount: 100, date: '2030-01-02' })).rejects.toThrow('futura');
    await repo.addPayment({ slotId: a.id, amount: 100, date: '2030-01-01', method: 'cash' });
  });

  it('a new holder does not inherit the old holder’s track record', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base({ startDate: '2029-12-01' }), names('Beto', 'Caro', 'Dani', 'Eli', 'Fer', 'Gabi'));
    const [b] = await slotsOf(repo, t.id);
    await repo.addPayment({ slotId: b.id, amount: 1000, date: '2029-12-20', method: 'cash' });
    await repo.changeHolder(b.id, { name: 'Nueva' });
    expect((await slotsOf(repo, t.id))[0].holder_since).toBe('2030-01-01');
    const x = await summary(repo, t.id, '2030-01-20');
    // only the 2030-01-05 turn is hers (unpaid); the December turns, one paid late by Beto, are not
    expect(reliability([x.slots[0]])).toMatchObject({ counted: 1, onTime: 0, late: 0, unpaid: 1 });
    // changing to the same person keeps the history
    await repo.changeHolder(b.id, { personId: (await slotsOf(repo, t.id))[0].person_id });
    expect((await slotsOf(repo, t.id))[0].holder_since).toBe('2030-01-01');
  });
});

describe('pots', () => {
  it('in order, once each, and undo only the latest', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto', 'Caro'));
    await expect(repo.addPayout({ tandaId: t.id, round: 2, amount: 3000, date: '2027-01-04' })).rejects.toThrow('turno 1');
    await expect(repo.addPayout({ tandaId: t.id, round: 4, amount: 3000, date: '2027-01-04' })).rejects.toThrow('Turno inválido');
    await expect(repo.addPayout({ tandaId: t.id, round: 1, amount: -1, date: '2027-01-04' })).rejects.toThrow('monto');
    const p1 = await repo.addPayout({ tandaId: t.id, round: 1, amount: 3000, date: '2027-01-04' });
    await expect(repo.addPayout({ tandaId: t.id, round: 1, amount: 3000, date: '2027-01-04' })).rejects.toThrow('ya se entregó');
    const p2 = await repo.addPayout({ tandaId: t.id, round: 2, amount: 2500, date: '2027-01-11', note: 'faltó Caro' });
    await expect(repo.deletePayout(p1.id)).rejects.toThrow('última');
    await repo.deletePayout(p2.id);
    await repo.deletePayout(p1.id);
    expect(await repo.listPayouts()).toEqual([]);
    // the unique index allows re-delivering after an undo
    await repo.addPayout({ tandaId: t.id, round: 1, amount: 3000, date: '2027-01-05' });
    expect((await repo.listPayouts()).map((p) => p.date)).toEqual(['2027-01-05']);
  });
});

describe('close, reopen, delete', () => {
  it('a closed tanda is read-only until reopened', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const [a] = await slotsOf(repo, t.id);
    await repo.closeTanda(t.id);
    expect((await summary(repo, t.id, '2027-01-04')).closed).toBe(true);
    await expect(repo.addPayment({ slotId: a.id, amount: 100, date: '2027-01-04', method: 'cash' })).rejects.toThrow('cerrada');
    await expect(repo.addPayout({ tandaId: t.id, round: 1, amount: 100, date: '2027-01-04' })).rejects.toThrow('cerrada');
    await expect(repo.updateTanda(t.id, base())).rejects.toThrow('cerrada');
    await expect(repo.swapSlots(a.id, (await slotsOf(repo, t.id))[1].id)).rejects.toThrow('cerrada');
    await expect(repo.changeHolder(a.id, { name: 'X' })).rejects.toThrow('cerrada');
    await repo.reopenTanda(t.id);
    await repo.addPayment({ slotId: a.id, amount: 100, date: '2027-01-04', method: 'cash' });
  });

  it('deleting removes the tanda, its numbers, payments and pots but keeps contacts', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const keep = await repo.createTanda(base({ name: 'Otra' }), names('Caro', 'Dani'));
    const [a] = await slotsOf(repo, t.id);
    await repo.addPayment({ slotId: a.id, amount: 1000, date: '2027-01-04', method: 'cash' });
    await repo.addPayout({ tandaId: t.id, round: 1, amount: 1000, date: '2027-01-04' });
    await repo.deleteTanda(t.id);
    expect((await repo.listTandas()).map((x) => x.id)).toEqual([keep.id]);
    expect((await repo.listSlots()).every((s) => s.tanda_id === keep.id)).toBe(true);
    expect(await repo.listPayments()).toEqual([]);
    expect(await repo.listPayouts()).toEqual([]);
    expect((await repo.listPeople()).length).toBe(4);
    await expect(repo.deleteTanda(t.id)).rejects.toThrow('no existe');
  });
});

describe('settings', () => {
  it('cleans and validates', async () => {
    const { repo } = await setup();
    expect(await repo.saveSettings({ organizerName: '  Rosa   M. ', countryCode: '52', currency: 'MXN' })).toMatchObject({ organizerName: 'Rosa M.', countryCode: '52', currency: 'MXN' });
    await expect(repo.saveSettings({ countryCode: '+52' })).rejects.toThrow('país');
  });
  it('ignores corrupt stored values', async () => {
    const { repo, db } = await setup();
    await db.runAsync("INSERT INTO settings (key,value) VALUES ('receiptSeq','{bad'), ('onboarded','\"yes\"'), ('junk','1')");
    expect(await repo.getSettings()).toMatchObject({ receiptSeq: 0, onboarded: false });
  });
});

describe('concurrency', () => {
  it('two payments at the same instant cannot overpay a number', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base(), names('Ana', 'Beto'));
    const [a] = await slotsOf(repo, t.id);
    const r = await Promise.allSettled([
      repo.addPayment({ slotId: a.id, amount: 1500, date: '2027-01-04', method: 'cash' }),
      repo.addPayment({ slotId: a.id, amount: 1500, date: '2027-01-04', method: 'cash' }),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await repo.slotRemaining(a.id)).toBe(500);
  });
});
