import type { Feud, Segment, Show, Wrestler } from '@/types/game';
import { isActive } from './feudEngine';
import { sidesOf } from './sidesEngine';
import { CROWD } from './balance';

export { CROWD } from './balance';

/**
 * Dinamica Face vs Heel. Într-un meci: un Face și un Heel pe laturi diferite → `+2`;
 * toate laturile de aceeași aliniere (toți Face sau toți Heel) → `-2`. Într-un angle: un Face și un Heel → `+2`.
 * Tweenerii nu contează. Returnează modificatorul și nota (dacă există).
 */
export function alignmentModifier(segment: Segment, wrestlers: readonly Wrestler[]): { modifier: number; note?: string } {
  const alignmentOf = (id: string) => wrestlers.find((w) => w.id === id)?.alignment;
  if (segment.type === 'Angle') {
    const all = segment.participantIds.map(alignmentOf);
    return all.includes('Face') && all.includes('Heel')
      ? { modifier: CROWD.faceHeelBonus, note: 'Classic face vs heel dynamic.' }
      : { modifier: 0 };
  }
  const sides = sidesOf(segment).map((side) => new Set(side.map(alignmentOf)));
  if (sides.length < 2) return { modifier: 0 };
  const faceSide = sides.findIndex((s) => s.has('Face'));
  const heelSide = sides.findIndex((s, i) => s.has('Heel') && i !== faceSide);
  if (faceSide >= 0 && heelSide >= 0) return { modifier: CROWD.faceHeelBonus, note: 'Classic face vs heel dynamic.' };
  const everyone = sides.flatMap((s) => [...s]);
  const onlyFaces = everyone.every((a) => a === 'Face');
  const onlyHeels = everyone.every((a) => a === 'Heel');
  if (onlyFaces || onlyHeels) {
    return {
      modifier: -CROWD.sameAlignmentPenalty,
      note: `${onlyFaces ? 'Face vs face' : 'Heel vs heel'}: the crowd didn't know who to cheer for.`,
    };
  }
  return { modifier: 0 };
}

/** Perechile de adversari dintr-un meci (wrestleri de pe laturi diferite), ca chei „a|b” sortate. */
function opposingPairs(segment: Segment): string[] {
  const sides = sidesOf(segment);
  const pairs: string[] = [];
  sides.forEach((side, i) => {
    for (const other of sides.slice(i + 1)) {
      for (const a of side) for (const b of other) pairs.push([a, b].toSorted().join('|'));
    }
  });
  return pairs;
}

/**
 * Burnout: de câte ori s-a mai văzut cea mai repetată pereche de adversari a meciului în show-urile promoției
 * din ultimele `CROWD.burnoutWeeks` săptămâni. Rivalii dintr-un feud activ sunt scutiți (feud-ul are nevoie de revanșe).
 * Penalizarea = `repeats × 3`, cel mult `9`.
 */
export function burnoutPenalty(
  segment: Segment,
  show: Pick<Show, 'week' | 'promotionId'>,
  recentShows: readonly Show[],
  feuds: readonly Feud[] = [],
): { penalty: number; repeats: number } {
  if (segment.type !== 'Match') return { penalty: 0, repeats: 0 };
  const rivals = new Set(feuds.filter((f) => isActive(f)).map((f) => f.wrestlerIds.toSorted().join('|')));
  const pairs = opposingPairs(segment).filter((p) => !rivals.has(p));
  if (pairs.length === 0) return { penalty: 0, repeats: 0 };

  const earlier = recentShows
    .filter((s) => s.promotionId === show.promotionId && s.week < show.week && s.week >= show.week - CROWD.burnoutWeeks)
    .flatMap((s) => s.segments.filter((x) => x.type === 'Match'));
  const repeats = Math.max(
    ...pairs.map((pair) => earlier.filter((m) => opposingPairs(m).includes(pair)).length),
  );
  return { penalty: Math.min(CROWD.burnoutMax, repeats * CROWD.burnoutPerRepeat), repeats };
}

/** Modificatorul de crowd heat pentru segmentul următor: `(heat - 50) / 10`, limitat la ±3. */
export function crowdHeatModifier(heat: number): number {
  const raw = (heat - 50) / CROWD.heatDivisor;
  return Math.max(-CROWD.heatMaxModifier, Math.min(CROWD.heatMaxModifier, raw));
}

/** Heat-ul după un segment: se apropie de nota lui cu `30%` din diferență. */
export function nextCrowdHeat(heat: number, segmentRating: number): number {
  return Math.max(0, Math.min(100, heat + (segmentRating - heat) * CROWD.heatFollow));
}
