import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { DueBadge } from '../../../components/badges';
import { PersonPicker } from '../../../components/PersonPicker';
import { Button, Card, colors, Empty, s } from '../../../components/ui';
import { MemberRef, ValidationError } from '../../../data/repo';
import { formatDateHuman, formatDateShort } from '../../../domain/dates';
import { formatMoney } from '../../../domain/money';
import { methodLabel, receiptText } from '../../../domain/reminders';
import { Payment } from '../../../domain/types';
import { openWhatsApp } from '../../../services/messaging';
import { useApp } from '../../../state/AppContext';
import { goBack } from '../../../services/nav';

export default function SlotScreen() {
  const { id, slot: slotId } = useLocalSearchParams<{ id: string; slot: string }>();
  const { summaryById, settings, repo, reload, payments, people } = useApp();
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const x = summaryById.get(id);
  const sl = x?.slots.find((s) => s.slot.id === slotId);
  if (!x || !sl) return <Empty title="No encontrado" text="Este número ya no existe." />;
  const money = (c: number) => formatMoney(c, settings.currency);
  const name = sl.person?.name ?? '—';
  const mine = payments.filter((p) => p.slot_id === sl.slot.id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.created_at < b.created_at ? 1 : -1));

  const fail = (title: string) => (e: unknown) => Alert.alert(title, e instanceof ValidationError ? e.message : 'Inténtalo de nuevo.');

  const removePayment = (p: Payment) =>
    Alert.alert('Borrar aporte', `¿Borrar el aporte de ${money(p.amount)} del ${formatDateHuman(p.date)}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Borrar', style: 'destructive', onPress: () => repo.deletePayment(p.id).then(reload).catch(fail('No se pudo borrar')) },
    ]);

  const resend = (p: Payment) =>
    openWhatsApp(
      sl.person?.phone,
      settings.countryCode,
      receiptText({
        tandaName: x.tanda.name,
        personName: name,
        amount: p.amount,
        date: p.date,
        method: p.method,
        rounds: [],
        dueAfter: null,
        currency: settings.currency,
        receiptNo: p.receipt_no ? String(p.receipt_no) : undefined,
        organizer: settings.organizerName,
      }),
    );

  const changeHolder = async (ref: MemberRef) => {
    setBusy(true);
    try {
      await repo.changeHolder(sl.slot.id, ref);
      await reload();
      setChanging(false);
    } catch (e) {
      fail('No se pudo cambiar')(e);
    } finally {
      setBusy(false);
    }
  };

  const removeSlot = () =>
    Alert.alert('Quitar número', `¿Quitar el número ${sl.slot.position} (${name}) de la tanda? Los turnos siguientes se corren uno.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: async () => {
          try {
            await repo.removeSlot(sl.slot.id);
            await reload();
            goBack(`/tanda/${x.tanda.id}?tab=people`);
          } catch (e) {
            fail('No se pudo quitar')(e);
          }
        },
      },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: `Número ${sl.slot.position}` }} />
      <Card style={{ marginBottom: 14 }}>
        <Text style={s.h1}>{name}</Text>
        <Text style={[s.muted, { marginTop: 2 }]}>
          Cobra en el turno {sl.slot.position} · {formatDateHuman(sl.collectDate)}
          {sl.person?.phone ? ` · ${sl.person.phone}` : ''}
        </Text>
        <Text testID="slot-totals" style={{ marginTop: 10, color: colors.ink }}>
          Aportó {money(sl.paid)} de {money(sl.totalDue)}
          {sl.late > 0 ? <Text style={{ color: colors.danger, fontWeight: '700' }}> · debe {money(sl.late)}</Text> : null}
        </Text>
        {!x.closed ? (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            {sl.remaining > 0 ? (
              <Button testID="slot-pay" title="Cobrar" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/tanda/[id]/pay', params: { id: x.tanda.id, slot: sl.slot.id } })} />
            ) : null}
            <Button
              testID="slot-message"
              title="Mensaje"
              kind="whatsapp"
              style={{ flex: 1 }}
              onPress={() => router.push({ pathname: '/tanda/[id]/remind', params: { id: x.tanda.id, person: sl.slot.person_id } })}
            />
          </View>
        ) : null}
      </Card>

      <Text style={[s.h2, { marginBottom: 8 }]}>Turnos</Text>
      {sl.rounds.map((r) => (
        <View key={r.round} style={[s.row, { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line }]}>
          <Text style={{ width: 30, fontWeight: '800', color: colors.primary }}>{r.round}</Text>
          <Text style={{ flex: 1, color: colors.ink }}>
            {formatDateShort(r.date)}
            {r.status === 'paid' && r.daysLate ? <Text style={s.muted}> · pagó {r.daysLate} d tarde</Text> : null}
            {r.status === 'late' && r.paid > 0 ? <Text style={s.muted}> · faltan {money(r.remaining)}</Text> : null}
          </Text>
          <DueBadge status={r.status} date={r.date} />
        </View>
      ))}

      <Text style={[s.h2, { marginTop: 20, marginBottom: 8 }]}>Aportes</Text>
      {mine.length === 0 ? <Text style={s.muted}>Todavía no hay aportes.</Text> : null}
      {mine.map((p) => (
        <View key={p.id} style={[s.card, s.row, { padding: 12, marginBottom: 8 }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.ink }}>{money(p.amount)}</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>
              {formatDateHuman(p.date)} · {methodLabel(p.method)}
              {p.receipt_no ? ` · recibo ${p.receipt_no}` : ''}
              {p.note ? ` · ${p.note}` : ''}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Reenviar recibo" onPress={() => resend(p)} style={{ padding: 8 }}>
            <Text style={{ fontSize: 18 }}>🧾</Text>
          </Pressable>
          {!x.closed ? (
            <Pressable testID={`delete-payment-${p.receipt_no}`} accessibilityRole="button" accessibilityLabel="Borrar aporte" onPress={() => removePayment(p)} style={{ padding: 8 }}>
              <Text style={{ fontSize: 18, color: colors.danger }}>✕</Text>
            </Pressable>
          ) : null}
        </View>
      ))}

      {!x.closed ? (
        <>
          <Text style={[s.h2, { marginTop: 20, marginBottom: 8 }]}>Opciones</Text>
          {changing ? (
            <Card>
              <Text style={[s.muted, { marginBottom: 10 }]}>
                Si {name} deja la tanda y otra persona toma su número, los aportes ya hechos quedan con el número (arreglen entre ellos lo que corresponda).
              </Text>
              <PersonPicker people={people} exclude={[sl.slot.person_id]} onPick={changeHolder} cta="Cambiar titular" busy={busy} />
              <Button title="Cancelar" kind="ghost" onPress={() => setChanging(false)} />
            </Card>
          ) : (
            <Button testID="change-holder" title="Otra persona toma este número" kind="secondary" onPress={() => setChanging(true)} />
          )}
          <Button title={`Ver o editar a ${name}`} kind="ghost" style={{ marginTop: 6 }} onPress={() => router.push(`/person/${sl.slot.person_id}`)} />
          {!x.started ? <Button testID="remove-slot" title="Quitar este número" kind="dangerGhost" onPress={removeSlot} /> : null}
        </>
      ) : null}
    </ScrollView>
  );
}
