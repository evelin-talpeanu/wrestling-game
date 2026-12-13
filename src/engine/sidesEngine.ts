import type { MatchAim, MatchFinish, MatchType, Segment, Stipulation } from '@/types/game';
import { SHORT_AND_SWEET_MAX_MINUTES } from './balance';

/** Câți wrestleri poate avea o latură (un wrestler singur sau o echipă). */
export const MAX_SIDE_SIZE = 3;
/** Câte laturi poate avea un meci. */
export const MAX_SIDES = 8;

/** Laturile unui meci: `sides` dacă există, altfel fiecare participant e propria latură. Angle-urile n-au laturi. */
export function sidesOf(segment: Segment): string[][] {
  if (segment.type !== 'Match') return [];
  return segment.sides ?? segment.participantIds.map((id) => [id]);
}

/** Meci cu echipe = măcar o latură are mai mulți wrestleri. */
export function hasTeams(segment: Segment): boolean {
  return sidesOf(segment).some((side) => side.length > 1);
}

/** Tipul meciului, după numărul și mărimea laturilor. */
export function matchTypeOf(sides: readonly (readonly string[])[]): MatchType {
  const sizes = sides.map((s) => s.length);
  const solo = sizes.every((n) => n === 1);
  if (solo) {
    if (sides.length <= 2) return 'Singles';
    if (sides.length === 3) return 'TripleThreat';
    if (sides.length === 4) return 'FatalFourWay';
    return 'MultiMan';
  }
  if (sizes.some((n) => n !== sizes[0])) return 'Handicap';
  if (sides.length > 2) return 'MultiTeamTag';
  return sizes[0] === 2 ? 'Tag' : 'SixManTag';
}

export const MATCH_TYPE_LABELS: Record<MatchType, string> = {
  Singles: 'Singles',
  TripleThreat: 'Triple Threat',
  FatalFourWay: 'Fatal 4-Way',
  MultiMan: 'Multi-Man',
  Tag: 'Tag Team',
  SixManTag: '6-Man Tag',
  MultiTeamTag: 'Multi-Team Tag',
  Handicap: 'Handicap',
};

export const FINISH_LABELS: Record<MatchFinish, string> = {
  Pinfall: 'Pinfall',
  Submission: 'Submission',
  DQ: 'Disqualification',
  CountOut: 'Count-out',
};

export const STIPULATION_LABELS: Record<Stipulation, string> = {
  Cage: 'Steel Cage match',
  Ladder: 'Ladder match',
  NoDQ: 'No DQ match',
  Hardcore: 'Hardcore match',
  SubmissionMatch: 'Submission Match',
};

export const AIM_LABELS: Record<MatchAim, string> = {
  StealTheShow: 'Steal the Show',
  Protect: 'Protect',
  Story: 'Tell a Story',
  ShortAndSweet: 'Short and Sweet',
};

/** Explicația scurtă a fiecărui obiectiv, pentru Booker. */
export const AIM_HINTS: Record<MatchAim, string> = {
  StealTheShow: '+4 rating · +10 fatigue · more injury risk',
  Protect: '-3 rating · half fatigue · loser keeps momentum',
  Story: '±2 rating (12+ min, psychology 65+) · loser loses less momentum',
  ShortAndSweet: '+2 rating · half fatigue · max 8 min',
};

export function finishOf(segment: Segment): MatchFinish {
  return segment.finish ?? 'Pinfall';
}

/** DQ și count-out: câștigătorul nu câștigă „curat”; titlurile nu își schimbă deținătorul. */
export function isNonFinish(segment: Segment): boolean {
  const f = finishOf(segment);
  return f === 'DQ' || f === 'CountOut';
}

/** Câștigătorii: toată latura celui care câștigă căderea (`winnerId`). Fără câștigător → listă goală. */
export function winnerIdsOf(segment: Segment): string[] {
  const { winnerId } = segment;
  if (winnerId === undefined) return [];
  return sidesOf(segment).find((side) => side.includes(winnerId)) ?? [winnerId];
}

/** Formatele de meci din Booker: mărimea fiecărei laturi. */
export const MATCH_PRESETS: readonly { type: MatchType; shape: readonly number[] }[] = [
  { type: 'Singles', shape: [1, 1] },
  { type: 'TripleThreat', shape: [1, 1, 1] },
  { type: 'FatalFourWay', shape: [1, 1, 1, 1] },
  { type: 'Tag', shape: [2, 2] },
  { type: 'SixManTag', shape: [3, 3] },
  { type: 'Handicap', shape: [1, 2] },
];

