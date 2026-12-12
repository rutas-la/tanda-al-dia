export const FREE_ACTIVE_TANDAS = 1;

export const PRICING = {
  monthlyUSD: 1.99,
  lifetimeUSD: 9.99,
  entitlement: 'pro',
  productIds: { monthly: 'tanda_pro_mensual', lifetime: 'tanda_pro_vitalicio' },
  packageName: 'com.rutasla.tandaaldia',
} as const;

export const PRIVACY_URL = 'https://rutas-la.github.io/politicas/tanda-al-dia/privacidad.html';

export type Feature = 'unlimited_tandas' | 'bulk_reminders' | 'reports' | 'history';

export const PRO_FEATURES: Record<Feature, string> = {
  unlimited_tandas: 'Tandas activas ilimitadas (familia, trabajo, amigas…)',
  bulk_reminders: 'Recordar a todos los atrasados en serie',
  reports: 'Estado de cuenta de la tanda en PDF y Excel (CSV)',
  history: 'Historial de cumplimiento de cada participante en todas tus tandas',
};

/** Finished or closed tandas do not count. */
export function canAddTanda(activeCount: number, isPro: boolean): boolean {
  return isPro || activeCount < FREE_ACTIVE_TANDAS;
}

export function hasFeature(feature: Feature, isPro: boolean): boolean {
  return isPro || !(feature in PRO_FEATURES);
}
