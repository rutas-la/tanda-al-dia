import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { DueBadge, RoundBadge } from '../../../components/badges';
import { Badge, Button, Card, colors, Empty, s, Screen, Segmented } from '../../../components/ui';
import { ValidationError } from '../../../data/repo';
import { formatDateHuman, formatDateShort } from '../../../domain/dates';
import { formatMoney } from '../../../domain/money';
import { tandaCsv, tandaReportHtml } from '../../../domain/report';
import { frequencyLabel } from '../../../domain/schedule';
import { groupByPerson, PersonGroup, shuffled } from '../../../domain/tanda';
import { RoundSummary, TandaSummary } from '../../../domain/types';
import { sharePdf, shareText } from '../../../services/files';
import { withPro } from '../../../services/nav';
import { useApp } from '../../../state/AppContext';

type Tab = 'turn' | 'calendar' | 'people';

function Progress({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <View style={{ height: 8, backgroundColor: colors.primarySoft, borderRadius: 4, overflow: 'hidden', marginTop: 8 }}>
      <View style={{ height: 8, width: `${pct * 100}%`, backgroundColor: pct >= 1 ? colors.ok : colors.primary }} />
    </View>
  );
}

function payFor(tandaId: string, g: PersonGroup) {
  const owing = g.slots.find((s) => s.dueNow > 0) ?? g.slots.find((s) => s.remaining > 0) ?? g.slots[0];
  router.push({ pathname: '/tanda/[id]/pay', params: { id: tandaId, slot: owing.slot.id } });
}

