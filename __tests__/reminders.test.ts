import { availableTemplates, calendarText, groupStatusText, nextShare, payoutText, receiptText, renderMessage, suggestTemplate, tandaRef, tandaTitle, turnsLabel } from '../src/domain/reminders';
import { groupByPerson } from '../src/domain/tanda';
import { base, names, setup, summary } from './helpers/setup';

async function scenario() {
  const { repo } = await setup();
  const t = await repo.createTanda(base({ name: 'Oficina', amount: 50000 }), names('Ana López', 'Beto', 'Caro'));
  const ana = (await repo.listPeople()).find((p) => p.name === 'Ana López')!;
  await repo.addSlot(t.id, { personId: ana.id });
  const slots = (await repo.listSlots()).sort((a, b) => a.position - b.position);
  // Beto pays turns 1 and 2; Caro pays turn 1; Ana pays nothing
  await repo.addPayment({ slotId: slots[1].id, amount: 100000, date: '2027-01-04', method: 'cash' });
  await repo.addPayment({ slotId: slots[2].id, amount: 50000, date: '2027-01-04', method: 'cash' });
  return { repo, t, ana };
}
const ctxFor = async (today: string, who: string) => {
  const { repo, t } = await scenario();
  const x = await summary(repo, t.id, today);
  const group = groupByPerson(x.slots).find((g) => g.person?.name === who)!;
  return { summary: x, group, organizer: 'Rosa', currency: 'MXN', today };
};

describe('messages', () => {
  it('late reminder adds every number of the person and names the turns', async () => {
    const ctx = await ctxFor('2027-01-12', 'Ana López');
    expect(availableTemplates(ctx)).toEqual(['late', 'upcoming', 'collect']);
    expect(suggestTemplate(ctx)).toBe('late');
    const text = renderMessage('late', ctx);
    expect(text).toContain('Hola Ana 👋, te escribe Rosa por la tanda «Oficina».');
    expect(text).toContain('de los turnos 1 y 2 por $2,000.00 (tienes 2 números), con 8 días de atraso');
    expect(text).toContain('Así le entregamos el pozo completo');
  });

  it('once the late pots were delivered, the late reminder does not promise a complete pot', async () => {
    const { repo, t } = await scenario();
    await repo.addPayout({ tandaId: t.id, round: 1, amount: 0, date: '2027-01-04' });
    await repo.addPayout({ tandaId: t.id, round: 2, amount: 0, date: '2027-01-11' });
    const x = await summary(repo, t.id, '2027-01-12');
    const group = groupByPerson(x.slots).find((g) => g.person?.name === 'Ana López')!;
    const text = renderMessage('late', { summary: x, group, organizer: 'Rosa', currency: 'MXN', today: '2027-01-12' });
    expect(text).not.toContain('pozo completo');
    expect(text).toContain('¿Me lo puedes pasar hoy? Si ya pagaste');
  });

  it('upcoming reminder: next unpaid turn, who collects, and "hoy"', async () => {
    let ctx = await ctxFor('2027-01-11', 'Caro');
    expect(suggestTemplate(ctx)).toBe('upcoming');
    expect(renderMessage('upcoming', ctx)).toContain('Te recuerdo tu aporte del turno 2: $500.00, hoy (cobra Beto).');
    ctx = await ctxFor('2027-01-05', 'Beto');
    expect(nextShare(ctx.group)).toMatchObject({ round: 3, amount: 50000 });
    expect(renderMessage('upcoming', ctx)).toMatch(/turno 3: \$500\.00, el \w+\.? 18 \w+\.? \(cobra Caro\)/);
  });

  it('collect message uses the next pot of the person', async () => {
    const ctx = await ctxFor('2027-01-01', 'Caro');
    expect(renderMessage('collect', ctx)).toMatch(/^¡Hola Caro! 🎉 En la tanda «Oficina» te toca cobrar el turno 3 el .+: \$2,000\.00\./);
  });

  it('thanks message only when there is a payment', async () => {
    const ctx = await ctxFor('2027-01-12', 'Beto');
    expect(availableTemplates(ctx)).toContain('thanks');
    expect(renderMessage('thanks', ctx)).toBe('Hola Beto, Rosa te confirma que recibió tu aporte para la tanda «Oficina». ¡Estás al día, gracias!');
    expect(renderMessage('thanks', { ...ctx, organizer: '' })).toBe('Hola Beto, te confirmo que recibí tu aporte para la tanda «Oficina». ¡Estás al día, gracias!');
    expect(availableTemplates(await ctxFor('2027-01-12', 'Ana López'))).not.toContain('thanks');
  });

  it('without an organizer name the message is in first person', async () => {
    const ctx = { ...(await ctxFor('2027-01-12', 'Ana López')), organizer: ' ' };
    expect(renderMessage('late', ctx)).toMatch(/^Hola Ana 👋, te escribo por la tanda/);
  });
});

