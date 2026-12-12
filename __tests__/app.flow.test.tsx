import { act, cleanup, fireEvent, renderRouter as baseRenderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, Linking } from 'react-native';
import { migrate } from '../src/data/db';
import { MemberRef, Repo, TandaInput } from '../src/data/repo';
import { addDays, todayISO } from '../src/domain/dates';
import { memoryDb, seqIds } from './helpers/sqlite';

let mockHandle: { repo: Repo; db: ReturnType<typeof memoryDb> };
let mockPro = false;

jest.mock('../src/services/database', () => ({ openRepo: () => Promise.resolve(mockHandle) }));
jest.mock('../src/services/billing', () => ({
  billingEnabled: false,
  isProActive: () => Promise.resolve(mockPro),
  onProChange: () => () => {},
  loadOffers: () => Promise.resolve([]),
  restore: () => Promise.resolve(false),
  buy: jest.fn(),
}));
jest.mock('../src/services/files', () => ({
  sharePdf: jest.fn(() => Promise.resolve()),
  shareText: jest.fn(() => Promise.resolve()),
  pickTextFile: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ currencyCode: 'MXN' }] }));

const files = jest.requireMock('../src/services/files') as { sharePdf: jest.Mock; shareText: jest.Mock; pickTextFile: jest.Mock };
const APP = './src/app';
const TODAY = todayISO();

type Btn = { text: string; onPress?: () => void };
/** Auto-presses the alert button with this label. */
function pressInAlerts(label?: string) {
  return jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    const b = (buttons as Btn[] | undefined)?.find((x) => x.text === label);
    if (b?.onPress) setTimeout(() => b.onPress!(), 0);
  });
}

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

async function renderRouter(...args: Parameters<typeof baseRenderRouter>) {
  await cleanup();
  return baseRenderRouter(...args);
}

