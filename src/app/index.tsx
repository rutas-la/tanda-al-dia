import { Redirect, router, Stack } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { RoundBadge } from '../components/badges';
import { Badge, Button, colors, Empty, s, Screen } from '../components/ui';
import { formatDateShort } from '../domain/dates';
import { formatMoney } from '../domain/money';
import { frequencyLabel } from '../domain/schedule';
import { TandaSummary } from '../domain/types';
import { newTanda } from '../services/nav';
import { useApp } from '../state/AppContext';

function HeaderIcon({ icon, label, onPress, testID }: { icon: string; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 22 }}>{icon}</Text>
    </Pressable>
  );
}

function TandaCard({ x, currency, today }: { x: TandaSummary; currency: string; today: string }) {
  const money = (c: number) => formatMoney(c, currency);
  const n = x.nextRound;
  const delivered = x.rounds.filter((r) => r.payout).length;
  return (
    <Pressable
      testID={`tanda-${x.tanda.name}`}
      accessibilityRole="button"
      onPress={() => router.push(`/tanda/${x.tanda.id}`)}
      style={({ pressed }) => [s.card, { opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={[s.h2, { flex: 1 }]} numberOfLines={1}>
          {x.tanda.name}
        </Text>
        {x.finished ? <Badge text="Terminada 🎉" tone="ok" /> : x.closed ? <Badge text="Cerrada" tone="muted" /> : n ? <RoundBadge state={n.state} date={n.date} today={today} /> : null}
      </View>
      <Text style={[s.muted, { marginTop: 4 }]}>
        {x.size} números · {frequencyLabel(x.tanda.frequency).toLowerCase()} · {money(x.tanda.amount)}
      </Text>
      {n && !x.closed ? (
        <Text style={{ color: colors.ink, marginTop: 8, fontSize: 15 }}>
          Turno {n.round} de {x.size}: cobra <Text style={{ fontWeight: '700' }}>{n.person?.name ?? '—'}</Text> {n.date === today ? 'hoy' : `el ${formatDateShort(n.date)}`}
        </Text>
      ) : null}
      <View style={{ height: 6, backgroundColor: colors.primarySoft, borderRadius: 3, marginTop: 10, overflow: 'hidden' }}>
        <View style={{ height: 6, width: `${x.size ? (delivered / x.size) * 100 : 0}%`, backgroundColor: colors.primary }} />
      </View>
      {x.lateCount > 0 && !x.closed ? (
        <Text style={{ color: colors.danger, fontWeight: '600', marginTop: 8 }}>
          {x.lateCount === 1 ? '1 número atrasado' : `${x.lateCount} números atrasados`} · {money(x.lateTotal)}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function Home() {
  const { settings, summaries, activeCount, isPro, today } = useApp();
  const list = useMemo(
    () =>
      [...summaries].sort((a, b) => {
        const ea = a.closed || a.finished;
        const eb = b.closed || b.finished;
        if (ea !== eb) return ea ? 1 : -1;
        const da = a.nextRound?.date ?? '9999';
        const db = b.nextRound?.date ?? '9999';
        return da < db ? -1 : da > db ? 1 : 0;
      }),
    [summaries],
  );
  if (!settings.onboarded) return <Redirect href="/onboarding" />;
  const lateTotal = summaries.filter((x) => !x.closed).reduce((a, x) => a + x.lateTotal, 0);

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Mis tandas',
          headerRight: () => (
            <View style={s.row}>
              <HeaderIcon testID="open-people" icon="👥" label="Participantes" onPress={() => router.push('/people')} />
              <HeaderIcon testID="open-settings" icon="⚙️" label="Ajustes" onPress={() => router.push('/settings')} />
            </View>
          ),
        }}
      />
      <FlatList
        data={list}
        keyExtractor={(x) => x.tanda.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListHeaderComponent={
          lateTotal > 0 ? (
            <View style={[s.card, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBg, marginBottom: 12 }]}>
              <Text style={{ color: colors.danger, fontWeight: '700' }}>Atrasado en tus tandas: {formatMoney(lateTotal, settings.currency)}</Text>
            </View>
          ) : undefined
        }
        ListEmptyComponent={<Empty title="Todavía no tienes tandas" text="Crea tu primera tanda: participantes, monto y cada cuánto se paga." />}
        renderItem={({ item }) => <TandaCard x={item} currency={settings.currency} today={today} />}
      />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 20 }}>
        <Button testID="new-tanda" title="Nueva tanda" icon="＋" onPress={() => newTanda(activeCount, isPro)} />
      </View>
    </Screen>
  );
}
