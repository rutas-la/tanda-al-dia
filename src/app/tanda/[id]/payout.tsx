import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { DateField } from '../../../components/DateField';
import { Button, Card, colors, Empty, Field, s } from '../../../components/ui';
import { ValidationError } from '../../../data/repo';
import { formatDateHuman, isValidISODate } from '../../../domain/dates';
import { centsToInput, formatMoney, parseAmount } from '../../../domain/money';
import { payoutText } from '../../../domain/reminders';
import { openWhatsApp } from '../../../services/messaging';
import { useApp } from '../../../state/AppContext';
import { goBack } from '../../../services/nav';

export default function PayoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { summaryById, settings, repo, reload, today } = useApp();
  const x = summaryById.get(id);
  const r = x?.nextRound;
  const [amount, setAmount] = useState(r ? centsToInput(r.pot, settings.currency) : '');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const money = (c: number) => formatMoney(c, settings.currency);

  if (!x) return <Empty title="Tanda no encontrada" text="Puede que se haya eliminado." />;
  if (x.closed) return <Empty title="Tanda cerrada" text="Vuelve a abrirla en los ajustes de la tanda para entregar pozos." icon="🔒" />;
  if (!r) return <Empty title="No hay pozo por entregar" text="Todos los pozos de esta tanda ya se entregaron." icon="🎉" />;
  const short = r.expected - r.collected;

  const save = async () => {
    const zero = /^0+([.,]0+)?$/.test(amount.trim());
    const cents = zero ? 0 : parseAmount(amount, settings.currency);
    if (cents === null) return setError('Escribe el monto entregado');
    if (!isValidISODate(date) || date > today) return setError('Elige una fecha válida (no futura)');
    setBusy(true);
    try {
      await repo.addPayout({ tandaId: x.tanda.id, round: r.round, amount: cents, date, note });
      await reload();
      const next = x.rounds[r.round];
      const text = payoutText({
        tandaName: x.tanda.name,
        round: r.round,
        personName: r.person?.name ?? '—',
        amount: cents,
        date,
        currency: settings.currency,
        next: next?.person ? { personName: next.person.name, date: next.date } : null,
      });
      goBack(`/tanda/${x.tanda.id}`);
      Alert.alert('Pozo entregado ✓', next ? `Sigue el turno ${next.round}: ${next.person?.name ?? '—'}.` : '¡Era el último turno! La tanda terminó. 🎉', [
        { text: 'Listo', style: 'cancel' },
        { text: 'Avisar por WhatsApp', onPress: () => void openWhatsApp(null, settings.countryCode, text) },
      ]);
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : 'No se pudo guardar. Inténtalo de nuevo.');
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={s.muted}>
          Turno {r.round} de {x.size} · {formatDateHuman(r.date)}
        </Text>
        <Text style={[s.h1, { marginTop: 4, marginBottom: 12 }]}>Para {r.person?.name ?? '—'}</Text>
        {short > 0 ? (
          <Card style={{ backgroundColor: colors.warnBg, borderColor: colors.warnBg, marginBottom: 14 }}>
            <Text testID="payout-short" style={{ color: colors.warn, fontWeight: '700' }}>
              Faltan {money(short)} de aportes de este turno
            </Text>
            <Text style={{ color: colors.ink, marginTop: 4 }}>
              {r.missing.map((m) => `${m.person?.name ?? '—'} (${money(m.remaining)})`).join(', ')}
            </Text>
            <Text style={[s.muted, { marginTop: 6, fontSize: 13 }]}>
              Puedes entregar igual (por ejemplo si pones la diferencia tú): la deuda sigue anotada a nombre de quien no pagó.
            </Text>
          </Card>
        ) : (
          <Card style={{ backgroundColor: colors.okBg, borderColor: colors.okBg, marginBottom: 14 }}>
            <Text style={{ color: colors.ok, fontWeight: '700' }}>Están todos los aportes de este turno ✓</Text>
          </Card>
        )}
        <Field
          testID="payout-amount"
          label="Monto entregado"
          value={amount}
          onChangeText={(v) => (setAmount(v), setError(null))}
          keyboardType="decimal-pad"
          error={error}
          hint={`Pozo completo: ${money(r.pot)}${x.tanda.commission ? ` (ya descontada tu comisión de ${money(x.tanda.commission)})` : ''}`}
        />
        <DateField label="Fecha de entrega" value={date} onChange={setDate} base={today} quick={[0, -1]} />
        <Field label="Nota (opcional)" value={note} onChangeText={setNote} maxLength={80} placeholder="Ej.: transferencia a su cuenta" />
        <Button testID="save-payout" title="Marcar pozo entregado" onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
