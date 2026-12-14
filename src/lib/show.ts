import type { Show } from '@/types/game';

/** Profitul unui show: venit - salariile săptămânii. */
export function showProfit(show: Show): number {
  return (show.revenue ?? 0) - showCosts(show);
}

/** Toate costurile unui show: salariile plus producția și chiria sălii (Faza 16). */
export function showCosts(show: Show): number {
  return (show.expenses ?? 0) + (show.finance ? show.finance.production + show.finance.venueRent : 0);
}