beforeEach(async () => {
  const db = memoryDb();
  await migrate(db);
  mockHandle = { db, repo: new Repo(db, seqIds()) };
  mockPro = false;
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

async function onboard() {
  await mockHandle.repo.saveSettings({ onboarded: true, organizerName: 'Rosa', currency: 'MXN', countryCode: '52' });
}

const tandaInput = (p: Partial<TandaInput> = {}): TandaInput => ({ name: 'Oficina', amount: 50000, frequency: 'weekly', startDate: TODAY, recipientPays: true, commission: 0, ...p });
const people = (...n: string[]): MemberRef[] => n.map((name, i) => ({ name, phone: `55 1234 00${i}${i}` }));

const realImmediate: (cb: () => void) => void = jest.requireActual('timers').setImmediate;
/** Polls a database check without overlapping act() scopes (waitFor with async callbacks does). */
async function eventually(check: () => Promise<void>) {
  for (let i = 0; ; i++) {
    try {
      await check();
      return;
    } catch (e) {
      if (i >= 60) throw e;
      await act(async () => {
        try {
          jest.advanceTimersByTime(50);
        } catch {
          /* real timers */
        }
        await new Promise<void>((r) => realImmediate(r));
      });
    }
  }
}

const slots = async (tandaId: string) => (await mockHandle.repo.listSlots()).filter((s) => s.tanda_id === tandaId).sort((a, b) => a.position - b.position);

test('first launch: onboarding, then the first tanda with its participants', async () => {
  await renderRouter(APP, { initialUrl: '/' });
  expect(await screen.findByText('Tu tanda, clara y al día')).toBeTruthy();
  expect(screen.getByTestId('country-code').props.value).toBe('52');
  await fireEvent.changeText(screen.getByTestId('organizer-name'), 'Rosa');
  await fireEvent.press(screen.getByTestId('start'));
  // new tanda form validates
  await fireEvent.press(await screen.findByTestId('create-tanda'));
  expect(await screen.findByText('Ponle un nombre, ej.: Tanda de la oficina')).toBeTruthy();
  expect(screen.getByText('Escribe cuánto aporta cada número')).toBeTruthy();
  expect(screen.getByText('Agrega al menos 2 participantes')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('tanda-name'), 'Tanda de la oficina');
  await fireEvent.changeText(screen.getByTestId('tanda-amount'), '500');
  await fireEvent.changeText(screen.getByTestId('row-name-0'), 'Ana');
  await fireEvent.changeText(screen.getByTestId('row-phone-0'), '55 1111 2222');
  await fireEvent.changeText(screen.getByTestId('row-name-1'), 'Beto');
  await fireEvent.changeText(screen.getByTestId('row-name-2'), 'Caro');
  expect(screen.getByTestId('tanda-preview')).toHaveTextContent(/Cada turno se entregan \$1,500\.00/);
  await fireEvent.press(screen.getByTestId('create-tanda'));
  expect(await screen.findByTestId('next-recipient')).toHaveTextContent('Cobra Ana');
  expect(await mockHandle.repo.getSettings()).toMatchObject({ organizerName: 'Rosa', currency: 'MXN', onboarded: true });
  const [t] = await mockHandle.repo.listTandas();
  expect(t).toMatchObject({ name: 'Tanda de la oficina', amount: 50000, frequency: 'weekly', start_date: TODAY, recipient_pays: 1 });
  expect((await mockHandle.repo.listPeople()).map((p) => [p.name, p.phone])).toEqual([
    ['Ana', '55 1111 2222'],
    ['Beto', null],
    ['Caro', null],
  ]);
});

test('commission bigger than the pot is refused in the form', async () => {
  await onboard();
  await renderRouter(APP, { initialUrl: '/tanda/new' });
  await fireEvent.changeText(await screen.findByTestId('tanda-name'), 'X');
  await fireEvent.changeText(screen.getByTestId('tanda-amount'), '100');
  await fireEvent.changeText(screen.getByTestId('tanda-commission'), '200');
  await fireEvent.changeText(screen.getByTestId('row-name-0'), 'Ana');
  await fireEvent.changeText(screen.getByTestId('row-name-1'), 'Beto');
  await fireEvent.press(screen.getByTestId('create-tanda'));
  expect(await screen.findByText('La comisión no puede ser igual o mayor que el pozo')).toBeTruthy();
  expect(await mockHandle.repo.listTandas()).toEqual([]);
});

test('collect a payment and send the receipt by WhatsApp', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -7) }), people('Ana', 'Beto', 'Caro'));
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  pressInAlerts('Enviar recibo');
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  // turn 1 was a week ago: everybody is late
  expect(await screen.findByTestId('late-total')).toHaveTextContent('$1,500.00');
  await fireEvent.press(screen.getByTestId('pay-Beto'));
  // turn 2 is today: what is owed today is both turns
  expect((await screen.findByTestId('amount')).props.value).toBe('1000');
  expect(screen.getByTestId('coverage')).toHaveTextContent('Completa el aporte de los turnos 1 y 2.');
  await fireEvent.changeText(screen.getByTestId('amount'), '700');
  expect(screen.getByTestId('coverage')).toHaveTextContent('Completa el aporte del turno 1. Pago parcial del turno 2.');
  await fireEvent.changeText(screen.getByTestId('amount'), '9999');
  await fireEvent.press(screen.getByTestId('save-payment'));
  expect(await screen.findByText(/el pago no puede ser mayor/)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('amount'), '1000');
  await fireEvent.press(screen.getByTestId('method-transfer'));
  await fireEvent.press(screen.getByTestId('save-payment'));
  await waitFor(() => expect(open).toHaveBeenCalled());
  const url = decodeURIComponent(open.mock.calls[0][0] as string);
  expect(url).toMatch(/^https:\/\/wa\.me\/525512340011\?text=/);
  expect(url).toContain('Recibo N.º 1 · Tanda «Oficina»');
  expect(url).toContain('Aporte de los turnos 1 y 2.');
  expect(url).toContain('Al día. ¡Gracias!');
  expect(await mockHandle.repo.listPayments()).toMatchObject([{ amount: 100000, method: 'transfer', receipt_no: 1 }]);
  await waitFor(() => expect(screen.getByTestId('late-total')).toHaveTextContent('$1,000.00'));
});

