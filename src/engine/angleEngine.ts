import type { Segment, Wrestler } from '@/types/game';
import type { Rng, SegmentResult, SimulationContext } from '@/types/simulation';
import { average, clampRating, resolveParticipants, variance } from './utils';

/** Constantele din CLAUDE.md §6.2. */
export const ANGLE = {
  micWeight: 0.4,
  charismaWeight: 0.3,
  starQualityWeight: 0.15,
  popularityWeight: 0.15,
  /** Ponderea celui mai bun vorbitor când segmentul are mai mulți participanți. */
  bestSpeakerWeight: 0.7,
  varianceRange: 3,
} as const;

/** Scorul de promo al unui singur wrestler (nerotunjit). */
export function promoScore(w: Wrestler): number {
  return (
    w.entertainment.mic * ANGLE.micWeight +
    w.entertainment.charisma * ANGLE.charismaWeight +
    w.entertainment.starQuality * ANGLE.starQualityWeight +
    w.popularity * ANGLE.popularityWeight
  );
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

  const scored = participants
    .map((w) => ({ wrestler: w, score: promoScore(w) }))
    .toSorted((a, b) => b.score - a.score);
  const [best, ...rest] = scored;
  if (!best) return { rating: 0, notes: [] };

  const base =
    rest.length === 0
      ? best.score
      : best.score * ANGLE.bestSpeakerWeight + average(rest.map((r) => r.score)) * (1 - ANGLE.bestSpeakerWeight);

  const notes = rest.length === 0 ? [] : [`${best.wrestler.name} led the segment.`];
  const rating = clampRating(base + variance(rng, ANGLE.varianceRange));
  return { rating, notes };
}
