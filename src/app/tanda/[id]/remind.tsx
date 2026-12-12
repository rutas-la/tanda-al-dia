import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Chip, Empty, Field, s } from '../../../components/ui';
import { availableTemplates, MessageContext, normalizePhone, renderMessage, suggestTemplate, TEMPLATE_LABELS, TemplateKey } from '../../../domain/reminders';
import { groupByPerson } from '../../../domain/tanda';
import { openSms, openWhatsApp } from '../../../services/messaging';
import { useApp } from '../../../state/AppContext';

export default function RemindScreen() {
  const { id, person } = useLocalSearchParams<{ id: string; person: string }>();
  const { summaryById, settings, today } = useApp();
  const x = summaryById.get(id);
  const ctx = useMemo<MessageContext | null>(() => {
    const group = x ? groupByPerson(x.slots).find((g) => g.personId === person) : undefined;
    return x && group ? { summary: x, group, organizer: settings.organizerName, currency: settings.currency, today } : null;
  }, [x, person, settings.organizerName, settings.currency, today]);
  const [key, setKey] = useState<TemplateKey>(ctx ? suggestTemplate(ctx) : 'upcoming');
  const [text, setText] = useState(ctx ? renderMessage(key, ctx) : '');

  if (!ctx) return <Empty title="No encontrado" text="Esta persona ya no está en la tanda." />;
  const phone = ctx.group.person?.phone ?? null;
  const valid = normalizePhone(phone, settings.countryCode);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Text style={[s.h2, { marginBottom: 10 }]}>{ctx.group.person?.name}</Text>
        <Text style={s.label}>Tipo de mensaje</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
          {availableTemplates(ctx).map((k) => (
            <Chip
              key={k}
              testID={`tpl-${k}`}
              label={TEMPLATE_LABELS[k]}
              active={k === key}
              onPress={() => {
                setKey(k);
                setText(renderMessage(k, ctx));
              }}
            />
          ))}
        </View>
        <Field testID="reminder-text" label="Mensaje (puedes editarlo)" value={text} onChangeText={setText} multiline maxLength={1000} style={{ minHeight: 150 }} />
        {!valid ? (
          <Text style={[s.muted, { marginBottom: 12 }]}>
            {phone ? 'El teléfono no parece válido; ' : 'No tiene teléfono anotado; '}WhatsApp te pedirá elegir el contacto.
          </Text>
        ) : null}
        <Button testID="send-whatsapp" title="Enviar por WhatsApp" kind="whatsapp" onPress={() => openWhatsApp(phone, settings.countryCode, text)} />
        <Button title="Enviar por SMS" kind="ghost" style={{ marginTop: 6 }} onPress={() => openSms(phone, settings.countryCode, text)} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
