import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Badge, colors, Empty, s, Screen } from '../components/ui';
import { formatMoney } from '../domain/money';
import { useApp } from '../state/AppContext';

export default function People() {
  const { people, summaries, settings } = useApp();
  const [q, setQ] = useState('');
  const stats = useMemo(() => {
    const m = new Map<string, { numbers: number; late: number }>();
    for (const x of summaries)
      for (const sl of x.slots) {
        const v = m.get(sl.slot.person_id) ?? { numbers: 0, late: 0 };
        v.numbers += 1;
        if (!x.closed) v.late += sl.late;
        m.set(sl.slot.person_id, v);
      }
    return m;
  }, [summaries]);
  const needle = q.trim().toLowerCase();
  const list = people.filter((p) => !needle || p.name.toLowerCase().includes(needle) || (p.phone ?? '').includes(needle));
  return (
    <Screen>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={
          <TextInput
            testID="people-search"
            accessibilityLabel="Buscar participante"
            value={q}
            onChangeText={setQ}
            placeholder="Buscar por nombre o teléfono"
            placeholderTextColor={colors.placeholder}
            style={[s.input, { marginBottom: 12 }]}
          />
        }
        ListEmptyComponent={<Empty title="Sin participantes" icon="👥" text="Se agregan al crear una tanda." />}
        renderItem={({ item }) => {
          const st = stats.get(item.id);
          return (
            <Pressable testID={`person-${item.name}`} accessibilityRole="button" onPress={() => router.push(`/person/${item.id}`)} style={[s.card, s.row, { padding: 12 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.ink }}>{item.name}</Text>
                <Text style={[s.muted, { fontSize: 13 }]}>
                  {st?.numbers ? `${st.numbers} ${st.numbers === 1 ? 'número' : 'números'}` : 'Sin tandas'}
                  {item.phone ? ` · ${item.phone}` : ''}
                </Text>
              </View>
              {st?.late ? <Badge text={`Debe ${formatMoney(st.late, settings.currency)}`} tone="danger" /> : null}
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
