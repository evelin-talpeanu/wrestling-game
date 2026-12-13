import type { Show } from '@/types/game';

/** Profitul unui show: venit - salariile săptămânii. */
export function showProfit(show: Show): number {
  return (show.revenue ?? 0) - (show.expenses ?? 0);
}