/**
 * Reîmparte participanții în laturile unui format, în ordine (surplusul se scoate).
 * Formatele cu un wrestler pe latură nu păstrează laturi goale; cele cu echipe păstrează locuri goale de completat.
 */
export function reshapeSides(ids: readonly string[], shape: readonly number[]): string[][] {
  const solo = shape.every((n) => n === 1);
  let next = 0;
  const sides = shape.map((size) => {
    const side = ids.slice(next, next + size);
    next += size;
    return side;
  });
  return solo ? sides.filter((s) => s.length > 0) : sides;
}

/** Erorile legate de laturi și de final (listă goală = valid). */
export function validateSides(segment: Segment): string[] {
  if (segment.type !== 'Match') {
    const errors: string[] = [];
    if (segment.sides !== undefined) errors.push('Only matches have sides.');
    if (segment.finish !== undefined) errors.push('Only matches have a finish.');
    if (segment.stipulation !== undefined) errors.push('Only matches have a stipulation.');
    if (segment.aim !== undefined) errors.push('Only matches have an aim.');
    if (segment.runInId !== undefined) errors.push('Only matches have a run-in.');
    const type = segment.angleType ?? 'Promo';
    if (segment.angleWinnerId !== undefined) {
      if (type !== 'Brawl' && type !== 'Attack' && type !== 'Challenge') errors.push('Only a brawl, attack or challenge has a winner.');
      else if (!segment.participantIds.includes(segment.angleWinnerId)) errors.push('The winner must be in the segment.');
    }
    if (type === 'Turn' && (segment.turnId === undefined || !segment.participantIds.includes(segment.turnId))) {
      errors.push('Pick who turns.');
    }
    if (type !== 'Turn' && segment.turnId !== undefined) errors.push('Only a Turn angle has someone who turns.');
    if (type === 'Challenge' && segment.participantIds.length !== 2) errors.push('A challenge is between exactly 2 wrestlers.');
    return errors;
  }
  const errors: string[] = [];
  if (segment.angleType !== undefined || segment.angleWinnerId !== undefined || segment.turnId !== undefined) {
    errors.push('Only angles have an angle type.');
  }
  if (segment.runInId !== undefined && segment.participantIds.includes(segment.runInId)) {
    errors.push('The run-in must come from outside the match.');
  }
  if (segment.aim === 'ShortAndSweet' && segment.durationMinutes > SHORT_AND_SWEET_MAX_MINUTES) {
    errors.push(`Short and Sweet lasts at most ${SHORT_AND_SWEET_MAX_MINUTES} minutes.`);
  }
  const sides = sidesOf(segment);
  if (segment.sides !== undefined) {
    // Cu sub 2 wrestleri, eroarea de participanți din validateSegment spune deja ce lipsește.
    if (sides.length < 2 && segment.participantIds.length >= 2) errors.push('A match needs at least 2 sides.');
    if (sides.length > MAX_SIDES) errors.push(`A match can have at most ${MAX_SIDES} sides.`);
    if (sides.some((s) => s.length < 1 || s.length > MAX_SIDE_SIZE)) {
      errors.push(`Each side needs 1-${MAX_SIDE_SIZE} wrestlers.`);
    }
    const flat = sides.flat();
    if (flat.length !== segment.participantIds.length || flat.some((id, i) => segment.participantIds[i] !== id)) {
      errors.push('Sides and participants are out of sync.');
    }
  }
  if (isNonFinish(segment) && sides.length !== 2) {
    errors.push('Only matches with 2 sides can end by DQ or count-out.');
  }
  // Stipulațiile n-au descalificări sau count-out; un submission match se termină doar prin submission.
  if (segment.stipulation !== undefined && isNonFinish(segment)) {
    errors.push(`A ${STIPULATION_LABELS[segment.stipulation]} has no DQ or count-out.`);
  }
  if (segment.stipulation === 'SubmissionMatch' && finishOf(segment) !== 'Submission') {
    errors.push('A Submission Match ends by submission.');
  }
  // Titlurile tag vin într-o fază viitoare: deocamdată fiecare latură trebuie să fie un singur wrestler.
  if (segment.titleId !== undefined && sides.some((s) => s.length > 1)) {
    errors.push('Titles can only be defended when every side is one wrestler.');
  }
  return errors;
}
