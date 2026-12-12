import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { Button, Card, colors, s } from '../components/ui';
import { FREE_ACTIVE_TANDAS, PRICING, PRIVACY_URL, PRO_FEATURES } from '../domain/plan';
import { billingEnabled, buy, loadOffers, Offer, restore } from '../services/billing';
import { useApp } from '../state/AppContext';
import { goBack } from '../services/nav';

const usd = (n: number) => n.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MANAGE_URL = `https://play.google.com/store/account/subscriptions?package=${PRICING.packageName}`;

const REASONS: Record<string, string> = {
  tandas: `El plan gratis incluye ${FREE_ACTIVE_TANDAS} tanda activa. Con Pro, todas las que organices.`,
  bulk_reminders: 'Recordar a todos los atrasados en serie es parte de Pro.',
  reports: 'El estado de cuenta en PDF y Excel es parte de Pro.',
  history: 'El historial de cumplimiento de cada participante es parte de Pro.',
};

const ORDER: Record<Offer['period'], number> = { lifetime: 0, yearly: 1, monthly: 2, other: 3 };

export default function Paywall() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { setPro } = useApp();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(billingEnabled);
  const [buying, setBuying] = useState<string | null>(null);

  useEffect(() => {
    if (!billingEnabled) return;
    loadOffers()
      .then((o) => setOffers([...o].sort((a, b) => ORDER[a.period] - ORDER[b.period])))
      .catch(() => setOffers([]))
      .finally(() => setLoading(false));
  }, []);

  const purchase = async (o: Offer) => {
    setBuying(o.id);
    try {
      if (await buy(o)) {
        setPro(true);
        goBack();
      } else {
        Alert.alert('Pago pendiente', 'Google Play todavía no confirmó el pago. Pro se activa solo en cuanto se confirme (si pagaste en efectivo, puede tardar).');
      }
    } catch (e) {
      const err = e as { userCancelled?: boolean; code?: string | number };
      if (err?.userCancelled) return;
      if (String(err?.code) === '20' || String(err?.code) === 'PAYMENT_PENDING_ERROR')
        Alert.alert('Pago pendiente', 'Google Play todavía no confirmó el pago. Pro se activa solo en cuanto se confirme.');
      else Alert.alert('No se completó la compra', 'Google Play no pudo completar la compra. Revisa tu conexión y tu medio de pago e inténtalo de nuevo.');
    } finally {
      setBuying(null);
    }
  };

  const label = (o: Offer) =>
    o.period === 'lifetime' ? `Para siempre · ${o.price}` : o.period === 'monthly' ? `Mensual · ${o.price}` : o.period === 'yearly' ? `Anual · ${o.price}` : `${o.title} · ${o.price}`;
  const detail = (o: Offer) =>
    o.period === 'lifetime'
      ? `Un solo pago de ${o.price}. Sin suscripción.`
      : o.period === 'other'
        ? o.price
        : `${o.trialDays ? `${o.trialDays} días gratis, después ` : ''}${o.price} ${o.period === 'yearly' ? 'al año' : 'al mes'}, renovación automática`;
  const hasSub = offers.some((o) => o.period === 'monthly' || o.period === 'yearly');

  return (
    <ScrollView contentContainerStyle={{ padding: 20 }}>
      {reason && REASONS[reason] ? <Text style={{ color: colors.warn, fontWeight: '600', marginBottom: 10 }}>{REASONS[reason]}</Text> : null}
      <Text style={s.h1}>Organiza todas tus tandas ⭐</Text>
      <Text style={[s.muted, { marginTop: 6, marginBottom: 16 }]}>Un solo atraso que cobras a tiempo ya pagó la app.</Text>
      <Card style={{ marginBottom: 16 }}>
        {Object.values(PRO_FEATURES).map((f) => (
          <View key={f} style={[s.row, { marginVertical: 5 }]}>
            <Text style={{ color: colors.ok, fontWeight: '800', marginRight: 8 }}>✓</Text>
            <Text style={{ color: colors.ink, fontSize: 15, flex: 1 }}>{f}</Text>
          </View>
        ))}
      </Card>
      {loading ? (
        <Text style={s.muted}>Cargando precios…</Text>
      ) : offers.length ? (
        offers.map((o) => (
          <View key={o.id} style={{ marginBottom: 12 }}>
            <Button testID={`buy-${o.period}`} title={label(o)} kind={o.period === 'lifetime' ? 'primary' : 'secondary'} loading={buying === o.id} onPress={() => purchase(o)} />
            <Text style={[s.muted, { fontSize: 12, marginTop: 4, textAlign: 'center' }]}>{detail(o)}</Text>
          </View>
        ))
      ) : (
        <Text testID="no-offers" style={s.muted}>
          Pro estará disponible pronto. Precio previsto: {usd(PRICING.monthlyUSD)} USD al mes o {usd(PRICING.lifetimeUSD)} USD una sola vez.
        </Text>
      )}
      <Text style={[s.muted, { fontSize: 12, marginTop: 10 }]}>
        {hasSub
          ? `${offers.some((o) => o.trialDays) ? 'Si cancelas antes de que termine la prueba gratis, no se cobra nada. ' : ''}La suscripción mensual se renueva sola hasta que la canceles en Google Play › Pagos y suscripciones. `
          : ''}
        El pago único no se renueva. Los precios se muestran en tu moneda local. Tus datos siguen en tu teléfono aunque no tengas Pro.
      </Text>
      <Button
        title="Restaurar compras"
        kind="ghost"
        onPress={async () => {
          try {
            const ok = await restore();
            setPro(ok);
            Alert.alert(ok ? '¡Listo!' : 'Sin compras', ok ? 'Tu Pro está activo.' : 'No encontramos una compra de Pro en esta cuenta de Google.');
          } catch (e) {
            Alert.alert('No se pudo restaurar', 'Revisa tu conexión e inténtalo de nuevo.');
          }
        }}
      />
      {hasSub ? <Button title="Gestionar suscripción" kind="ghost" onPress={() => Linking.openURL(MANAGE_URL)} /> : null}
      <Button title="Política de privacidad" kind="ghost" onPress={() => Linking.openURL(PRIVACY_URL)} />
    </ScrollView>
  );
}
