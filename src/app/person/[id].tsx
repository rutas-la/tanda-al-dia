import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Badge, Button, Card, colors, Empty, Field, s } from '../../components/ui';
import { ValidationError } from '../../data/repo';
import { formatDateShort } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { hasFeature } from '../../domain/plan';
import { reliability } from '../../domain/tanda';
import { SlotSummary, TandaSummary } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { goBack, withPro } from '../../services/nav';

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { personById, summaries, settings, repo, reload, isPro } = useApp();
  const p = personById.get(id);
  const [name, setName] = useState(p?.name ?? '');
  const [phone, setPhone] = useState(p?.phone ?? '');
  const [note, setNote] = useState(p?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setName(p?.name ?? '');
    setPhone(p?.phone ?? '');
    setNote(p?.note ?? '');
  }, [p?.name, p?.phone, p?.note]);
  const mine = useMemo(() => {
    const out: { x: TandaSummary; sl: SlotSummary }[] = [];
    for (const x of summaries) for (const sl of x.slots) if (sl.slot.person_id === id) out.push({ x, sl });
    return out;
  }, [summaries, id]);
  const rel = useMemo(() => reliability(mine.map((m) => m.sl)), [mine]);
  if (!p) return <Empty title="No encontrado" text="Este participante ya no existe." />;
  const money = (c: number) => formatMoney(c, settings.currency);
  const showHistory = hasFeature('history', isPro);

  const save = async () => {
    try {
      await repo.updatePerson(p.id, { name, phone, note });
      await reload();
      setError(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : 'No se pudo guardar');
    }
  };

  const remove = () =>
    Alert.alert('Borrar contacto', `¿Borrar a ${p.name} de tus contactos?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          try {
            await repo.deletePerson(p.id);
            await reload();
            goBack('/people');
          } catch (e) {
            Alert.alert('No se pudo borrar', e instanceof ValidationError ? e.message : '');
          }
        },
      },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Card style={{ marginBottom: 14 }}>
          <Text style={s.h2}>Cumplimiento {showHistory ? '' : '⭐'}</Text>
          {showHistory ? (
            rel.score === null ? (
              <Text style={[s.muted, { marginTop: 4 }]}>Todavía no hay turnos vencidos para evaluar.</Text>
            ) : (
              <View testID="reliability">
                <Text style={[s.h1, { marginTop: 4, color: rel.score >= 90 ? colors.ok : rel.score >= 70 ? colors.warn : colors.danger }]}>{rel.score}%</Text>
                <Text style={s.muted}>
                  {rel.onTime} a tiempo · {rel.late} tarde{rel.late ? ` (${rel.avgDaysLate} días en promedio)` : ''} · {rel.unpaid} sin pagar
                </Text>
              </View>
            )
          ) : (
            <>
              <Text style={[s.muted, { marginTop: 4 }]}>Con Pro ves si esta persona paga a tiempo en todas tus tandas, antes de darle un número adelante.</Text>
              <Button testID="unlock-history" title="Ver con Pro" kind="secondary" style={{ marginTop: 10 }} onPress={() => withPro('history', isPro, () => undefined)} />
            </>
          )}
        </Card>

        <Text style={[s.h2, { marginBottom: 8 }]}>Sus números</Text>
        {mine.length === 0 ? <Text style={[s.muted, { marginBottom: 8 }]}>No está en ninguna tanda.</Text> : null}
        {mine.map(({ x, sl }) => (
          <Pressable
            key={sl.slot.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/tanda/[id]/slot', params: { id: x.tanda.id, slot: sl.slot.id } })}
            style={[s.card, s.row, { padding: 12, marginBottom: 8 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.ink }}>
                {x.tanda.name} · n.º {sl.slot.position}
              </Text>
              <Text style={[s.muted, { fontSize: 13 }]}>
                Cobra {formatDateShort(sl.collectDate)} · aportó {money(sl.paid)} de {money(sl.totalDue)}
              </Text>
            </View>
            {sl.late > 0 ? <Badge text={`Debe ${money(sl.late)}`} tone="danger" /> : null}
          </Pressable>
        ))}

        <Text style={[s.h2, { marginTop: 16, marginBottom: 8 }]}>Datos</Text>
        <Field testID="person-name" label="Nombre" value={name} onChangeText={setName} maxLength={60} error={error} />
        <Field testID="person-phone" label="WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} />
        <Field label="Nota" value={note} onChangeText={setNote} maxLength={300} multiline />
        <Button testID="save-person" title={saved ? 'Guardado ✓' : 'Guardar'} onPress={save} />
        {mine.length === 0 ? <Button title="Borrar contacto" kind="dangerGhost" style={{ marginTop: 8 }} onPress={remove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
