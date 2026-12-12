import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, colors, Field, s } from '../components/ui';
import { BackupError, exportBackup, MAX_BACKUP_BYTES, parseBackup, restoreBackup } from '../data/backup';
import { formatDateHuman, todayISO } from '../domain/dates';
import { CURRENCIES, currencyDecimals } from '../domain/money';
import { FREE_ACTIVE_TANDAS, PRICING, PRIVACY_URL } from '../domain/plan';
import { restore } from '../services/billing';
import { pickTextFile, shareText } from '../services/files';
import { useApp } from '../state/AppContext';

export default function SettingsScreen() {
  const { settings, saveSettings, isPro, setPro, today, db, reload, payments, tandas } = useApp();
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);
  const [name, setName] = useState(settings.organizerName);
  const [cc, setCc] = useState(settings.countryCode);
  const [currency, setCurrency] = useState(settings.currency);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Show what is stored (also right after restoring a backup), so "Guardar" never writes old values back
  useEffect(() => {
    setName(settings.organizerName);
    setCc(settings.countryCode);
    setCurrency(settings.currency);
  }, [settings.organizerName, settings.countryCode, settings.currency]);

  const hasMoney = tandas.length > 0 || payments.length > 0;

  const save = async () => {
    if (!/^\d{0,4}$/.test(cc)) return setError('El código de país son solo números');
    if (currency !== settings.currency && hasMoney && currencyDecimals(currency) !== currencyDecimals(settings.currency))
      return setError('No puedes cambiar a una moneda con distintos decimales cuando ya tienes tandas.');
    const commit = async () => {
      try {
        await saveSettings({ organizerName: name, countryCode: cc, currency });
        await reload();
        setError(null);
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'No se pudo guardar');
      }
    };
    if (currency !== settings.currency && hasMoney) {
      return Alert.alert('Cambiar moneda', `Los montos no se convierten: ${settings.currency} 100 pasará a mostrarse como ${currency} 100. ¿Continuar?`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cambiar', onPress: commit },
      ]);
    }
    await commit();
  };

  const doBackup = async () => {
    setBackupBusy('export');
    try {
      const backup = await exportBackup(db, settings);
      await shareText(`respaldo-tandas-${today}.json`, JSON.stringify(backup), 'application/json');
      await saveSettings({ lastBackupAt: new Date().toISOString() });
    } catch (e) {
      Alert.alert('No se pudo crear el respaldo', e instanceof Error ? e.message : '');
    } finally {
      setBackupBusy(null);
    }
  };

  const doImport = async () => {
    setBackupBusy('import');
    try {
      const text = await pickTextFile(MAX_BACKUP_BYTES);
      if (text === null) return;
      const backup = parseBackup(text);
      Alert.alert(
        'Restaurar respaldo',
        `El respaldo tiene ${backup.tandas.length} tandas, ${backup.people.length} participantes y ${backup.payments.length} aportes${
          backup.exported_at && !Number.isNaN(Date.parse(backup.exported_at)) ? ` (guardado el ${new Date(backup.exported_at).toLocaleDateString('es')})` : ''
        }. Se reemplazará TODO lo que hay ahora en este teléfono. ¿Continuar?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Reemplazar',
            style: 'destructive',
            onPress: async () => {
              try {
                await restoreBackup(db, backup);
                await reload();
                Alert.alert('Listo', 'Tus tandas se restauraron.');
              } catch (e) {
                Alert.alert('No se pudo restaurar', e instanceof Error ? e.message : '');
              }
            },
          },
        ],
      );
    } catch (e) {
      Alert.alert(e instanceof BackupError ? 'Archivo no válido' : 'No se pudo leer el archivo', e instanceof Error ? e.message : '');
    } finally {
      setBackupBusy(null);
    }
  };

  const doRestore = async () => {
    try {
      const ok = await restore();
      setPro(ok);
      Alert.alert(ok ? '¡Listo!' : 'Sin compras', ok ? 'Tu Pro está activo.' : 'No encontramos una compra de Pro en esta cuenta de Google.');
    } catch (e) {
      Alert.alert('No se pudo restaurar', 'Revisa tu conexión e inténtalo de nuevo.');
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card style={{ marginBottom: 16, backgroundColor: isPro ? colors.okBg : colors.primarySoft }}>
        <Text style={s.h2}>{isPro ? '⭐ Tanda al Día Pro activo' : 'Plan gratis'}</Text>
        <Text style={[s.muted, { marginTop: 4 }]}>
          {isPro
            ? 'Gracias por apoyar la app.'
            : `${FREE_ACTIVE_TANDAS} tanda activa con todos sus participantes. Pro: tandas ilimitadas, recordatorios en serie, PDF/Excel e historial de cumplimiento.`}
        </Text>
        {!isPro ? (
          <Button testID="go-pro" title="Ver Pro" style={{ marginTop: 10 }} onPress={() => router.push('/paywall')} />
        ) : (
          <Button title="Pagos y suscripciones en Google Play" kind="ghost" onPress={() => Linking.openURL(`https://play.google.com/store/account/subscriptions?package=${PRICING.packageName}`)} />
        )}
      </Card>

      <Text style={[s.h2, { marginBottom: 10 }]}>Tus datos</Text>
      <Field testID="settings-name" label="Tu nombre (aparece en los mensajes)" value={name} onChangeText={setName} maxLength={60} />
      <Field testID="settings-cc" label="Código de país para WhatsApp" value={cc} onChangeText={setCc} keyboardType="number-pad" maxLength={4} />
      <Text style={s.label}>Moneda</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
        {CURRENCIES.map((c) => (
          <Chip key={c.code} testID={`set-cur-${c.code}`} label={c.code} active={currency === c.code} onPress={() => setCurrency(c.code)} />
        ))}
      </View>
      {error ? <Text style={[s.error, { marginBottom: 10 }]}>{error}</Text> : null}
      <Button testID="save-settings" title={saved ? 'Guardado ✓' : 'Guardar'} onPress={save} />

      <Text style={[s.h2, { marginTop: 28, marginBottom: 10 }]}>Respaldo</Text>
      <Text style={[s.muted, { marginBottom: 10 }]}>
        Tus tandas se guardan en este teléfono (y en la copia automática de Android, si la tienes activada). Guarda un respaldo de vez en cuando (en Google Drive o enviándotelo por WhatsApp) para no perderlas si cambias o pierdes el teléfono.
        {settings.lastBackupAt && !Number.isNaN(Date.parse(settings.lastBackupAt))
          ? ` Último respaldo: ${formatDateHuman(todayISO(new Date(settings.lastBackupAt)))}.`
          : ' Todavía no guardaste ninguno.'}
      </Text>
      <Button testID="backup-export" title="Guardar respaldo" kind="secondary" loading={backupBusy === 'export'} onPress={doBackup} />
      <Button testID="backup-import" title="Restaurar desde un respaldo" kind="secondary" style={{ marginTop: 10 }} loading={backupBusy === 'import'} onPress={doImport} />
      <Button title="Restaurar compras" kind="ghost" style={{ marginTop: 10 }} onPress={doRestore} />

      <Text style={[s.h2, { marginTop: 28, marginBottom: 10 }]}>Acerca de</Text>
      <Text style={[s.muted, { marginBottom: 8 }]}>
        Tanda al Día solo lleva las cuentas: no recibe, guarda ni transfiere dinero. Los acuerdos de la tanda son entre quienes participan.
      </Text>
      <Button title="Política de privacidad" kind="ghost" onPress={() => Linking.openURL(PRIVACY_URL)} />
      <Text style={[s.muted, { textAlign: 'center', marginTop: 12, fontSize: 12 }]}>Versión {Constants.expoConfig?.version ?? '1.0.0'} · Tus datos se guardan en tu teléfono.</Text>
    </ScrollView>
  );
}