test('deliver the pot: warns when contributions are missing, then moves to the next turn', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto', 'Caro'));
  const [a, b] = await slots(t.id);
  await mockHandle.repo.addPayment({ slotId: a.id, amount: 50000, date: TODAY, method: 'cash' });
  await mockHandle.repo.addPayment({ slotId: b.id, amount: 50000, date: TODAY, method: 'cash' });
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  pressInAlerts('Avisar por WhatsApp');
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  expect(await screen.findByTestId('round-collected')).toHaveTextContent('Juntado $1,000.00 de $1,500.00');
  await fireEvent.press(screen.getByTestId('deliver'));
  expect(await screen.findByTestId('payout-short')).toHaveTextContent('Faltan $500.00 de aportes de este turno');
  expect(screen.getByText('Caro ($500.00)')).toBeTruthy();
  expect(screen.getByTestId('payout-amount').props.value).toBe('1500');
  await fireEvent.press(screen.getByTestId('save-payout'));
  await waitFor(() => expect(open).toHaveBeenCalled());
  expect(decodeURIComponent(open.mock.calls[0][0] as string)).toMatch(/se entregó el pozo del turno 1 a Ana \(\$1,500\.00\)\.\nPróximo turno: Beto/);
  expect(await screen.findByTestId('next-recipient')).toHaveTextContent('Cobra Beto');
  expect(screen.getByTestId('on-hand')).toHaveTextContent('-$500.00');
});

test('calendar: swap two turns', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto', 'Caro'));
  pressInAlerts('Cambiar');
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}?tab=calendar` });
  await fireEvent.press(await screen.findByTestId('round-1'));
  expect(screen.getByTestId('swap-hint')).toHaveTextContent('Ahora toca el turno con el que Ana quiere cambiar.');
  await fireEvent.press(screen.getByTestId('round-3'));
  const names = async () => {
    const ppl = await mockHandle.repo.listPeople();
    return (await slots(t.id)).map((s) => ppl.find((p) => p.id === s.person_id)?.name);
  };
  await eventually(async () => expect(await names()).toEqual(['Caro', 'Beto', 'Ana']));
  await fireEvent.press(screen.getByTestId('tab-turn'));
  expect(await screen.findByTestId('next-recipient')).toHaveTextContent('Cobra Caro');
});

test('reminder to a late person opens WhatsApp with the late template', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -14) }), people('Ana', 'Beto', 'Caro'));
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  await fireEvent.press(await screen.findByTestId('remind-Beto'));
  const text = await screen.findByTestId('reminder-text');
  expect(text.props.value).toContain('Hola Beto 👋, te escribe Rosa por la tanda «Oficina».');
  expect(text.props.value).toContain('de los turnos 1 y 2 por $1,000.00, con 14 días de atraso');
  await fireEvent.press(screen.getByTestId('tpl-upcoming'));
  expect(screen.getByTestId('reminder-text').props.value).toContain('Te recuerdo tu aporte del turno 3: $500.00, hoy (cobra Caro).');
  await fireEvent.press(screen.getByTestId('send-whatsapp'));
  expect(open.mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/525512340011\?text=Hola%20Beto/);
});

test('group message with the turn status', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  const [a] = await slots(t.id);
  await mockHandle.repo.addPayment({ slotId: a.id, amount: 50000, date: TODAY, method: 'cash' });
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  await fireEvent.press(await screen.findByTestId('share-status'));
  const text = (await screen.findByTestId('share-text')).props.value as string;
  expect(text).toContain('✅ Pagaron (1): Ana');
  expect(text).toContain('⏳ Faltan (1): Beto ($500.00)');
  await fireEvent.press(screen.getByTestId('share-whatsapp'));
  expect(open.mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/\?text=/);
});

test('free plan: one active tanda; Pro tools open the paywall', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -7) }), people('Ana', 'Beto'));
  await renderRouter(APP, { initialUrl: '/' });
  await fireEvent.press(await screen.findByTestId('new-tanda'));
  expect(await screen.findByText(/El plan gratis incluye 1 tanda activa/)).toBeTruthy();
  await renderRouter(APP, { initialUrl: '/tanda/new' });
  expect(await screen.findByText(/El plan gratis incluye 1 tanda activa/)).toBeTruthy();
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  await fireEvent.press(await screen.findByTestId('remind-all'));
  expect(await screen.findByText(/en serie es parte de Pro/)).toBeTruthy();
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  await fireEvent.press(await screen.findByTestId('report-pdf'));
  expect(await screen.findByText(/PDF y Excel es parte de Pro/)).toBeTruthy();
  expect(files.sharePdf).not.toHaveBeenCalled();
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}/remind-all` });
  expect(await screen.findByText(/en serie es parte de Pro/)).toBeTruthy();
  // closing the tanda frees the slot
  await act(async () => {
    await mockHandle.repo.closeTanda(t.id);
  });
  await renderRouter(APP, { initialUrl: '/tanda/new' });
  expect(await screen.findByTestId('tanda-name')).toBeTruthy();
});

