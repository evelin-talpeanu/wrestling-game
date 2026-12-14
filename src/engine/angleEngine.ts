import type { Alignment, AngleType, Feud, Segment, Show, Wrestler } from '@/types/game';
import type { Rng, SegmentResult, SimulationContext } from '@/types/simulation';
import { activeFeudOf, createFeud } from './feudEngine';
import { average, clampRating, resolveParticipants, variance } from './utils';
import { ANGLE, ANGLE_OUTCOMES, ANGLE_WEIGHTS } from './balance';
import { skillsOf } from './skillEngine';

export { ANGLE } from './balance';

/** Scorul unui singur wrestler într-un angle de tipul dat (nerotunjit). Promo = formula din §6.2. */
export function promoScore(w: Wrestler, type: AngleType = 'Promo'): number {
  const weights = ANGLE_WEIGHTS[type];
  return (
    w.entertainment.mic * weights.mic +
    w.entertainment.charisma * weights.charisma +
    w.entertainment.starQuality * weights.starQuality +
    w.popularity * weights.popularity +
    w.inRing.brawling * weights.brawling +
    (weights.acting > 0 ? skillsOf(w).acting * weights.acting : 0)
  );
}

export const ANGLE_TYPE_LABELS: Record<AngleType, string> = {
  Promo: 'Promo',
  Interview: 'Interview',
  Brawl: 'Brawl',
  Attack: 'Sneak Attack',
  Challenge: 'Challenge',
  Turn: 'Turn',
};

/** Skill-urile care contează la fiecare tip, pentru Booker. */
export const ANGLE_TYPE_HINTS: Record<AngleType, string> = {
  Promo: 'mic · charisma',
  Interview: 'charisma · mic · acting',
  Brawl: 'brawling · charisma · winner gains momentum',
  Attack: 'brawling · charisma · winner gains momentum',
  Challenge: 'mic · starts a feud between 2',
  Turn: 'charisma · acting · flips Face / Heel',
};

/** Ce tipuri de angle au un câștigător (cine iese deasupra). */
export function angleHasWinner(type: AngleType | undefined): boolean {
  return type === 'Brawl' || type === 'Attack' || type === 'Challenge';
}

/** Alinierea după un turn: Face → Heel, Heel → Face, Tweener → Heel. */
export function turnedAlignment(alignment: Alignment): Alignment {
  return alignment === 'Heel' ? 'Face' : 'Heel';
}

/**
 * Simulează un angle / promo.
 * - Un singur participant: scorul lui.
 * - Mai mulți: media ponderată cu cel mai bun vorbitor
 *   (best * 0.7 + media celorlalți * 0.3).
 */
export function simulateAngle(segment: Segment, ctx: SimulationContext, rng: Rng = Math.random): SegmentResult {
  const participants = resolveParticipants(segment.participantIds, ctx.wrestlers);
  if (participants.length === 0) {
    return { rating: 0, notes: ['Nobody was booked in this segment.'] };
  }

  const type = segment.angleType ?? 'Promo';
  const scored = participants
    .map((w) => ({ wrestler: w, score: promoScore(w, type) }))
    .toSorted((a, b) => b.score - a.score);
  const [best, ...rest] = scored;
  if (!best) return { rating: 0, notes: [] };

  const base =
    rest.length === 0
      ? best.score
      : best.score * ANGLE.bestSpeakerWeight + average(rest.map((r) => r.score)) * (1 - ANGLE.bestSpeakerWeight);

  const notes = rest.length === 0 ? [] : [`${best.wrestler.name} led the segment.`];
  const nameOf = (id: string | undefined) => participants.find((w) => w.id === id)?.name;
  const winner = angleHasWinner(type) ? nameOf(segment.angleWinnerId) : undefined;
  if (winner) notes.push(`${winner} came out on top.`);
  const turned = type === 'Turn' ? participants.find((w) => w.id === segment.turnId) : undefined;
  if (turned) notes.push(`${turned.name} turned ${turnedAlignment(turned.alignment).toLowerCase()}!`);
  const rating = clampRating(base + variance(rng, ANGLE.varianceRange));
  return { rating, notes };
}

/**
 * Efectele de după show ale angle-urilor (Faza 10), în ordinea de pe card:
 * - Turn: wrestlerul ales își schimbă alinierea (`turnedAlignment`).
 * - Challenge cu exact 2 participanți, niciunul într-un feud activ: pornește un feud între ei, cu heat `30`.
 * Funcție pură: întoarce wrestlerii și feud-urile noi, plus feud-urile pornite.
 */
export function applyAngleOutcomes(
  show: Show,
  wrestlers: readonly Wrestler[],
  feuds: readonly Feud[],
): { wrestlers: Wrestler[]; feuds: Feud[]; started: Feud[] } {
  let nextWrestlers = [...wrestlers];
  let nextFeuds = [...feuds];
  const started: Feud[] = [];
  for (const segment of show.segments) {
    if (segment.type !== 'Angle' || segment.rating === undefined) continue;
    if (segment.angleType === 'Turn' && segment.turnId !== undefined && segment.participantIds.includes(segment.turnId)) {
      const id = segment.turnId;
      nextWrestlers = nextWrestlers.map((w) => (w.id === id ? { ...w, alignment: turnedAlignment(w.alignment) } : w));
    }
    const [a, b] = segment.participantIds;
    if (
      segment.angleType === 'Challenge' &&
      segment.participantIds.length === 2 &&
      a !== undefined &&
      b !== undefined &&
      !activeFeudOf(a, nextFeuds) &&
      !activeFeudOf(b, nextFeuds)
    ) {
      const feud = { ...createFeud(`feud-${show.id}-${segment.id}`, show.promotionId, [a, b], show.week), heat: ANGLE_OUTCOMES.challengeFeudHeat };
      nextFeuds = [...nextFeuds, feud];
      started.push(feud);
    }
  }
  return { wrestlers: nextWrestlers, feuds: nextFeuds, started };
}