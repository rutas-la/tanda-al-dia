// The web build is only a public demo: no purchases, and every Pro screen is unlocked so it can be shown.
import type { Offer } from './billing';

export const billingEnabled = false;
export function initBilling(): void {}
export async function isProActive(): Promise<boolean | null> {
  return true;
}
export async function loadOffers(): Promise<Offer[]> {
  return [];
}
export async function buy(): Promise<boolean> {
  return false;
}
export async function restore(): Promise<boolean> {
  return false;
}
export function onProChange(): () => void {
  return () => {};
}
export type { Offer };
