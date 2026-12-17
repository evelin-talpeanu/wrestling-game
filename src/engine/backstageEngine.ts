import { relationshipMorale } from './relationshipEngine';
import { perceptionOf } from './sizeEngine';
import { homeRegion, popularityIn } from './regionEngine';
import { SIZE } from './balance';
import type { Contract, Personality, Promotion, Show, Wrestler, Relationship } from '@/types/game';
import { INCIDENT_TYPES, type WorldEvent } from '@/types/world';
import { CLAUSES, MORALE } from './balance';
import { askingWage, clauseFactor } from './contractEngine';
import type { Rng } from '@/types/simulation';
import { personalityOf } from './personality';
import { winnerIdsOf } from './sidesEngine';

export { MORALE } from './balance';
export { personalityOf } from './personality';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export const PERSONALITY_LABELS: Record<Personality, string> = {
  Professional: 'Professional',
  Leader: 'Locker room leader',
  PrimaDonna: 'Prima donna',
  Troublemaker: 'Troublemaker',
  Loyal: 'Loyal',
  MoneyDriven: 'Money driven',
};

export const PERSONALITY_HINTS: Record<Personality, string> = {
  Professional: 'No drama.',
  Leader: `Lifts the locker room (+${MORALE.leaderBonus} morale a week) while happy.`,
  PrimaDonna: 'Takes being left off the show twice as hard.',
  Troublemaker: 'Unhappy, drags the locker room down; prone to incidents.',
  Loyal: 'Shrugs off half of every morale loss.',
  MoneyDriven: 'Asks for 10% more and minds being underpaid twice as much.',
};

/** Efectul moralului în ring: `(moral mediu - 50) / 25`, limitat la ±2. */
export function moraleModifier(participants: readonly Wrestler[]): number {
  if (participants.length === 0) return 0;
  const avg = participants.reduce((sum, w) => sum + w.morale, 0) / participants.length;
  return clamp((avg - 50) / MORALE.performanceDivisor, -MORALE.maxPerformance, MORALE.maxPerformance);
}

/** Rating-ul backstage al unui roster: moralul mediu, `+5` pe Leader fericit, `-5` pe Troublemaker. */
export function backstageRating(roster: readonly Wrestler[]): number {
  if (roster.length === 0) return 50;
  const avg = roster.reduce((sum, w) => sum + w.morale, 0) / roster.length;
  const leaders = roster.filter((w) => personalityOf(w) === 'Leader' && w.morale >= MORALE.leaderMinMorale).length;
  const troublemakers = roster.filter((w) => personalityOf(w) === 'Troublemaker').length;
  return Math.round(clamp(avg + leaders * MORALE.backstagePerLeader + troublemakers * MORALE.backstagePerTroublemaker, 0, 100));
}

export interface WeeklyMoraleInput {
  week: number;
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  promotions: readonly Promotion[];
  shows: readonly Show[]; // Show-urile săptămânii (jucător și AI)
  relationships?: readonly Relationship[]; // Relațiile cu colegii din aceeași promoție
}

export interface WeeklyMoraleOutcome {
  wrestlers: Wrestler[];
  news: WorldEvent[]; // Incidentele backstage
}

/** Cât s-a schimbat moralul unui wrestler din cauzele săptămânii (fără atmosferă și incidente). */
export function moraleCauses(w: Wrestler, contract: Contract, promotion: Promotion, show: Show | undefined, week?: number): number {
  const personality = personalityOf(w);
  let delta = 0;
  if (show) {
    const appeared = show.segments.some((s) => s.participantIds.includes(w.id) || s.runInId === w.id);
    if (appeared) delta += MORALE.appeared;
    // Cine are timp liber de la companie nu se supără că lipsește din show.
    else if (!w.injury && !(week !== undefined && w.timeOffUntil !== undefined && week <= w.timeOffUntil)) delta += MORALE.leftOff * (personality === 'PrimaDonna' ? 2 : 1);
    for (const s of show.segments) {
      if (s.type !== 'Match' || s.winnerId === undefined || !s.participantIds.includes(w.id)) continue;
      if (winnerIdsOf(s).includes(w.id)) delta += MORALE.win;
      else delta += MORALE.loss + (w.push === 'Main Event' || w.push === 'Upper Midcard' ? MORALE.pushedLoss : 0);
    }
  }
  // Percepția: un Major Star ținut sub Upper Midcard se simte irosit.
  if (
    perceptionOf(popularityIn(w, homeRegion(promotion)), promotion.prestige) === 'MajorStar' &&
    w.push !== 'Main Event' &&
    w.push !== 'Upper Midcard'
  ) {
    delta += SIZE.underusedMorale;
  }
  // Banii: comparat cu cererea unui wrestler cu moral neutru, ca moralul să nu se hrănească singur.
  const fair = askingWage({ ...w, morale: 60 }, promotion, contract.type, 52);
  // Clauzele valorează bani: un contract cu clauze e corect la un salariu mai mic.
  const fairWithClauses = fair * clauseFactor(contract.clauses);
  if (contract.wagePerMonth < fairWithClauses * MORALE.underpaidRatio) delta += MORALE.underpaid * (personality === 'MoneyDriven' ? 2 : 1);
  else if (contract.wagePerMonth >= fairWithClauses * MORALE.overpaidRatio) delta += MORALE.overpaid;
  return delta;
}

