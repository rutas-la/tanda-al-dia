import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { TandaInput } from '../data/repo';
import { formatDateHuman, isValidISODate } from '../domain/dates';
import { centsToInput, formatMoney, parseAmount } from '../domain/money';
import { FREQUENCIES, turnDates } from '../domain/schedule';
import { expectedPerRound } from '../domain/tanda';
import { Frequency, Tanda } from '../domain/types';
import { DateField } from './DateField';
import { Chip, colors, Field, s } from './ui';

export interface TandaFormState {
  name: string;
  amount: string;
  frequency: Frequency;
  startDate: string;
  recipientPays: boolean;
  commission: string;
  note: string;
}

export function initialForm(today: string, t?: Tanda, currency = 'USD'): TandaFormState {
  return t
    ? {
        name: t.name,
        amount: centsToInput(t.amount, currency),
        frequency: t.frequency,
        startDate: t.start_date,
        recipientPays: !!t.recipient_pays,
        commission: t.commission ? centsToInput(t.commission, currency) : '',
        note: t.note ?? '',
      }
    : { name: '', amount: '', frequency: 'weekly', startDate: today, recipientPays: true, commission: '', note: '' };
}

export type FormErrors = Partial<Record<keyof TandaFormState, string>>;

/** Parses the form; returns the input or field errors. */
export function readForm(f: TandaFormState, currency: string, size: number): { input: TandaInput | null; errors: FormErrors } {
  const errors: FormErrors = {};
  if (!f.name.trim()) errors.name = 'Ponle un nombre, ej.: Tanda de la oficina';
  const amount = parseAmount(f.amount, currency);
  if (!amount) errors.amount = 'Escribe cuánto aporta cada número';
  if (!isValidISODate(f.startDate)) errors.startDate = 'Elige la fecha del primer turno';
  const commission = f.commission.trim() === '' || /^0+([.,]0+)?$/.test(f.commission.trim()) ? 0 : parseAmount(f.commission, currency);
  if (commission === null) errors.commission = 'Escribe un monto válido o déjalo vacío';
  else if (amount && size >= 2 && commission >= expectedPerRound({ amount, recipient_pays: f.recipientPays ? 1 : 0 }, size))
    errors.commission = 'La comisión no puede ser igual o mayor que el pozo';
  if (Object.keys(errors).length) return { input: null, errors };
  return {
    input: { name: f.name, amount: amount!, frequency: f.frequency, startDate: f.startDate, recipientPays: f.recipientPays, commission: commission!, note: f.note },
    errors,
  };
}

function Toggle({ value, onChange, label, hint, testID, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; hint: string; testID?: string; disabled?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[s.row, { marginBottom: 14, opacity: disabled ? 0.5 : 1 }]}
    >
      <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: value ? colors.primary : colors.line, padding: 3, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ fontWeight: '600', color: colors.ink }}>{label}</Text>
        <Text style={[s.muted, { fontSize: 13 }]}>{hint}</Text>
      </View>
    </Pressable>
  );
}

export function TandaForm({
  form,
  set,
  errors,
  currency,
  today,
  size,
  locked,
}: {
  form: TandaFormState;
  set: (p: Partial<TandaFormState>) => void;
  errors: FormErrors;
  currency: string;
  today: string;
  size: number;
  /** The tanda already started: rules cannot change. */
  locked?: boolean;
}) {
  const amount = parseAmount(form.amount, currency);
  const commission = parseAmount(form.commission, currency) ?? 0;
  const pot = amount && size >= 2 ? expectedPerRound({ amount, recipient_pays: form.recipientPays ? 1 : 0 }, size) - commission : null;
  const end = size >= 2 && isValidISODate(form.startDate) ? turnDates(form.startDate, form.frequency, size)[size - 1] : null;
  return (
    <View>
      <Field testID="tanda-name" label="Nombre de la tanda" value={form.name} onChangeText={(v) => set({ name: v })} maxLength={60} placeholder="Ej.: Tanda de la oficina" error={errors.name} />
      {locked ? (
        <Text style={[s.hint, { marginTop: -4, marginBottom: 12 }]}>La tanda ya empezó: el aporte, la frecuencia, la fecha de inicio y quién aporta quedan fijos.</Text>
      ) : null}
      <Field
        testID="tanda-amount"
        label="Aporte de cada número por turno"
        value={form.amount}
        onChangeText={(v) => set({ amount: v })}
        keyboardType="decimal-pad"
        placeholder="Ej.: 500"
        editable={!locked}
        error={errors.amount}
      />
      <Text style={s.label}>Cada cuánto se paga</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8, opacity: locked ? 0.5 : 1 }}>
        {FREQUENCIES.map((f) => (
          <Chip key={f.key} testID={`freq-${f.key}`} label={f.label} active={form.frequency === f.key} onPress={() => !locked && set({ frequency: f.key })} />
        ))}
      </View>
      {form.frequency === 'semimonthly' ? (
        <Text style={[s.hint, { marginTop: -4, marginBottom: 10 }]}>Si empieza un 15 o fin de mes, sigue la quincena (15 y último día). Si no, el mismo día y 15 días después.</Text>
      ) : null}
      <View pointerEvents={locked ? 'none' : 'auto'} style={{ opacity: locked ? 0.5 : 1 }}>
        <DateField testID="tanda-start" label="Fecha del primer turno" value={form.startDate} onChange={(v) => set({ startDate: v })} base={today} quick={[0, 1, 7]} error={errors.startDate} />
      </View>
      <Toggle
        testID="recipient-pays"
        value={form.recipientPays}
        onChange={(v) => set({ recipientPays: v })}
        disabled={locked}
        label="Quien cobra también aporta ese turno"
        hint={form.recipientPays ? 'Lo más común: todos ponen su parte todos los turnos.' : 'Quien cobra no pone su parte en su propio turno.'}
      />
      <Field
        testID="tanda-commission"
        label="Comisión de quien organiza, por turno (opcional)"
        value={form.commission}
        onChangeText={(v) => set({ commission: v })}
        keyboardType="decimal-pad"
        placeholder="0"
        error={errors.commission}
        hint="Se descuenta del pozo de cada turno. Déjalo vacío si no cobras comisión."
      />
      <Field testID="tanda-note" label="Nota (opcional)" value={form.note} onChangeText={(v) => set({ note: v })} maxLength={300} multiline placeholder="Ej.: se paga los viernes en la oficina" />
      {pot !== null && pot > 0 ? (
        <View testID="tanda-preview" style={[s.card, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, marginBottom: 14 }]}>
          <Text style={{ color: colors.ink, fontWeight: '700' }}>Cada turno se entregan {formatMoney(pot, currency)}</Text>
          <Text style={[s.muted, { marginTop: 2 }]}>
            {size} números{end ? ` · último turno el ${formatDateHuman(end)}` : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
