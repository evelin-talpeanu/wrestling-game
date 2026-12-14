import type { Chemistry, Promotion, RoadAgentNote, Segment, Wrestler } from '@/types/game';
import type { SimulationContext } from '@/types/simulation';

/** RNG fix: 0.5 → varianță 0. */
export const noVariance = () => 0.5;
export const minVariance = () => 0;
export const maxVariance = () => 0.999999;

type WrestlerOverrides = Partial<Omit<Wrestler, 'inRing' | 'entertainment'>> & {
  inRing?: Partial<Wrestler['inRing']>;
  entertainment?: Partial<Wrestler['entertainment']>;
};

/** Wrestler cu toate atributele 50 (inRingPerf = 50), stamina 100 ca să nu existe penalizare de durată. */
export function makeWrestler(id: string, over: WrestlerOverrides = {}): Wrestler {
  return {
    id,
    name: over.name ?? id.toUpperCase(),
    age: 30,
    alignment: 'Face',
    push: 'Midcard',
    popularity: 50,
    momentum: 50,
    fatigue: 0,
    morale: 50,
    ...over,
    wear: over.wear ?? 0,
    gimmick: over.gimmick ?? { name: 'Original', rating: 50, sinceWeek: 0 },
    personality: over.personality ?? 'Professional',
    inRing: {
      brawling: 50,
      technical: 50,
      aerial: 50,
      psychology: 50,
      selling: 50,
      stamina: 100,
      ...over.inRing,
    },
    entertainment: { mic: 50, charisma: 50, starQuality: 50, ...over.entertainment },
    // Abilități extinse neutre: fără seri proaste, fără efect asupra performanței sau accidentărilor.
    skills: { basics: 50, consistency: 100, safety: 100, toughness: 50, acting: 50, experience: 50, respect: 50, ...over.skills },
  };
}

export function makePromotion(inRingWeight: number): Promotion {
  return {
    id: 'p',
    name: 'Test Promotion',
    money: 0,
    prestige: 50,
    product: { inRingWeight, popularityWeight: 1 - inRingWeight },
  };
}

export function makeMatch(
  participantIds: string[],
  durationMinutes: number,
  roadAgentNotes: RoadAgentNote[] = [],
): Segment {
  return {
    id: `m-${participantIds.join('-')}`,
    type: 'Match',
    participantIds,
    winnerId: participantIds[0],
    durationMinutes,
    roadAgentNotes,
  };
}

export function makeAngle(participantIds: string[]): Segment {
  return { id: `a-${participantIds.join('-')}`, type: 'Angle', participantIds, durationMinutes: 5, roadAgentNotes: [] };
}

export function makeContext(
  wrestlers: Wrestler[],
  opts: { inRingWeight?: number; chemistry?: Chemistry[] } = {},
): SimulationContext {
  return {
    wrestlers,
    promotion: makePromotion(opts.inRingWeight ?? 0.6),
    chemistry: opts.chemistry ?? [],
  };
}
