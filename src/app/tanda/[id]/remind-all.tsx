import { Redirect, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { Button, Card, colors, Empty, s } from '../../../components/ui';
import { formatMoney } from '../../../domain/money';
import { renderMessage } from '../../../domain/reminders';
import { groupByPerson } from '../../../domain/tanda';
import { openWhatsApp } from '../../../services/messaging';
import { useApp } from '../../../state/AppContext';

/** Pro: one WhatsApp per late person, in a row (wa.me links: no bulk API and no cost). */
export default function RemindAll() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { summaryById, settings, isPro, today } = useApp();
  const x = summaryById.get(id);
  const late = useMemo(() => (x ? groupByPerson(x.slots).filter((g) => g.late > 0).sort((a, b) => b.maxDaysLate - a.maxDaysLate) : []), [x]);
  const [sent, setSent] = useState<Set<string>>(new Set());

  if (!isPro) return <Redirect href={{ pathname: '/paywall', params: { reason: 'bulk_reminders' } }} />;
  if (!x || !late.length) return <Empty title="Nadie atrasado" icon="🎉" text="Todos están al día con sus aportes." />;

  const send = async (personId: string) => {
    const group = late.find((g) => g.personId === personId)!;
    const text = renderMessage('late', { summary: x, group, organizer: settings.organizerName, currency: settings.currency, today });
    if (await openWhatsApp(group.person?.phone, settings.countryCode, text)) setSent((p) => new Set(p).add(personId));
  };
  const next = late.find((g) => !sent.has(g.personId));

  return (
    <FlatList
      data={late}
      keyExtractor={(g) => g.personId}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      ListHeaderComponent={
        <Card style={{ marginBottom: 12 }}>
          <Text style={s.h2}>
            {sent.size} de {late.length} enviados
          </Text>
          <Text style={[s.muted, { marginTop: 4 }]}>Se abre WhatsApp con el mensaje listo; lo envías y vuelves para el siguiente.</Text>
          {next ? (
            <Button testID="send-next" title={`Enviar a ${next.person?.name ?? '—'}`} kind="whatsapp" style={{ marginTop: 10 }} onPress={() => send(next.personId)} />
          ) : (
            <Text style={{ color: colors.ok, fontWeight: '700', marginTop: 10 }}>¡Listo! Les escribiste a todos.</Text>
          )}
        </Card>
      }
      ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      renderItem={({ item }) => (
        <View style={[s.card, s.row, { padding: 12 }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.ink }}>{item.person?.name ?? '—'}</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>
              {formatMoney(item.late, settings.currency)} · {item.lateRounds.length === 1 ? '1 turno' : `${item.lateRounds.length} turnos`}
              {item.person?.phone ? '' : ' · sin teléfono'}
            </Text>
          </View>
          <Button
            testID={`send-${item.person?.name}`}
            title={sent.has(item.personId) ? 'Enviado ✓' : 'Enviar'}
            kind={sent.has(item.personId) ? 'secondary' : 'whatsapp'}
            compact
            style={{ minHeight: 40, paddingVertical: 8, paddingHorizontal: 14 }}
            onPress={() => send(item.personId)}
          />
        </View>
      )}
    />
  );
}