/**
 * Moralul la final de săptămână, pentru toți wrestlerii cu contract:
 * cauzele (apariție, victorii, bani), atmosfera (Leader / Troublemaker din aceeași promoție), apoi incidentele.
 * Loyal pierde doar jumătate. Funcție pură (cu `rng` opțional).
 */
export function applyWeeklyMorale(input: WeeklyMoraleInput, rng: Rng = Math.random): WeeklyMoraleOutcome {
  const contractOf = new Map(input.contracts.map((c) => [c.wrestlerId, c]));
  const byPromotion = new Map<string, Wrestler[]>();
  for (const w of input.wrestlers) {
    const c = contractOf.get(w.id);
    if (c) byPromotion.set(c.promotionId, [...(byPromotion.get(c.promotionId) ?? []), w]);
  }
  const atmosphere = (promotionId: string, self: string): number => {
    const roster = (byPromotion.get(promotionId) ?? []).filter((x) => x.id !== self);
    const leader = roster.some((x) => personalityOf(x) === 'Leader' && x.morale >= MORALE.leaderMinMorale);
    const trouble = roster.some((x) => personalityOf(x) === 'Troublemaker' && x.morale < MORALE.troublemakerMaxMorale);
    return (leader ? MORALE.leaderBonus : 0) + (trouble ? MORALE.troublemakerPenalty : 0);
  };

  const news: WorldEvent[] = [];
  const wrestlers = input.wrestlers.map((w) => {
    const contract = contractOf.get(w.id);
    const promotion = input.promotions.find((p) => p.id === contract?.promotionId);
    if (!contract || !promotion) return w;
    const show = input.shows.find((s) => s.promotionId === promotion.id);
    const colleagues = new Set((byPromotion.get(promotion.id) ?? []).map((x) => x.id));
    let delta =
      moraleCauses(w, contract, promotion, show, input.week) +
      atmosphere(promotion.id, w.id) +
      (input.relationships ? relationshipMorale(w.id, colleagues, input.relationships) : 0) +
      (contract.clauses?.creativeControl && show ? creativeControlMorale(w, show, input.wrestlers) : 0);
    let momentum = w.momentum;

    const personality = personalityOf(w);
    const chance =
      MORALE.incidentBase +
      (personality === 'Troublemaker' ? MORALE.incidentTroublemaker : 0) +
      (w.morale < MORALE.lowMoraleIncident ? MORALE.incidentLowMorale : 0);
    if (rng() < chance) {
      const type = INCIDENT_TYPES[Math.floor(rng() * INCIDENT_TYPES.length)] ?? 'Argument';
      delta += MORALE.incidentMorale;
      momentum = clamp(momentum + MORALE.incidentMomentum, 0, 100);
      news.push({ week: input.week, promotionId: promotion.id, wrestlerId: w.id, kind: 'incident', incident: type });
    }
    if (personality === 'Loyal' && delta < 0) delta /= 2;
    const morale = Math.round(clamp(w.morale + delta, 0, 100));
    return morale === w.morale && momentum === w.momentum ? w : { ...w, morale, momentum };
  });
  return { wrestlers, news };
}

/**
 * Creative control: un wrestler care a pierdut în show un meci în fața cuiva mai puțin popular
 * (cel mai popular de pe latura câștigătoare) pierde 5 moral, o dată pe săptămână.
 */
export function creativeControlMorale(w: Wrestler, show: Show, wrestlers: readonly Wrestler[]): number {
  const popularity = (id: string) => wrestlers.find((x) => x.id === id)?.popularity ?? 0;
  const upset = show.segments.some((seg) => {
    if (seg.type !== 'Match' || !seg.winnerId || !seg.participantIds.includes(w.id)) return false;
    const winners = winnerIdsOf(seg);
    if (winners.includes(w.id)) return false;
    return Math.max(...winners.map(popularity)) < w.popularity;
  });
  return upset ? CLAUSES.creativeControlMorale : 0;
}