test('Pro: second tanda, bulk reminders, PDF and CSV', async () => {
  mockPro = true;
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -7) }), people('Ana', 'Beto'));
  await mockHandle.repo.createTanda(tandaInput({ name: 'Familia' }), people('Caro', 'Dani'));
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await renderRouter(APP, { initialUrl: '/' });
  await fireEvent.press(await screen.findByTestId('new-tanda'));
  expect(await screen.findByTestId('tanda-name')).toBeTruthy();
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}/remind-all` });
  await fireEvent.press(await screen.findByTestId('send-next'));
  await fireEvent.press(await screen.findByTestId('send-next'));
  expect(await screen.findByText('¡Listo! Les escribiste a todos.')).toBeTruthy();
  expect(open).toHaveBeenCalledTimes(2);
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  await fireEvent.press(await screen.findByTestId('report-pdf'));
  await waitFor(() => expect(files.sharePdf).toHaveBeenCalledWith(expect.stringContaining('Tanda «Oficina»'), 'Tanda Oficina'));
  await fireEvent.press(screen.getByTestId('report-csv'));
  await waitFor(() => expect(files.shareText).toHaveBeenCalledWith(`tanda-oficina-${TODAY}.csv`, expect.stringContaining('Turno,Fecha'), 'text/csv'));
});

test('editing: rules lock once it starts; close and reopen', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}/edit` });
  await fireEvent.changeText(await screen.findByTestId('tanda-amount'), '600');
  await fireEvent.press(screen.getByTestId('save-tanda'));
  await eventually(async () => expect((await mockHandle.repo.listTandas())[0].amount).toBe(60000));
  const [a] = await slots(t.id);
  await act(async () => {
    await mockHandle.repo.addPayment({ slotId: a.id, amount: 100, date: TODAY, method: 'cash' });
  });
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}/edit` });
  expect(await screen.findByText(/La tanda ya empezó/)).toBeTruthy();
  expect(screen.getByTestId('tanda-amount').props.editable).toBe(false);
  pressInAlerts('Cerrar');
  await fireEvent.press(screen.getByTestId('close-tanda'));
  await eventually(async () => expect((await mockHandle.repo.listTandas())[0].closed_at).not.toBeNull());
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  expect(await screen.findByText('Tanda cerrada', {}, { timeout: 4000 })).toBeTruthy();
  expect(screen.queryByTestId('deliver')).toBeNull();
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}/edit` });
  await fireEvent.press(await screen.findByTestId('reopen'));
  await eventually(async () => expect((await mockHandle.repo.listTandas())[0].closed_at).toBeNull());
});

test('delete a tanda from its settings', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  pressInAlerts('Eliminar');
  await renderRouter(APP, { initialUrl: '/' });
  await fireEvent.press(await screen.findByTestId('tanda-Oficina'));
  await fireEvent.press(await screen.findByTestId('edit-tanda'));
  await fireEvent.press(await screen.findByTestId('delete-tanda'));
  await eventually(async () => expect(await mockHandle.repo.listTandas()).toEqual([]));
  expect(await screen.findByText('Todavía no tienes tandas')).toBeTruthy();
  void t;
});

