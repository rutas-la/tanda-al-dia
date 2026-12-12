import { Alert, Linking } from 'react-native';
import { normalizePhone, smsUrl, whatsappUrl } from '../domain/reminders';

/** Opens WhatsApp with the text ready. Without a valid phone, WhatsApp asks for the chat or group. */
export async function openWhatsApp(phone: string | null | undefined, countryCode: string, text: string): Promise<boolean> {
  try {
    await Linking.openURL(whatsappUrl(normalizePhone(phone, countryCode), text));
    return true;
  } catch {
    Alert.alert('No se pudo abrir WhatsApp', '¿Está instalado en este teléfono?');
    return false;
  }
}

export async function openSms(phone: string | null | undefined, countryCode: string, text: string): Promise<void> {
  const p = normalizePhone(phone, countryCode);
  try {
    await Linking.openURL(smsUrl(p ? `+${p}` : null, text));
  } catch {
    Alert.alert('No se pudo abrir los mensajes');
  }
}
