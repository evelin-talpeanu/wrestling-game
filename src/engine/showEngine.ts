import type { Segment, Show } from '@/types/game';
import type { Rng, SegmentResult, SimulationContext } from '@/types/simulation';
import { simulateAngle } from './angleEngine';
import { simulateMatch } from './matchEngine';
import { titleMatchModifier } from './titleEngine';
import { average, clampRating } from './utils';

/** Ponderile din CLAUDE.md §6.3. */
export const SHOW = {
  mainEvent: 0.55,
  coMainEvent: 0.2,
  undercard: 0.25,
  twoSegmentMain: 0.7,
  twoSegmentCoMain: 0.3,
} as const;

/**
 * Nota finală a show-ului din notele segmentelor, în ordinea de pe card.
 * Ultimul = Main Event, penultimul = Co-Main Event, restul = Undercard.
 */
export function calculateShowRating(segmentRatings: readonly number[]): number {
  const n = segmentRatings.length;
  const mainEvent = segmentRatings[n - 1];
  const coMainEvent = segmentRatings[n - 2];

  if (mainEvent === undefined) return 0;
  if (coMainEvent === undefined) return clampRating(mainEvent);
  if (n === 2) {
    return clampRating(mainEvent * SHOW.twoSegmentMain + coMainEvent * SHOW.twoSegmentCoMain);
  }
  const undercard = average(segmentRatings.slice(0, n - 2));
  return clampRating(mainEvent * SHOW.mainEvent + coMainEvent * SHOW.coMainEvent + undercard * SHOW.undercard);
}

export function simulateSegment(segment: Segment, ctx: SimulationContext, rng: Rng = Math.random): SegmentResult {
  if (segment.type !== 'Match') return simulateAngle(segment, ctx, rng);

  const result = simulateMatch(segment, ctx, rng);
  const title = ctx.titles?.find((t) => t.id === segment.titleId);
  if (!title) return result;

  // Meci cu titlu în joc: bonus/penalizare după prestigiul titlului (vezi titleEngine).
  const modifier = titleMatchModifier(title);
  const shown = Math.round(modifier);
  return {
    rating: clampRating(result.rating + modifier),
    notes: [...result.notes, `The ${title.name} was on the line (${shown >= 0 ? '+' : ''}${shown}).`],
  };
}

/**
 * Rulează un show complet. Returnează un Show NOU cu `rating` și `notes` pe fiecare segment
 * și `overallRating` calculat. Nu aplică progresie și nu calculează finanțe (Faza 3).
 */
export function runShow(show: Show, ctx: SimulationContext, rng: Rng = Math.random): Show {
  const segments = show.segments.map((segment) => {
    const result = simulateSegment(segment, ctx, rng);
    return { ...segment, rating: result.rating, notes: result.notes };
  });
  return {
    ...show,
    segments,
    overallRating: calculateShowRating(segments.map((s) => s.rating)),
  };
}
