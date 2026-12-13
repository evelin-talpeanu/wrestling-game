import type { Chemistry, Segment, Wrestler } from '@/types/game';
import type { InRingPerformance, Rng, SegmentResult, SimulationContext } from '@/types/simulation';
import { hasTeams, isNonFinish, sidesOf } from './sidesEngine';
import { tagChemistryModifier } from './tagTeamEngine';
import { average, clampRating, resolveParticipants, variance } from './utils';
import { MATCH } from './balance';

export { MATCH } from './balance';

/**
 * Performanța in-ring a unui wrestler (§6.1.1), inclusiv penalizările de oboseală și durată.
 */
export function calculateInRingPerformance(wrestler: Wrestler, durationMinutes: number): InRingPerformance {
  const { brawling, technical, aerial, psychology, selling, stamina } = wrestler.inRing;
  const notes: string[] = [];

  const primarySkill = Math.max(brawling, technical, aerial);
  let value =
    primarySkill * MATCH.primaryWeight + psychology * MATCH.psychologyWeight + selling * MATCH.sellingWeight;

  if (wrestler.fatigue > MATCH.fatigueThreshold) {
    value -= (wrestler.fatigue - MATCH.fatigueThreshold) * MATCH.fatiguePenaltyPerPoint;
    notes.push(`${wrestler.name} looked tired.`);
  }

  const comfortMinutes = stamina / MATCH.staminaMinutesDivisor;
  if (durationMinutes > comfortMinutes) {
    value -= (durationMinutes - comfortMinutes) * MATCH.overtimePenaltyPerMinute;
    notes.push(`${wrestler.name} was exhausted by the end of the match.`);
  }

  return { wrestlerId: wrestler.id, value, notes };
}

/**
 * Modificatorul de chimie pentru participanți (§6.1.3), căutat indiferent de ordinea perechii.
 * La meciurile cu mai mult de 2 participanți se adună toate perechile găsite,
 * iar totalul se limitează la intervalul [-10, +10].
 */
export function chemistryModifier(participantIds: readonly string[], chemistry: readonly Chemistry[]): number {
  let total = 0;
  for (let i = 0; i < participantIds.length; i++) {
    for (let j = i + 1; j < participantIds.length; j++) {
      const a = participantIds[i];
      const b = participantIds[j];
      const pair = chemistry.find(
        (c) => (c.wrestlerAId === a && c.wrestlerBId === b) || (c.wrestlerAId === b && c.wrestlerBId === a),
      );
      if (pair) total += pair.modifier;
    }
  }
  return Math.max(MATCH.chemistryMin, Math.min(MATCH.chemistryMax, total));
}

/**
 * Simulează un meci și returnează nota (0-100) plus feedback text.
 * Funcție pură: nu modifică segmentul, wrestlerii sau contextul primit.
 */
export function simulateMatch(segment: Segment, ctx: SimulationContext, rng: Rng = Math.random): SegmentResult {
  const participants = resolveParticipants(segment.participantIds, ctx.wrestlers);
  if (participants.length === 0) {
    return { rating: 0, notes: ['No wrestlers were booked in this match.'] };
  }

  const duration = segment.durationMinutes;
  const notes: string[] = [];

  // 1. Performanța fiecărui wrestler
  const performances = participants.map((w) => calculateInRingPerformance(w, duration));
  for (const p of performances) notes.push(...p.notes);

  // 2. Nota de bază
  const matchInRing = average(performances.map((p) => p.value));
  const matchPop = average(participants.map((w) => w.popularity));
  const { inRingWeight, popularityWeight } = ctx.promotion.product;
  let rating = matchInRing * inRingWeight + matchPop * popularityWeight;

  // 3a. Plafon Psychology
  const maxPsychology = Math.max(...participants.map((w) => w.inRing.psychology));
  if (maxPsychology < MATCH.psychologyCapThreshold && duration > MATCH.psychologyCapMinMinutes) {
    rating -= MATCH.psychologyCapPenalty;
    notes.push('The match lacked direction and psychology.');
  }

  // 3b. Chimie
  // Cu echipe: parteneri (TagTeam) + adversari (Opponent). Fără echipe: toate perechile (§8).
  const chem = hasTeams(segment)
    ? tagChemistryModifier(sidesOf(segment), ctx.chemistry)
    : chemistryModifier(segment.participantIds, ctx.chemistry);
  rating += chem;
  if (chem >= MATCH.chemistryNoteThreshold) notes.push('Great chemistry!');
  else if (chem <= -MATCH.chemistryNoteThreshold) notes.push('Awkward chemistry.');

  // 3c. Road Agent Notes
  const agentNotes = segment.roadAgentNotes;
  if (agentNotes.includes('AllOut')) {
    rating += MATCH.allOutBonus;
  }
  if (agentNotes.includes('SlowBuild')) {
    const everyoneCanStructure = participants.every(
      (w) => w.inRing.psychology >= MATCH.slowBuildMinPsychology,
    );
    rating +=
      duration > MATCH.slowBuildMinMinutes && everyoneCanStructure
        ? MATCH.slowBuildBonus
        : -MATCH.slowBuildBonus;
  }
  // DirtyFinish și finalurile fără câștigător clar (DQ, count-out) nu se cumulează.
  if (agentNotes.includes('DirtyFinish') || isNonFinish(segment)) {
    rating -= MATCH.dirtyFinishPenalty;
    if (isNonFinish(segment)) notes.push('The crowd wanted a decisive finish.');
  }

  // 3d. Varianță + clamp
  rating += variance(rng, MATCH.varianceRange);

  return { rating: clampRating(rating), notes };
}
