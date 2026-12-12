import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { DateField } from '../../../components/DateField';
import { Button, Chip, Empty, Field, s } from '../../../components/ui';
import { ValidationError } from '../../../data/repo';
import { isValidISODate } from '../../../domain/dates';
import { centsToInput, formatMoney, parseAmount } from '../../../domain/money';
import { receiptText, turnsLabel } from '../../../domain/reminders';
import { turnDates } from '../../../domain/schedule';
import { allocate } from '../../../domain/tanda';
import { PayMethod, Payment } from '../../../domain/types';
import { openWhatsApp } from '../../../services/messaging';
import { useApp } from '../../../state/AppContext';
import { goBack } from '../../../services/nav';

export default function Pay() {
  const { id, slot: initialSlot } = useLocalSearchParams<{ id: string; slot: string }>();
  const { summaryById, settings, repo, reload, today, payments } = useApp();
  const x = summaryById.get(id);
  const [slotId, setSlotId] = useState(initialSlot);
  const sl = x?.slots.find((s) => s.slot.id === slotId);
  // someone with several numbers pays each one separately (every number has its own turns)
  const siblings = x && sl ? x.slots.filter((s) => s.slot.person_id === sl.slot.person_id) : [];
  const suggested = (s: NonNullable<typeof sl>) => {
    const next = s.rounds.find((r) => r.remaining > 0)?.remaining ?? 0;
    return centsToInput(s.dueNow > 0 ? s.dueNow : next, settings.currency);
  };
  const nextShare = sl?.rounds.find((r) => r.remaining > 0)?.remaining ?? 0;
  const [amount, setAmount] = useState(sl ? suggested(sl) : '');
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const money = (c: number) => formatMoney(c, settings.currency);
  const cents = parseAmount(amount, settings.currency);

  // which turns this payment settles (same oldest-first rule the app uses)
  const covers = useMemo(() => {
    if (!x || !sl || !cents) return null;
    const dates = turnDates(x.tanda.start_date, x.tanda.frequency, x.size);
    const fake: Payment = { id: '~new', slot_id: sl.slot.id, amount: cents, date: isValidISODate(date) ? date : today, method, note: null, receipt_no: null, created_at: '~', updated_at: '~', deleted_at: null };
    const before = sl.rounds;
    const after = allocate(x.tanda, sl.slot, dates, [...payments, fake], today).rounds;
    const full = after.filter((r, i) => r.remaining === 0 && r.due > 0 && before[i].remaining > 0).map((r) => r.round);
    const partial = after.filter((r, i) => r.remaining > 0 && r.paid > before[i].paid).map((r) => r.round);
    return { full, partial };
  }, [x, sl, cents, date, method, payments, today]);

  if (!x || !sl) return <Empty title="No encontrado" text="Este número ya no existe." />;
  const name = sl.person?.name ?? '—';

  const quick: { label: string; value: number }[] = [];
  if (sl.late > 0) quick.push({ label: `Lo atrasado ${money(sl.late)}`, value: sl.late });
  if (sl.dueNow > 0 && sl.dueNow !== sl.late) quick.push({ label: `Hasta hoy ${money(sl.dueNow)}`, value: sl.dueNow });
  if (nextShare > 0 && !quick.some((q) => q.value === nextShare)) quick.push({ label: `1 turno ${money(nextShare)}`, value: nextShare });
  if (sl.remaining > 0 && !quick.some((q) => q.value === sl.remaining)) quick.push({ label: `Todo ${money(sl.remaining)}`, value: sl.remaining });

  const save = async () => {
    if (!cents) return setError('Escribe un monto válido');
    if (cents > sl.remaining) return setError(`Le falta aportar ${money(sl.remaining)} en toda la tanda; el pago no puede ser mayor.`);
    if (!isValidISODate(date) || date > today) return setError('Elige una fecha válida (no futura)');
    setBusy(true);
    try {
      const p = await repo.addPayment({ slotId: sl.slot.id, amount: cents, date, method, note });
      await reload();
      const dueAfter = Math.max(0, sl.dueNow - cents);
      const text = receiptText({
        tandaName: x.tanda.name,
        personName: name,
        amount: cents,
        date,
        method,
        rounds: covers ? [...covers.full, ...covers.partial] : [],
        dueAfter,
        currency: settings.currency,
        receiptNo: p.receipt_no ? String(p.receipt_no) : undefined,
        organizer: settings.organizerName,
      });
      goBack(`/tanda/${x.tanda.id}`);
      Alert.alert('Aporte registrado ✓', dueAfter > 0 ? `Todavía debe ${money(dueAfter)} a hoy.` : 'Quedó al día.', [
        { text: 'Listo', style: 'cancel' },
        { text: 'Enviar recibo', onPress: () => void openWhatsApp(sl.person?.phone, settings.countryCode, text) },
      ]);
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : 'No se pudo guardar. Inténtalo de nuevo.');
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h2}>{name}</Text>
        <Text style={[s.muted, { marginBottom: 14 }]}>
          Número {sl.slot.position} · le falta aportar {money(sl.remaining)} en total
        </Text>
        {siblings.length > 1 ? (
          <View testID="pick-number" style={{ marginBottom: 10 }}>
            <Text style={s.label}>Tiene {siblings.length} números: ¿a cuál va este aporte?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {siblings.map((o) => (
                <Chip
                  key={o.slot.id}
                  testID={`number-${o.slot.position}`}
                  label={`N.º ${o.slot.position}${o.dueNow > 0 ? ` · debe ${money(o.dueNow)}` : o.remaining === 0 ? ' · completo' : ''}`}
                  active={o.slot.id === sl.slot.id}
                  onPress={() => {
                    setSlotId(o.slot.id);
                    setAmount(suggested(o));
                    setError(null);
                  }}
                />
              ))}
            </View>
            <Text style={s.hint}>Si paga por todos, registra un aporte para cada número.</Text>
          </View>
        ) : null}
        {sl.remaining === 0 ? (
          <Text style={[s.muted, { marginBottom: 12 }]}>Este número ya completó todos sus aportes. 🎉</Text>
        ) : (
          <>
            <Field testID="amount" label="Monto" value={amount} onChangeText={(v) => (setAmount(v), setError(null))} keyboardType="decimal-pad" error={error} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -6, marginBottom: 6 }}>
              {quick.map((q) => (
                <Chip key={q.label} label={q.label} active={cents === q.value} onPress={() => (setAmount(centsToInput(q.value, settings.currency)), setError(null))} />
              ))}
            </View>
            {covers ? (
              <Text testID="coverage" style={[s.hint, { marginBottom: 12 }]}>
                {covers.full.length ? `Completa el aporte ${turnsLabel(covers.full)}.` : ''}
                {covers.partial.length ? ` Pago parcial ${turnsLabel(covers.partial)}.` : ''}
              </Text>
            ) : null}
            <DateField label="Fecha" value={date} onChange={setDate} base={today} quick={[0, -1, -2]} />
            <Text style={s.label}>Medio</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              <Chip testID="method-cash" label="Efectivo" active={method === 'cash'} onPress={() => setMethod('cash')} />
              <Chip testID="method-transfer" label="Transferencia" active={method === 'transfer'} onPress={() => setMethod('transfer')} />
              <Chip testID="method-other" label="Otro" active={method === 'other'} onPress={() => setMethod('other')} />
            </View>
            <Field label="Nota (opcional)" value={note} onChangeText={setNote} maxLength={80} placeholder="Ej.: lo trajo su hermana" />
            <Button testID="save-payment" title="Guardar aporte" onPress={save} loading={busy} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