test('number screen: delete a payment, hand the number to someone else', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  const [a] = await slots(t.id);
  await mockHandle.repo.addPayment({ slotId: a.id, amount: 50000, date: TODAY, method: 'cash' });
  pressInAlerts('Borrar');
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}/slot?slot=${a.id}` });
  expect(await screen.findByTestId('slot-totals')).toHaveTextContent('Aportó $500.00 de $1,000.00');
  await fireEvent.press(screen.getByTestId('delete-payment-1'));
  await waitFor(() => expect(screen.getByTestId('slot-totals')).toHaveTextContent('Aportó $0.00 de $1,000.00'));
  await fireEvent.press(screen.getByTestId('change-holder'));
  await fireEvent.changeText(screen.getByTestId('new-person-name'), 'Eli');
  await fireEvent.press(screen.getByTestId('pick-new'));
  await eventually(async () => expect((await mockHandle.repo.listPeople()).map((p) => p.name)).toContain('Eli'));
  expect((await slots(t.id))[0].person_id).toBe((await mockHandle.repo.listPeople()).find((p) => p.name === 'Eli')!.id);
});

test('before it starts: add and remove numbers', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}?tab=people` });
  await fireEvent.press(await screen.findByTestId('add-slot'));
  await fireEvent.press(await screen.findByTestId('pick-Ana'));
  expect(await screen.findByTestId('slot-3')).toBeTruthy();
  pressInAlerts('Quitar');
  await fireEvent.press(screen.getByTestId('slot-1'));
  await fireEvent.press(await screen.findByTestId('remove-slot'));
  await eventually(async () => expect((await slots(t.id)).length).toBe(2));
});

test('person screen: history is Pro; editing the contact', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -7) }), people('Ana', 'Beto'));
  const [a] = await slots(t.id);
  await mockHandle.repo.addPayment({ slotId: a.id, amount: 50000, date: TODAY, method: 'cash' });
  await renderRouter(APP, { initialUrl: `/person/${a.person_id}` });
  expect(await screen.findByTestId('unlock-history')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('person-name'), 'Ana María');
  await fireEvent.press(screen.getByTestId('save-person'));
  await eventually(async () => expect((await mockHandle.repo.listPeople())[0].name).toBe('Ana María'));
  mockPro = true;
  await renderRouter(APP, { initialUrl: `/person/${a.person_id}` });
  expect(await screen.findByTestId('reliability')).toHaveTextContent('50%0 a tiempo · 1 tarde (7 días en promedio) · 0 sin pagar');
});

test('people list searches contacts', async () => {
  await onboard();
  await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  await renderRouter(APP, { initialUrl: '/people' });
  expect(await screen.findByTestId('person-Ana')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('people-search'), 'bet');
  expect(screen.queryByTestId('person-Ana')).toBeNull();
  expect(screen.getByTestId('person-Beto')).toBeTruthy();
});

test('settings: save, backup and restore', async () => {
  await onboard();
  await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  await renderRouter(APP, { initialUrl: '/settings' });
  await fireEvent.changeText(await screen.findByTestId('settings-name'), 'Rosa Pérez');
  await fireEvent.press(screen.getByTestId('save-settings'));
  await eventually(async () => expect((await mockHandle.repo.getSettings()).organizerName).toBe('Rosa Pérez'));
  await fireEvent.press(screen.getByTestId('set-cur-COP'));
  await fireEvent.press(screen.getByTestId('save-settings'));
  expect(await screen.findByText('No puedes cambiar a una moneda con distintos decimales cuando ya tienes tandas.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('backup-export'));
  await waitFor(() => expect(files.shareText).toHaveBeenCalled());
  const json = files.shareText.mock.calls[0][1] as string;
  expect(JSON.parse(json)).toMatchObject({ app: 'tanda-al-dia', tandas: [{ name: 'Oficina' }] });
  await eventually(async () => expect((await mockHandle.repo.getSettings()).lastBackupAt).not.toBe(''));
  // wipe and restore
  await act(async () => {
    for (const x of await mockHandle.repo.listTandas()) await mockHandle.repo.deleteTanda(x.id);
  });
  files.pickTextFile.mockResolvedValueOnce(json);
  pressInAlerts('Reemplazar');
  await fireEvent.press(screen.getByTestId('backup-import'));
  await eventually(async () => expect((await mockHandle.repo.listTandas()).map((x) => x.name)).toEqual(['Oficina']));
  files.pickTextFile.mockResolvedValueOnce('{"app":"otra"}');
  const alert = pressInAlerts();
  await fireEvent.press(screen.getByTestId('backup-import'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Archivo no válido', expect.stringContaining('no es de Tanda al Día')));
});

test('a finished tanda still collects late debts', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -14) }), people('Ana', 'Beto'));
  const [a] = await slots(t.id);
  await mockHandle.repo.addPayment({ slotId: a.id, amount: 100000, date: TODAY, method: 'cash' });
  await mockHandle.repo.addPayout({ tandaId: t.id, round: 1, amount: 100000, date: addDays(TODAY, -14) });
  await mockHandle.repo.addPayout({ tandaId: t.id, round: 2, amount: 0, date: addDays(TODAY, -7) });
  await renderRouter(APP, { initialUrl: '/' });
  expect(await screen.findByText('Terminada 🎉')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('tanda-Oficina'));
  expect(await screen.findByText('🎉 Tanda terminada')).toBeTruthy();
  expect(screen.getByText('Deudas pendientes')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('pay-Beto'));
  expect((await screen.findByTestId('amount')).props.value).toBe('1000');
  // finished tandas do not use the free slot
  await renderRouter(APP, { initialUrl: '/tanda/new' });
  expect(await screen.findByTestId('tanda-name')).toBeTruthy();
});

