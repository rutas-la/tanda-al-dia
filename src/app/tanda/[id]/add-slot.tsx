import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { PersonPicker } from '../../../components/PersonPicker';
import { Empty, s } from '../../../components/ui';
import { MemberRef, ValidationError } from '../../../data/repo';
import { useApp } from '../../../state/AppContext';
import { goBack } from '../../../services/nav';

export default function AddSlot() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { summaryById, people, repo, reload } = useApp();
  const x = summaryById.get(id);
  const [busy, setBusy] = useState(false);
  if (!x) return <Empty title="Tanda no encontrada" text="" />;
  const add = async (ref: MemberRef) => {
    setBusy(true);
    try {
      await repo.addSlot(x.tanda.id, ref);
      await reload();
      goBack(`/tanda/${x.tanda.id}?tab=people`);
    } catch (e) {
      setBusy(false);
      Alert.alert('No se pudo agregar', e instanceof ValidationError ? e.message : 'Inténtalo de nuevo.');
    }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
      <Text style={[s.muted, { marginBottom: 12 }]}>
        El nuevo número cobra en el turno {x.size + 1}. Si la persona ya tiene un número, elígela igual: tendrá dos.
      </Text>
      <PersonPicker people={people} onPick={add} cta="Agregar número" busy={busy} />
    </ScrollView>
  );
}
