import { estimate, estimateText, type ScoutedAttr } from '@/engine/scoutingEngine';
import type { WrestlingStyle } from '@/lib/roster';
import { selectKnowledge, useGameStore } from '@/store/gameStore';
import type { Wrestler } from '@/types/game';

export const STYLE_ATTR: Record<WrestlingStyle, ScoutedAttr> = { Brawler: 'brawling', Technician: 'technical', 'High-Flyer': 'aerial' };

/** Faza W6: o valoare scurtă, „(72)” sau „(60–75)” sau „(?)”, după cât știe jucătorul. */
export function ScoutedValue({ wrestler, attr }: { wrestler: Wrestler; attr: ScoutedAttr }) {
  const knowledge = useGameStore((s) => selectKnowledge(s, wrestler.id));
  const e = estimate(wrestler, attr, knowledge);
  return <span className={e.kind === 'exact' ? 'text-muted-foreground tabular-nums' : 'tabular-nums text-sky-300'}>({estimateText(e)})</span>;
}
