import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { FormErrors, initialForm, readForm, TandaForm, TandaFormState } from '../../../components/TandaForm';
import { Button, Empty, s } from '../../../components/ui';
import { ValidationError } from '../../../data/repo';
import { formatMoney } from '../../../domain/money';
import { canAddTanda } from '../../../domain/plan';
import { useApp } from '../../../state/AppContext';
import { goBack } from '../../../services/nav';

export default function EditTanda() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { summaryById, settings, today, repo, reload, activeCount, isPro } = useApp();
  const x = summaryById.get(id);
  const [form, setForm] = useState<TandaFormState>(initialForm(today, x?.tanda, settings.currency));
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  if (!x) return <Empty title="Tanda no encontrada" text="" />;
  const fail = (title: string) => (e: unknown) => Alert.alert(title, e instanceof ValidationError ? e.message : 'Inténtalo de nuevo.');
  const lastPayout = [...x.rounds].reverse().find((r) => r.payout);

  const save = async () => {
    const { input, errors: e } = readForm(form, settings.currency, x.size);
    setErrors(e);
    if (!input) return;
    setBusy(true);
    try {
      await repo.updateTanda(x.tanda.id, input);
      await reload();
      goBack(`/tanda/${x.tanda.id}`);
    } catch (err) {
      setBusy(false);
      fail('No se pudo guardar')(err);
    }
  };

  const close = () =>
    Alert.alert('Cerrar tanda', 'La tanda queda guardada pero en modo lectura, y deja de contar como activa. Puedes volver a abrirla.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar', onPress: () => repo.closeTanda(x.tanda.id).then(reload).then(() => goBack(`/tanda/${x.tanda.id}`)).catch(fail('No se pudo cerrar')) },
    ]);

  const reopen = async () => {
    if (!x.finished && !canAddTanda(activeCount, isPro)) return router.push({ pathname: '/paywall', params: { reason: 'tandas' } });
    await repo.reopenTanda(x.tanda.id).then(reload).catch(fail('No se pudo abrir'));
  };

  const undoPayout = () => {
    if (!lastPayout?.payout) return;
    // undoing the last pot of a finished tanda makes it active again: the free plan has room for one
    if (x.finished && !x.closed && !canAddTanda(activeCount, isPro)) return router.push({ pathname: '/paywall', params: { reason: 'tandas' } });
    Alert.alert('Deshacer entrega', `¿Marcar el pozo del turno ${lastPayout.round} (${lastPayout.person?.name ?? '—'}, ${formatMoney(lastPayout.payout.amount, settings.currency)}) como no entregado?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Deshacer', style: 'destructive', onPress: () => repo.deletePayout(lastPayout.payout!.id).then(reload).catch(fail('No se pudo deshacer')) },
    ]);
  };

  const remove = () =>
    Alert.alert('Eliminar tanda', `Se borrará «${x.tanda.name}» con sus turnos, aportes y entregas. Los contactos quedan. No se puede deshacer.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            await repo.deleteTanda(x.tanda.id);
            await reload();
            router.dismissAll();
          } catch (e) {
            fail('No se pudo eliminar')(e);
          }
        },
      },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        {x.closed ? (
          <>
            <Text style={[s.muted, { marginBottom: 10 }]}>Esta tanda está cerrada (modo lectura).</Text>
            <Button testID="reopen" title="Volver a abrir" onPress={reopen} />
          </>
        ) : null}
        {!x.tanda.closed_at ? (
          <>
            <TandaForm form={form} set={(p) => setForm((f) => ({ ...f, ...p }))} errors={errors} currency={settings.currency} today={today} size={x.size} locked={x.started} />
            <Button testID="save-tanda" title="Guardar" onPress={save} loading={busy} />
            {lastPayout ? <Button testID="undo-payout" title={`Deshacer la entrega del turno ${lastPayout.round}`} kind="ghost" style={{ marginTop: 14 }} onPress={undoPayout} /> : null}
            {!x.finished ? <Button testID="close-tanda" title="Cerrar tanda" kind="ghost" onPress={close} /> : null}
          </>
        ) : null}
        <Button testID="delete-tanda" title="Eliminar tanda" kind="dangerGhost" style={{ marginTop: 6 }} onPress={remove} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
