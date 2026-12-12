import { Platform } from 'react-native';
import Purchases, { PurchasesPackage } from 'react-native-purchases';
import { PRICING } from '../domain/plan';

const androidKey = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
const iosKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;

export const billingEnabled = Boolean(Platform.OS === 'android' ? androidKey : Platform.OS === 'ios' ? iosKey : false);

let configured = false;

export function initBilling(): void {
  if (!billingEnabled || configured) return;
  Purchases.configure({ apiKey: (Platform.OS === 'android' ? androidKey : iosKey)! });
  configured = true;
}

/** true/false as Google Play says, or null when it could not be checked (offline, error). */
export async function isProActive(): Promise<boolean | null> {
  if (!billingEnabled) return false;
  initBilling();
  try {
    const info = await Purchases.getCustomerInfo();
    return Boolean(info.entitlements.active[PRICING.entitlement]);
  } catch {
    return null;
  }
}

export interface Offer {
  id: string;
  title: string;
  price: string;
  period: 'monthly' | 'yearly' | 'lifetime' | 'other';
  amount: number;
  trialDays: number | null;
  pkg: PurchasesPackage;
}

export async function loadOffers(): Promise<Offer[]> {
  if (!billingEnabled) return [];
  initBilling();
  const offerings = await Purchases.getOfferings();
  const pkgs = offerings.current?.availablePackages ?? [];
  return pkgs.map((p) => ({
    id: p.identifier,
    title: p.product.title,
    price: p.product.priceString,
    period: p.packageType === 'MONTHLY' ? 'monthly' : p.packageType === 'ANNUAL' ? 'yearly' : p.packageType === 'LIFETIME' ? 'lifetime' : 'other',
    amount: p.product.price,
    trialDays: trialDays(p),
    pkg: p,
  }));
}

export async function buy(offer: Offer): Promise<boolean> {
  const { customerInfo } = await Purchases.purchasePackage(offer.pkg);
  return Boolean(customerInfo.entitlements.active[PRICING.entitlement]);
}

export async function restore(): Promise<boolean> {
  if (!billingEnabled) return false;
  initBilling();
  const info = await Purchases.restorePurchases();
  return Boolean(info.entitlements.active[PRICING.entitlement]);
}

export function onProChange(cb: (pro: boolean) => void): () => void {
  if (!billingEnabled) return () => {};
  initBilling();
  const listener = (info: { entitlements: { active: Record<string, unknown> } }) => cb(Boolean(info.entitlements.active[PRICING.entitlement]));
  Purchases.addCustomerInfoUpdateListener(listener as never);
  return () => Purchases.removeCustomerInfoUpdateListener(listener as never);
}

function trialDays(p: PurchasesPackage): number | null {
  const opt = (p.product as unknown as { defaultOption?: { freePhase?: { billingPeriod?: { unit?: string; value?: number } } } }).defaultOption;
  const bp = opt?.freePhase?.billingPeriod;
  if (!bp?.value) return null;
  return bp.unit === 'WEEK' ? bp.value * 7 : bp.unit === 'MONTH' ? bp.value * 30 : bp.value;
}
