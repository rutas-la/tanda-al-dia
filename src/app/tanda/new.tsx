import { Redirect, router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FormErrors, initialForm, readForm, TandaForm, TandaFormState } from '../../components/TandaForm';
import { Button, Chip, colors, s } from '../../components/ui';
import { MemberRef, ValidationError } from '../../data/repo';
import { canAddTanda } from '../../domain/plan';
import { MAX_SLOTS } from '../../domain/schedule';
import { shuffled } from '../../domain/tanda';
import { useApp } from '../../state/AppContext';

interface Row {
  key: string;
  personId?: string;
  name: string;
  phone: string;
}

let rowKey = 0;
const blank = (): Row => ({ key: `r${++rowKey}`, name: '', phone: '' });

export default function NewTanda() {
  const { repo, reload, settings, today, people, activeCount, isPro } = useApp();
  const [form, setForm] = useState<TandaFormState>(initialForm(today));
  const [rows, setRows] = useState<Row[]>([blank(), blank(), blank()]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [rowsError, setRowsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const allowed = useRef(canAddTanda(activeCount, isPro));
  const filled = rows.filter((r) => r.personId || r.name.trim());

  const set = (p: Partial<TandaFormState>) => setForm((f) => ({ ...f, ...p }));
  const update = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p, ...(p.name !== undefined ? { personId: undefined } : {}) } : r)));
  const move = (i: number, d: number) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const a = [...rs];
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });
  const addContact = (id: string) => {
    const p = people.find((x) => x.id === id);
    if (!p) return;
    setRows((rs) => {
      const i = rs.findIndex((r) => !r.personId && !r.name.trim());
      const row: Row = { key: `r${++rowKey}`, personId: p.id, name: p.name, phone: p.phone ?? '' };
      if (i === -1) return [...rs, row];
      const a = [...rs];
      a[i] = row;
      return a;
    });
  };

  const save = async () => {
    const { input, errors: e } = readForm(form, settings.currency, filled.length);
    setErrors(e);
    const rowsErr = filled.length < 2 ? 'Agrega al menos 2 participantes' : filled.length > MAX_SLOTS ? `Máximo ${MAX_SLOTS} números` : null;
    setRowsError(rowsErr);
    if (!input || rowsErr) {
      if (!input) scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setBusy(true);
    try {
      const refs: MemberRef[] = filled.map((r) => (r.personId ? { personId: r.personId } : { name: r.name, phone: r.phone }));
      const t = await repo.createTanda(input, refs);
      await reload();
      router.replace(`/tanda/${t.id}`);
    } catch (err) {
      setBusy(false);
      Alert.alert('No se pudo crear', err instanceof ValidationError ? err.message : 'Inténtalo de nuevo.');
    }
  };

  // the free plan has 1 active tanda: deep links land on the paywall too (checked once, when the screen opens)
  if (!allowed.current) return <Redirect href={{ pathname: '/paywall', params: { reason: 'tandas' } }} />;
  const used = new Set(rows.map((r) => r.personId).filter(Boolean));
  const contacts = people.filter((p) => !used.has(p.id));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <TandaForm form={form} set={set} errors={errors} currency={settings.currency} today={today} size={filled.length} />

        <Text style={[s.h2, { marginTop: 8 }]}>Participantes y orden de cobro</Text>
        <Text style={[s.muted, { marginTop: 4, marginBottom: 10 }]}>
          El número 1 cobra el primer turno, el 2 el segundo… Si alguien tiene dos números, agrégalo dos veces.
        </Text>
        {contacts.length ? (
          <View style={{ marginBottom: 8 }}>
            <Text style={s.label}>De tus contactos</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {contacts.slice(0, 30).map((p) => (
                <Chip key={p.id} testID={`contact-${p.name}`} label={`＋ ${p.name}`} onPress={() => addContact(p.id)} />
              ))}
            </View>
          </View>
        ) : null}
        {rows.map((r, i) => (
          <View key={r.key} style={[s.row, { marginBottom: 8 }]}>
            <Text style={{ width: 26, fontWeight: '800', color: colors.primary, fontSize: 16 }}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <TextInput
                testID={`row-name-${i}`}
                accessibilityLabel={`Nombre del número ${i + 1}`}
                value={r.name}
                onChangeText={(v) => update(r.key, { name: v })}
                placeholder="Nombre"
                placeholderTextColor={colors.placeholder}
                maxLength={60}
                style={[s.input, { paddingVertical: 9 }, r.personId ? { backgroundColor: colors.primarySoft } : null]}
              />
              <TextInput
                testID={`row-phone-${i}`}
                accessibilityLabel={`Teléfono del número ${i + 1}`}
                value={r.phone}
                onChangeText={(v) => update(r.key, { phone: v })}
                editable={!r.personId}
                placeholder={r.personId ? 'Contacto guardado' : 'WhatsApp (opcional)'}
                placeholderTextColor={colors.placeholder}
                keyboardType="phone-pad"
                maxLength={30}
                style={[s.input, { paddingVertical: 7, marginTop: 4, fontSize: 14 }]}
              />
            </View>
            <View style={{ marginLeft: 6 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Subir número ${i + 1}`} onPress={() => move(i, -1)} style={{ padding: 6 }}>
                <Text style={{ fontSize: 16 }}>▲</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Bajar número ${i + 1}`} onPress={() => move(i, 1)} style={{ padding: 6 }}>
                <Text style={{ fontSize: 16 }}>▼</Text>
              </Pressable>
            </View>
            <Pressable
              testID={`row-remove-${i}`}
              accessibilityRole="button"
              accessibilityLabel={`Quitar número ${i + 1}`}
              onPress={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}
              style={{ padding: 8 }}
            >
              <Text style={{ fontSize: 18, color: colors.danger }}>✕</Text>
            </Pressable>
          </View>
        ))}
        {rowsError ? <Text style={[s.error, { marginBottom: 8 }]}>{rowsError}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 18 }}>
          <Button testID="add-row" title="＋ Otro número" kind="secondary" style={{ flex: 1 }} onPress={() => setRows((rs) => (rs.length >= MAX_SLOTS ? rs : [...rs, blank()]))} />
          <Button
            testID="draw-order"
            title="🎲 Sortear orden"
            kind="secondary"
            style={{ flex: 1 }}
            disabled={filled.length < 2}
            onPress={() => setRows((rs) => [...shuffled(rs.filter((r) => r.personId || r.name.trim())), ...rs.filter((r) => !r.personId && !r.name.trim())])}
          />
        </View>
        <Button testID="create-tanda" title={`Crear tanda${filled.length >= 2 ? ` de ${filled.length} números` : ''}`} onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
