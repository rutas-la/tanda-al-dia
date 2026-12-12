import { Href, router } from 'expo-router';
import { canAddTanda, hasFeature, Feature } from '../domain/plan';

/** New tanda, or the paywall when the free plan already has its active tanda. */
export function newTanda(activeCount: number, isPro: boolean): void {
  if (canAddTanda(activeCount, isPro)) router.push('/tanda/new');
  else router.push({ pathname: '/paywall', params: { reason: 'tandas' } });
}

/** Runs `go` for Pro features, or opens the paywall explaining why. */
export function withPro(feature: Feature, isPro: boolean, go: () => void): void {
  if (hasFeature(feature, isPro)) go();
  else router.push({ pathname: '/paywall', params: { reason: feature } });
}

/** Back when there is somewhere to go back to (a deep link may open a screen alone), else `fallback`. */
export function goBack(fallback: Href = '/'): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
