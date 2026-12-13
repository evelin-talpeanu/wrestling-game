import type { RoadAgentNote, Segment, Title, Wrestler } from '@/types/game';
import { validateSides } from './sidesEngine';
import { validateTitleCard, validateTitleSegment } from './titleEngine';

export const DURATION_LIMITS = { min: 1, max: 60 } as const;

/** Perechi de Road Agent Notes care se contrazic: alegerea uneia o înlocuiește pe cealaltă. */
const EXCLUSIVE_NOTES: readonly (readonly [RoadAgentNote, RoadAgentNote])[] = [
  ['CleanFinish', 'DirtyFinish'],
  ['CallInRing', 'Scripted'],
];

/** Comută o notă; dacă are o pereche exclusivă, o scoate pe aceea. Returnează un array nou. */
export function toggleRoadAgentNote(notes: readonly RoadAgentNote[], note: RoadAgentNote): RoadAgentNote[] {
  if (notes.includes(note)) return notes.filter((n) => n !== note);
  const opposite = EXCLUSIVE_NOTES.flatMap(([a, b]) => (a === note ? [b] : b === note ? [a] : []));
  return [...notes.filter((n) => !opposite.includes(n)), note];
}

/** Erorile care împiedică simularea unui segment (listă goală = valid). */
export function validateSegment(
  segment: Segment,
  wrestlers: readonly Wrestler[],
  titles: readonly Title[] = [],
  signed?: ReadonlySet<string>,
): string[] {
  const errors: string[] = [];
  // Cel care intervine trebuie să fie la fel de disponibil ca participanții.
  const ids = segment.runInId !== undefined ? [...segment.participantIds, segment.runInId] : segment.participantIds;

  if (ids.some((id) => !wrestlers.some((w) => w.id === id))) {
    errors.push('Unknown wrestler in segment.');
  }
  // Doar wrestlerii cu contract la promoție pot fi programați (dacă lista e dată).
  if (signed) {
    for (const id of ids) {
      const w = wrestlers.find((x) => x.id === id);
      if (w && !signed.has(id)) errors.push(`${w.name} is not under contract.`);
    }
  }
  // Un wrestler accidentat nu poate fi programat (nici în angle-uri).
  for (const id of ids) {
    const w = wrestlers.find((x) => x.id === id);
    if (w?.injury) errors.push(`${w.name} is injured (${w.injury.weeksLeft} wk left).`);
  }
  if (new Set(ids).size !== ids.length) {
    errors.push('A wrestler is listed twice.');
  }

  if (segment.type === 'Match') {
    if (ids.length < 2) errors.push('A match needs at least 2 wrestlers.');
    if (segment.winnerId === undefined) errors.push('Pick a winner.');
    else if (!ids.includes(segment.winnerId)) errors.push('The winner must be in the match.');
  } else if (ids.length < 1) {
    errors.push('An angle needs at least 1 wrestler.');
  }

  const d = segment.durationMinutes;
  if (!Number.isInteger(d) || d < DURATION_LIMITS.min || d > DURATION_LIMITS.max) {
    errors.push(`Duration must be ${DURATION_LIMITS.min}-${DURATION_LIMITS.max} minutes.`);
  }
  return [...errors, ...validateSides(segment), ...validateTitleSegment(segment, titles, wrestlers)];
}

/** Erorile pentru tot cardul, indexate după id-ul segmentului. */
export function validateCard(
  segments: readonly Segment[],
  wrestlers: readonly Wrestler[],
  titles: readonly Title[] = [],
  signed?: ReadonlySet<string>,
): { cardErrors: string[]; segmentErrors: Record<string, string[]> } {
  const cardErrors = [
    ...(segments.length === 0 ? ['Add at least one segment.'] : []),
    ...validateTitleCard(segments, titles),
  ];
  const segmentErrors: Record<string, string[]> = {};
  for (const s of segments) {
    const errs = validateSegment(s, wrestlers, titles, signed);
    if (errs.length > 0) segmentErrors[s.id] = errs;
  }
  return { cardErrors, segmentErrors };
}

export function isCardValid(
  segments: readonly Segment[],
  wrestlers: readonly Wrestler[],
  titles: readonly Title[] = [],
  signed?: ReadonlySet<string>,
): boolean {
  const { cardErrors, segmentErrors } = validateCard(segments, wrestlers, titles, signed);
  return cardErrors.length === 0 && Object.keys(segmentErrors).length === 0;
}