describe('group texts', () => {
  it('status of a turn: who paid, who is missing and how much', async () => {
    const { repo, t } = await scenario();
    const x = await summary(repo, t.id, '2027-01-04');
    const text = groupStatusText(x, x.rounds[0], 'MXN', '2027-01-04');
    expect(text.split('\n')).toEqual([
      '📋 Tanda «Oficina» · Turno 1 de 4',
      '💰 Cobra: Ana López (hoy) · $2,000.00',
      'Aporte: $500.00 por número',
      '',
      '✅ Pagaron (2): Beto, Caro',
      '⏳ Faltan (1): Ana López ($1,000.00)',
    ]);
  });

  it('calendar lists every turn and marks delivered ones', async () => {
    const { repo, t } = await scenario();
    await repo.addPayout({ tandaId: t.id, round: 1, amount: 150000, date: '2027-01-04' });
    const x = await summary(repo, t.id, '2027-01-05');
    const lines = calendarText(x, 'MXN').split('\n');
    expect(lines[0]).toBe('🗓️ Tanda «Oficina»');
    expect(lines[1]).toBe('4 números · semanal · aporte $500.00 · pozo $2,000.00');
    expect(lines[3]).toMatch(/^✔️ .* · Ana López$/);
    expect(lines[4]).toMatch(/^2\. .* · Beto$/);
    expect(lines).toHaveLength(7);
  });

  it('receipt and payout texts', () => {
    expect(
      receiptText({ tandaName: 'Oficina', personName: 'Ana', amount: 50000, date: '2027-01-04', method: 'transfer', rounds: [1], dueAfter: 0, currency: 'MXN', receiptNo: '7', organizer: 'Rosa' }),
    ).toMatch(/^🧾 Recibo N\.º 7 · Tanda «Oficina»\nRecibí \$500\.00 de Ana \(transferencia\) el .+\.\nAporte del turno 1\.\nAl día\. ¡Gracias!\n— Rosa$/);
    expect(receiptText({ tandaName: 'O', personName: 'A', amount: 100, date: '2027-01-04', method: 'cash', rounds: [], dueAfter: 50, currency: 'USD' })).toContain(
      'Pendiente a hoy: $0.50.',
    );
    expect(payoutText({ tandaName: 'O', round: 2, personName: 'Beto', amount: 100000, date: '2027-01-11', currency: 'MXN', next: { personName: 'Caro', date: '2027-01-18' } })).toMatch(
      /se entregó el pozo del turno 2 a Beto \(\$1,000\.00\)\.\nPróximo turno: Caro, /,
    );
  });

  it('turnsLabel', () => {
    expect(turnsLabel([])).toBe('');
    expect(turnsLabel([3])).toBe('del turno 3');
    expect(turnsLabel([1, 2, 4])).toBe('de los turnos 1, 2 y 4');
  });
});

describe('tanda names', () => {
  it('does not repeat "tanda" when the name already says it', () => {
    expect(tandaRef('Oficina')).toBe('la tanda «Oficina»');
    expect(tandaRef(' Tanda de la oficina ')).toBe('«Tanda de la oficina»');
    expect(tandaRef('Junta familiar')).toBe('«Junta familiar»');
    expect(tandaRef('Pasanaku del mercado')).toBe('«Pasanaku del mercado»');
    expect(tandaRef('Tandem')).toBe('la tanda «Tandem»');
    expect(tandaTitle('Oficina')).toBe('Tanda «Oficina»');
    expect(tandaTitle('Círculo de ahorro')).toBe('«Círculo de ahorro»');
  });
});