test('undo the last delivery', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  await mockHandle.repo.addPayout({ tandaId: t.id, round: 1, amount: 100000, date: TODAY });
  pressInAlerts('Deshacer');
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}/edit` });
  await fireEvent.press(await screen.findByTestId('undo-payout'));
  await eventually(async () => expect(await mockHandle.repo.listPayouts()).toEqual([]));
});

test('someone with two numbers chooses which one the payment goes to', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -7) }), people('Ana', 'Beto'));
  const ana = (await mockHandle.repo.listPeople()).find((p) => p.name === 'Ana')!;
  await mockHandle.repo.addSlot(t.id, { personId: ana.id });
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}` });
  await fireEvent.press(await screen.findByTestId('pay-Ana'));
  expect(await screen.findByTestId('pick-number')).toHaveTextContent(/Tiene 2 números/);
  expect(screen.getByTestId('amount').props.value).toBe('1000');
  await fireEvent.press(screen.getByTestId('number-3'));
  await fireEvent.changeText(screen.getByTestId('amount'), '500');
  await fireEvent.press(screen.getByTestId('save-payment'));
  const third = (await slots(t.id))[2];
  await eventually(async () => expect((await mockHandle.repo.listPayments()).map((p) => [p.slot_id, p.amount])).toEqual([[third.id, 50000]]));
});

test('free plan: undoing the last pot of a finished tanda needs room for an active one', async () => {
  await onboard();
  const done = await mockHandle.repo.createTanda(tandaInput({ startDate: addDays(TODAY, -7) }), people('Ana', 'Beto'));
  await mockHandle.repo.addPayout({ tandaId: done.id, round: 1, amount: 0, date: addDays(TODAY, -7) });
  await mockHandle.repo.addPayout({ tandaId: done.id, round: 2, amount: 0, date: TODAY });
  await mockHandle.repo.createTanda(tandaInput({ name: 'Nueva' }), people('Caro', 'Dani'));
  await renderRouter(APP, { initialUrl: `/tanda/${done.id}/edit` });
  await fireEvent.press(await screen.findByTestId('undo-payout'));
  expect(await screen.findByText(/El plan gratis incluye 1 tanda activa/)).toBeTruthy();
  expect(await mockHandle.repo.listPayouts()).toHaveLength(2);
});

test('the draw is only offered before the first payment', async () => {
  await onboard();
  const t = await mockHandle.repo.createTanda(tandaInput(), people('Ana', 'Beto'));
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}?tab=calendar` });
  expect(await screen.findByTestId('redraw')).toBeTruthy();
  await act(async () => {
    await mockHandle.repo.addPayment({ slotId: (await slots(t.id))[0].id, amount: 100, date: TODAY, method: 'cash' });
  });
  await renderRouter(APP, { initialUrl: `/tanda/${t.id}?tab=calendar` });
  expect(await screen.findByTestId('share-calendar')).toBeTruthy();
  expect(screen.queryByTestId('redraw')).toBeNull();
});
