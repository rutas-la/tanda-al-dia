import { getLocales } from 'expo-localization';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, Field, s } from '../components/ui';
import { COUNTRY_BY_CURRENCY } from '../domain/countries';
import { CURRENCIES } from '../domain/money';
import { useApp } from '../state/AppContext';

export default function Onboarding() {
  const { saveSettings } = useApp();
  const guess = getLocales()[0]?.currencyCode ?? 'USD';
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(CURRENCIES.some((c) => c.code === guess) ? guess : 'USD');
  const [cc, setCc] = useState(COUNTRY_BY_CURRENCY[guess] ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const done = async () => {
    if (!/^\d{0,4}$/.test(cc)) return setError('Solo números, ej.: 52');
    setBusy(true);
    try {
      await saveSettings({ organizerName: name, currency, countryCode: cc, onboarded: true });
      router.replace('/tanda/new');
    } catch {
      setBusy(false);
      setError('No se pudo guardar. Inténtalo de nuevo.');
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>Tu tanda, clara y al día</Text>
        <Text style={[s.muted, { marginTop: 8, marginBottom: 16 }]}>
          Para quien organiza una tanda, junta, pandero, pasanaku o círculo de ahorro: turnos, quién pagó, quién se atrasó y a quién le toca cobrar. Recordatorios por WhatsApp en un toque.
        </Text>
        <Card style={{ marginBottom: 18 }}>
          <Text style={{ color: s.muted.color, fontSize: 14 }}>
            🔒 Todo queda en tu teléfono: sin cuentas, sin servidores y sin mover dinero. La app solo lleva las cuentas; el dinero lo manejas tú como siempre.
          </Text>
        </Card>
        <Field
          testID="organizer-name"
          label="Tu nombre (aparece en los mensajes)"
          value={name}
          onChangeText={setName}
          placeholder="Ej.: Rosa"
          maxLength={60}
        />
        <Text style={s.label}>Moneda</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
          {CURRENCIES.map((c) => (
            <Chip
              key={c.code}
              testID={`cur-${c.code}`}
              label={c.code}
              active={currency === c.code}
              onPress={() => {
                setCurrency(c.code);
                if (COUNTRY_BY_CURRENCY[c.code]) setCc(COUNTRY_BY_CURRENCY[c.code]);
              }}
            />
          ))}
        </View>
        <Field
          testID="country-code"
          label="Código de país para WhatsApp"
          value={cc}
          onChangeText={(v) => (setCc(v), setError(null))}
          keyboardType="number-pad"
          maxLength={4}
          error={error}
          hint="México 52 · Perú 51 · Bolivia 591 · Colombia 57 · Argentina 54"
        />
        <Button testID="start" title="Crear mi primera tanda" onPress={done} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
