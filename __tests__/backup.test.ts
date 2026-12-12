import { BACKUP_APP, BackupError, exportBackup, parseBackup, restoreBackup } from '../src/data/backup';
import { base, names, setup, summary } from './helpers/setup';

async function filled() {
  const env = await setup();
  const { repo } = env;
  await repo.saveSettings({ organizerName: 'Rosa', currency: 'MXN', countryCode: '52' });
  const t = await repo.createTanda(base({ commission: 100, note: 'los lunes' }), names('Ana', 'Beto', 'Caro'));
  const gone = await repo.createTanda(base({ name: 'Borrada' }), names('Dani', 'Eli'));
  const slots = (await repo.listSlots()).filter((s) => s.tanda_id === t.id);
  await repo.addPayment({ slotId: slots[0].id, amount: 1500, date: '2027-01-04', method: 'transfer', note: 'adelantó' });
  const del = await repo.addPayment({ slotId: slots[1].id, amount: 100, date: '2027-01-04', method: 'cash' });
  await repo.deletePayment(del.id);
  await repo.addPayout({ tandaId: t.id, round: 1, amount: 2900, date: '2027-01-04' });
  await repo.deleteTanda(gone.id);
  return { ...env, t };
}

describe('backup', () => {
  it('round-trips everything live and drops deleted rows', async () => {
    const { db, repo, t } = await filled();
    const b = await exportBackup(db, await repo.getSettings(), new Date('2027-01-05T10:00:00Z'));
    expect(b.app).toBe(BACKUP_APP);
    expect(b.tandas.map((x) => x.name)).toEqual(['Oficina']);
    expect(b.slots).toHaveLength(3);
    expect(b.payments).toHaveLength(1);
    expect(b.people).toHaveLength(5); // contacts stay even when their tanda is deleted
    const text = JSON.stringify(b);
    const before = await summary(repo, t.id, '2027-01-12');

    const other = await setup();
    await other.repo.createTanda(base({ name: 'Se reemplaza' }), names('X', 'Y'));
    const parsed = parseBackup(text);
    expect(await restoreBackup(other.db, parsed)).toEqual({ tandas: 1, payments: 1 });
    const after = await summary(other.repo, t.id, '2027-01-12');
    expect(after.slots.map((s) => [s.person?.name, s.paid, s.late])).toEqual(before.slots.map((s) => [s.person?.name, s.paid, s.late]));
    expect(after.rounds[0].payout?.amount).toBe(2900);
    expect(await other.repo.getSettings()).toMatchObject({ organizerName: 'Rosa', currency: 'MXN', countryCode: '52', onboarded: true, receiptSeq: 2 });
    expect((await other.repo.listTandas()).map((x) => x.name)).toEqual(['Oficina']);
    // the next receipt continues the numbering
    const p = await other.repo.addPayment({ slotId: after.slots[2].slot.id, amount: 100, date: '2027-01-12', method: 'cash' });
    expect(p.receipt_no).toBe(3);
  });

  const valid = async () => {
    const { db, repo } = await filled();
    return JSON.parse(JSON.stringify(await exportBackup(db, await repo.getSettings())));
  };

  it.each<[string, (b: Record<string, any>) => void, RegExp]>([
    ['other app', (b) => (b.app = 'club-al-dia'), /no es de Tanda al Día/],
    ['newer version', (b) => (b.version = 99), /versión más nueva/],
    ['missing table', (b) => delete b.payouts, /payouts/],
    ['bad id', (b) => (b.tandas[0].id = "x'; DROP TABLE tandas;--"), /tandas 1: id/],
    ['bad amount', (b) => (b.tandas[0].amount = -5), /montos/],
    ['float amount', (b) => (b.payments[0].amount = 10.5), /monto/],
    ['bad frequency', (b) => (b.tandas[0].frequency = 'daily'), /frecuencia/],
    ['bad date', (b) => (b.payments[0].date = '2027-02-30'), /fecha/],
    ['huge name', (b) => (b.people[0].name = 'x'.repeat(61)), /datos/],
    ['orphan payment', (b) => (b.payments[0].slot_id = 'ffffffff-0000'), /número inexistente/],
    ['orphan slot', (b) => (b.slots[0].person_id = 'ffffffff-0000'), /referencia/],
    ['gap in turns', (b) => (b.slots[2].position = 5), /turnos/],
    ['duplicated turn', (b) => (b.slots[2].position = 1), /turnos/],
    ['pot for a turn that does not exist', (b) => (b.payouts[0].round = 4), /entregas/],
    ['pot delivered twice', (b) => b.payouts.push({ ...b.payouts[0], id: 'ffffffff-1111' }), /entregas/],
    ['duplicated id', (b) => b.people.push({ ...b.people[0] }), /ids repetidos/],
    ['commission bigger than the pot', (b) => (b.tandas[0].commission = 999999), /comisión/],
    ['pot of turn 2 without turn 1', (b) => (b.payouts[0].round = 2), /entregas/],
    ['bad holder date', (b) => (b.slots[0].holder_since = 'ayer'), /titular/],
    ['overpaid number', (b) => (b.payments[0].amount = 999999), /pagos de más/],
  ])('rejects %s', async (_name, mutate, msg) => {
    const b = await valid();
    mutate(b);
    expect(() => parseBackup(JSON.stringify(b))).toThrow(msg);
  });

  it('rejects junk and sanitizes settings', async () => {
    expect(() => parseBackup('not json')).toThrow(BackupError);
    expect(() => parseBackup('[]')).toThrow(BackupError);
    expect(() => parseBackup('null')).toThrow(BackupError);
    const b = await valid();
    b.settings = { organizerName: 'x'.repeat(100), currency: 'BTC', countryCode: '+52', receiptSeq: -3 };
    expect(parseBackup(JSON.stringify(b)).settings).toEqual({ organizerName: 'x'.repeat(60), currency: 'USD', countryCode: '', receiptSeq: 0 });
  });

  it('a failed restore leaves the phone untouched', async () => {
    const { db, repo } = await setup();
    await repo.createTanda(base({ name: 'Mía' }), names('A1', 'B1'));
    const b = await valid();
    b.payments[0].slot_id = b.slots[1].id; // valid shape
    const parsed = parseBackup(JSON.stringify(b));
    parsed.payments.push({ ...parsed.payments[0] }); // duplicate primary key: the insert fails mid-way
    await expect(restoreBackup(db, parsed)).rejects.toThrow();
    expect((await repo.listTandas()).map((t) => t.name)).toEqual(['Mía']);
  });
});