function TurnTab({ x, today, currency }: { x: TandaSummary; today: string; currency: string }) {
  const { isPro, settings } = useApp();
  const money = (c: number) => formatMoney(c, currency);
  const r = x.nextRound;
  const groups = groupByPerson(x.slots);
  const [busy, setBusy] = useState<'pdf' | 'csv' | null>(null);
  const report = async (kind: 'pdf' | 'csv') => {
    setBusy(kind);
    try {
      if (kind === 'pdf') await sharePdf(tandaReportHtml(x, currency, settings.organizerName, today), `Tanda ${x.tanda.name}`);
      else await shareText(`tanda-${x.tanda.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}-${today}.csv`, tandaCsv(x, currency), 'text/csv');
    } catch (e) {
      Alert.alert('No se pudo crear el archivo', e instanceof Error ? e.message : '');
    } finally {
      setBusy(null);
    }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      {r && !x.closed ? (
        <Card style={{ marginBottom: 14 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.muted, { fontWeight: '700' }]}>
              TURNO {r.round} DE {x.size}
            </Text>
            <RoundBadge state={r.state} date={r.date} today={today} />
          </View>
          <Text testID="next-recipient" style={[s.h1, { marginTop: 6 }]}>
            Cobra {r.person?.name ?? '—'}
          </Text>
          <Text style={s.muted}>
            {r.date === today ? 'Hoy' : formatDateHuman(r.date)} · pozo {money(r.pot)}
          </Text>
          <Text testID="round-collected" style={{ marginTop: 10, color: colors.ink, fontWeight: '600' }}>
            Juntado {money(r.collected)} de {money(r.expected)}
          </Text>
          <Progress value={r.collected} total={r.expected} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Button
              testID="deliver"
              title="Entregar pozo"
              style={{ flex: 1 }}
              kind={r.state === 'ready' ? 'primary' : 'secondary'}
              onPress={() => router.push({ pathname: '/tanda/[id]/payout', params: { id: x.tanda.id } })}
            />
            <Button
              testID="share-status"
              title="Avisar al grupo"
              kind="whatsapp"
              style={{ flex: 1 }}
              onPress={() => router.push({ pathname: '/tanda/[id]/share', params: { id: x.tanda.id, round: String(r.round) } })}
            />
          </View>
        </Card>
      ) : (
        <Card style={{ marginBottom: 14, backgroundColor: x.closed ? '#F1F1F1' : colors.okBg }}>
          <Text style={s.h2}>{x.closed ? 'Tanda cerrada' : '🎉 Tanda terminada'}</Text>
          <Text style={[s.muted, { marginTop: 4 }]}>
            {x.closed ? 'Está en modo lectura. Puedes volver a abrirla en los ajustes de la tanda.' : `Se entregaron los ${x.size} pozos.`}
          </Text>
        </Card>
      )}
      <View style={[s.row, { gap: 10, marginBottom: 14 }]}>
        <Card style={{ flex: 1, padding: 12 }}>
          <Text style={[s.muted, { fontSize: 12 }]}>En tu mano</Text>
          <Text testID="on-hand" style={[s.h2, { marginTop: 2 }]}>
            {money(x.onHand)}
          </Text>
        </Card>
        <Card style={{ flex: 1, padding: 12, backgroundColor: x.lateTotal ? colors.dangerBg : colors.card, borderColor: x.lateTotal ? colors.dangerBg : colors.line }}>
          <Text style={[s.muted, { fontSize: 12 }]}>Atrasado</Text>
          <Text testID="late-total" style={[s.h2, { marginTop: 2, color: x.lateTotal ? colors.danger : colors.ink }]}>
            {money(x.lateTotal)}
          </Text>
        </Card>
      </View>

      {r && !x.closed ? <Text style={[s.h2, { marginBottom: 8 }]}>Aportes del turno {r.round}</Text> : null}
      {!r && !x.closed && x.lateCount > 0 ? <Text style={[s.h2, { marginBottom: 8 }]}>Deudas pendientes</Text> : null}
      {!r && !x.closed
        ? groups
            .filter((g) => g.dueNow > 0)
            .map((g) => (
              <View key={g.personId} style={[s.card, s.row, { padding: 12, marginBottom: 8 }]}>
                <Text style={{ flex: 1, fontWeight: '700', color: colors.ink }}>{g.person?.name ?? '—'}</Text>
                <Badge text={`Debe ${money(g.dueNow)}`} tone="danger" />
                <Button testID={`pay-${g.person?.name}`} title="Cobrar" compact style={{ minHeight: 40, paddingVertical: 8, paddingHorizontal: 14, marginLeft: 8 }} onPress={() => payFor(x.tanda.id, g)} />
              </View>
            ))
        : null}
      {r && !x.closed
        ? groups.map((g) => {
            const shares = g.slots.map((sl) => sl.rounds[r.round - 1]);
            const owed = shares.reduce((a, d) => a + (d?.remaining ?? 0), 0);
            const due = shares.reduce((a, d) => a + (d?.due ?? 0), 0);
            const status = due === 0 ? 'none' : owed === 0 ? 'paid' : r.date < today ? 'late' : r.date === today ? 'due_today' : owed < due ? 'partial' : 'pending';
            const name = g.person?.name ?? '—';
            return (
              <Pressable
                key={g.personId}
                testID={`row-${name}`}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/tanda/[id]/slot', params: { id: x.tanda.id, slot: g.slots[0].slot.id } })}
                style={[s.card, { padding: 12, marginBottom: 8 }]}
              >
                <View style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.ink, fontSize: 15 }} numberOfLines={1}>
                      {name}
                      {g.slots.length > 1 ? <Text style={s.muted}> · {g.slots.length} números</Text> : null}
                    </Text>
                    <View style={[s.row, { marginTop: 4, gap: 6, flexWrap: 'wrap' }]}>
                      <DueBadge status={status} date={r.date} />
                      {g.late > 0 && (status !== 'late' || g.lateRounds.length > 1) ? <Badge text={`Debe ${money(g.late)}`} tone="danger" /> : null}
                    </View>
                  </View>
                  {g.dueNow > 0 || owed > 0 ? (
                    <View style={[s.row, { gap: 6 }]}>
                      <Pressable
                        testID={`remind-${name}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Mensaje a ${name}`}
                        onPress={() => router.push({ pathname: '/tanda/[id]/remind', params: { id: x.tanda.id, person: g.personId } })}
                        style={{ padding: 8 }}
                      >
                        <Text style={{ fontSize: 20 }}>💬</Text>
                      </Pressable>
                      <Button testID={`pay-${name}`} title="Cobrar" compact style={{ minHeight: 40, paddingVertical: 8, paddingHorizontal: 14 }} onPress={() => payFor(x.tanda.id, g)} />
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        : null}

      <Text style={[s.h2, { marginTop: 18, marginBottom: 8 }]}>Herramientas</Text>
      {!x.closed && x.lateCount > 0 ? (
        <Button
          testID="remind-all"
          title={`Recordar a los atrasados (${x.lateCount})${isPro ? '' : ' ⭐'}`}
          kind="secondary"
          style={{ marginBottom: 10 }}
          onPress={() => withPro('bulk_reminders', isPro, () => router.push({ pathname: '/tanda/[id]/remind-all', params: { id: x.tanda.id } }))}
        />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button testID="report-pdf" title={`PDF${isPro ? '' : ' ⭐'}`} kind="secondary" style={{ flex: 1 }} loading={busy === 'pdf'} onPress={() => withPro('reports', isPro, () => void report('pdf'))} />
        <Button testID="report-csv" title={`Excel${isPro ? '' : ' ⭐'}`} kind="secondary" style={{ flex: 1 }} loading={busy === 'csv'} onPress={() => withPro('reports', isPro, () => void report('csv'))} />
      </View>
    </ScrollView>
  );
}

function CalendarTab({ x, today, currency }: { x: TandaSummary; today: string; currency: string }) {
  const { repo, reload } = useApp();
  const [swapFrom, setSwapFrom] = useState<RoundSummary | null>(null);
  const anyDelivered = x.rounds.some((r) => r.payout);
  const money = (c: number) => formatMoney(c, currency);

  const tap = (r: RoundSummary) => {
    if (x.closed) return;
    if (r.payout) return Alert.alert('Turno ya cobrado', `El pozo del turno ${r.round} ya se entregó; ese turno no se puede cambiar.`);
    if (!swapFrom) return setSwapFrom(r);
    if (swapFrom.round === r.round) return setSwapFrom(null);
    const a = swapFrom;
    // when whoever collects does not pay that turn, moving turns moves which turn each of them owes
    const shift = !x.tanda.recipient_pays && x.started;
    Alert.alert(
      'Cambiar turnos',
      `${a.person?.name ?? '—'} pasa al turno ${r.round} (${formatDateShort(r.date)}) y ${r.person?.name ?? '—'} al turno ${a.round} (${formatDateShort(a.date)}).${
        shift ? '\n\nOjo: en esta tanda quien cobra no aporta ese turno. Los aportes ya hechos por estos dos números se reacomodan y alguno puede quedar debiendo un turno que antes no le tocaba pagar.' : ''
      }`,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => setSwapFrom(null) },
        {
          text: 'Cambiar',
          onPress: async () => {
            try {
              await repo.swapSlots(a.slot!.id, r.slot!.id);
              await reload();
            } catch (e) {
              Alert.alert('No se pudo cambiar', e instanceof ValidationError ? e.message : '');
            } finally {
              setSwapFrom(null);
            }
          },
        },
      ],
    );
  };

  const draw = () =>
    Alert.alert('Sortear el orden', 'Se reparten al azar los turnos de todos los números. ¿Continuar?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sortear',
        onPress: async () => {
          try {
            await repo.setOrder(x.tanda.id, shuffled(x.slots.map((s) => s.slot.id)));
            await reload();
          } catch (e) {
            Alert.alert('No se pudo sortear', e instanceof ValidationError ? e.message : '');
          }
        },
      },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      {!x.closed ? (
        <Text testID="swap-hint" style={[s.muted, { marginBottom: 10 }]}>
          {swapFrom ? `Ahora toca el turno con el que ${swapFrom.person?.name ?? ''} quiere cambiar.` : 'Para cambiar dos turnos, toca uno y después el otro.'}
        </Text>
      ) : null}
      {x.rounds.map((r) => (
        <Pressable
          key={r.round}
          testID={`round-${r.round}`}
          accessibilityRole="button"
          onPress={() => tap(r)}
          style={[
            s.card,
            { padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center' },
            swapFrom?.round === r.round ? { borderColor: colors.primary, borderWidth: 2 } : null,
            r.round === x.nextRound?.round && !x.closed ? { backgroundColor: colors.primarySoft } : null,
          ]}
        >
          <Text style={{ width: 34, fontSize: 18, fontWeight: '800', color: colors.primary }}>{r.round}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.ink }} numberOfLines={1}>
              {r.person?.name ?? '—'}
            </Text>
            <Text style={[s.muted, { fontSize: 13 }]}>
              {r.date === today ? 'Hoy' : formatDateShort(r.date)}
              {r.payout ? ` · entregado ${money(r.payout.amount)}` : ''}
            </Text>
          </View>
          <RoundBadge state={r.state} date={r.date} today={today} />
        </Pressable>
      ))}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
        <Button
          testID="share-calendar"
          title="Compartir calendario"
          kind="whatsapp"
          style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/tanda/[id]/share', params: { id: x.tanda.id, kind: 'calendar' } })}
        />
        {!x.closed && !anyDelivered && !x.started ? <Button testID="redraw" title="🎲 Sortear" kind="secondary" style={{ flex: 1 }} onPress={draw} /> : null}
      </View>
    </ScrollView>
  );
}

function PeopleTab({ x, currency }: { x: TandaSummary; currency: string }) {
  const money = (c: number) => formatMoney(c, currency);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      {x.slots.map((sl) => {
        const name = sl.person?.name ?? '—';
        return (
          <Pressable
            key={sl.slot.id}
            testID={`slot-${sl.slot.position}`}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/tanda/[id]/slot', params: { id: x.tanda.id, slot: sl.slot.id } })}
            style={[s.card, { padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center' }]}
          >
            <Text style={{ width: 34, fontSize: 18, fontWeight: '800', color: colors.primary }}>{sl.slot.position}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.ink }} numberOfLines={1}>
                {name}
              </Text>
              <Text style={[s.muted, { fontSize: 13 }]}>
                Aportó {money(sl.paid)} de {money(sl.totalDue)} · cobra {formatDateShort(sl.collectDate)}
              </Text>
            </View>
            {sl.late > 0 ? <Badge text={`Debe ${money(sl.late)}`} tone="danger" /> : sl.remaining === 0 ? <Badge text="Completo ✓" tone="ok" /> : null}
          </Pressable>
        );
      })}
      {!x.started && !x.closed ? (
        <Button
          testID="add-slot"
          title="＋ Agregar número"
          kind="secondary"
          style={{ marginTop: 8 }}
          onPress={() => router.push({ pathname: '/tanda/[id]/add-slot', params: { id: x.tanda.id } })}
        />
      ) : null}
    </ScrollView>
  );
}

export default function TandaScreen() {
  const { id, tab: initial } = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const { summaryById, settings, today } = useApp();
  const x = summaryById.get(id);
  const [tab, setTab] = useState<Tab>(initial === 'calendar' || initial === 'people' ? initial : 'turn');
  const title = useMemo(() => x?.tanda.name ?? 'Tanda', [x]);
  if (!x) return <Empty title="Tanda no encontrada" text="Puede que se haya eliminado." />;
  return (
    <Screen>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <Pressable
              testID="edit-tanda"
              accessibilityRole="button"
              accessibilityLabel="Ajustes de la tanda"
              onPress={() => router.push({ pathname: '/tanda/[id]/edit', params: { id } })}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 22 }}>✏️</Text>
            </Pressable>
          ),
        }}
      />
      <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6 }}>
        <Text style={[s.muted, { marginBottom: 8 }]} numberOfLines={1}>
          {x.size} números · {frequencyLabel(x.tanda.frequency).toLowerCase()} · aporte {formatMoney(x.tanda.amount, settings.currency)}
        </Text>
        <Segmented
          testIDPrefix="tab"
          value={tab}
          onChange={setTab}
          options={[
            { key: 'turn', label: 'Turno' },
            { key: 'calendar', label: 'Calendario' },
            { key: 'people', label: 'Números' },
          ]}
        />
      </View>
      {tab === 'turn' ? (
        <TurnTab x={x} today={today} currency={settings.currency} />
      ) : tab === 'calendar' ? (
        <CalendarTab x={x} today={today} currency={settings.currency} />
      ) : (
        <PeopleTab x={x} currency={settings.currency} />
      )}
    </Screen>
  );
}
