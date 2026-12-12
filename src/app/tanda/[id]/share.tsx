import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Share, Text } from 'react-native';
import { Button, Empty, Field, s } from '../../../components/ui';
import { calendarText, groupStatusText } from '../../../domain/reminders';
import { openWhatsApp } from '../../../services/messaging';
import { useApp } from '../../../state/AppContext';

/** Message for the tanda's WhatsApp group: this turn's status, or the whole calendar. */
export default function ShareScreen() {
  const { id, kind, round } = useLocalSearchParams<{ id: string; kind?: string; round?: string }>();
  const { summaryById, settings, today } = useApp();
  const x = summaryById.get(id);
  const r = x ? (x.rounds.find((q) => String(q.round) === round) ?? x.nextRound ?? x.rounds[x.rounds.length - 1]) : undefined;
  const initial = !x ? '' : kind === 'calendar' || !r ? calendarText(x, settings.currency) : groupStatusText(x, r, settings.currency, today);
  const [text, setText] = useState(initial);
  if (!x) return <Empty title="Tanda no encontrada" text="" />;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Text style={[s.muted, { marginBottom: 10 }]}>WhatsApp te deja elegir el grupo de la tanda. Puedes editar el texto antes de enviarlo.</Text>
        <Field testID="share-text" label="Mensaje" value={text} onChangeText={setText} multiline maxLength={4000} style={{ minHeight: 260 }} />
        <Button testID="share-whatsapp" title="Enviar al grupo por WhatsApp" kind="whatsapp" onPress={() => openWhatsApp(null, settings.countryCode, text)} />
        <Button title="Compartir de otra forma" kind="ghost" style={{ marginTop: 6 }} onPress={() => Share.share({ message: text }).catch(() => undefined)} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
