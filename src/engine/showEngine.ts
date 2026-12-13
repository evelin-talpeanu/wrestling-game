import type { Segment, Show } from '@/types/game';
import type { Rng, SegmentResult, SimulationContext } from '@/types/simulation';
import { simulateAngle } from './angleEngine';
import { feudForSegment, feudModifier } from './feudEngine';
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

function signed(n: number): string {
  const shown = Math.round(n);
  return `${shown >= 0 ? '+' : ''}${shown}`;
}

export function simulateSegment(segment: Segment, ctx: SimulationContext, rng: Rng = Math.random): SegmentResult {
  const result = segment.type === 'Match' ? simulateMatch(segment, ctx, rng) : simulateAngle(segment, ctx, rng);
  let rating = result.rating;
  const notes = [...result.notes];

  // Meci cu titlu în joc: bonus/penalizare după prestigiul titlului (vezi titleEngine).
  const title = segment.type === 'Match' ? ctx.titles?.find((t) => t.id === segment.titleId) : undefined;
  if (title) {
    const modifier = titleMatchModifier(title);
    rating += modifier;
    notes.push(`The ${title.name} was on the line (${signed(modifier)}).`);
  }

  // Rivalii dintr-un feud activ: bonus după heat (meciuri și angle-uri, vezi feudEngine).
  const feud = ctx.feuds ? feudForSegment(segment, ctx.feuds) : undefined;
  if (feud && feud.heat > 0) {
    const modifier = feudModifier(feud);
    rating += modifier;
    notes.push(`The crowd was invested in the feud (${signed(modifier)}).`);
  }

  return { rating: clampRating(rating), notes };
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
