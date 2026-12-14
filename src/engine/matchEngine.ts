import type { Chemistry, Segment, Stipulation, Wrestler } from '@/types/game';
import type { InRingPerformance, Rng, SegmentResult, SimulationContext } from '@/types/simulation';
import { hasTeams, isNonFinish, sidesOf } from './sidesEngine';
import { tagChemistryModifier } from './tagTeamEngine';
import { average, clampRating, resolveParticipants, variance } from './utils';
import { AIMS, FEATURED_SKILL_WEIGHT, MANAGER, MATCH, RUN_IN, SKILLS, STIPULATION_RULES, STORY, WEAR } from './balance';
import { offNightChance, skillsOf } from './skillEngine';

export { MATCH } from './balance';

/**
 * Performanța in-ring a unui wrestler (§6.1.1), inclusiv penalizările de oboseală și durată.
 */
export function calculateInRingPerformance(
  wrestler: Wrestler,
  durationMinutes: number,
  stipulation?: Stipulation,
): InRingPerformance {
  const { brawling, technical, aerial, psychology, selling } = wrestler.inRing;
  // Uzura pe termen lung scade stamina efectivă.
  const stamina = Math.max(0, wrestler.inRing.stamina - wrestler.wear * WEAR.staminaPenaltyFactor);
  const notes: string[] = [];

  // O stipulație pune în valoare o abilitate: jumătate din `primarySkill` vine din ea.
  const best = Math.max(brawling, technical, aerial);
  const primarySkill = stipulation
    ? best * (1 - FEATURED_SKILL_WEIGHT) + wrestler.inRing[STIPULATION_RULES[stipulation].featured] * FEATURED_SKILL_WEIGHT
    : best;
  let value =
    primarySkill * MATCH.primaryWeight + psychology * MATCH.psychologyWeight + selling * MATCH.sellingWeight;

  // Abilități extinse: fundamentele slabe penalizează, experiența ajută (±2).
  const extra = skillsOf(wrestler);
  if (extra.basics < SKILLS.basicsThreshold) {
    value -= (SKILLS.basicsThreshold - extra.basics) * SKILLS.basicsPenaltyPerPoint;
    notes.push(`${wrestler.name} looked sloppy on the basics.`);
  }
  value += (extra.experience - SKILLS.experiencePivot) / SKILLS.experienceDivisor;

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
 * Managerii la ring: pentru fiecare participant cu `managerId`, managerul (dacă există, nu e accidentat și nu e
 * în meci) aduce `(mic - 50) / 10`, doar pozitiv. Totalul meciului e limitat la `+3`.
 */
export function managersAtRingside(
  participants: readonly Wrestler[],
  wrestlers: readonly Wrestler[],
): { bonus: number; notes: string[] } {
  const inMatch = new Set(participants.map((w) => w.id));
  let bonus = 0;
  const notes: string[] = [];
  for (const w of participants) {
    const manager = w.managerId !== undefined ? wrestlers.find((m) => m.id === w.managerId) : undefined;
    if (!manager || manager.injury || inMatch.has(manager.id)) continue;
    const value = Math.max(0, (manager.entertainment.mic - MANAGER.micPivot) / MANAGER.micDivisor);
    if (value <= 0) continue;
    bonus += value;
    notes.push(`${manager.name} was at ringside for ${w.name}.`);
  }
  return { bonus: Math.min(MANAGER.maxBonus, bonus), notes };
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
  const performances = participants.map((w) => {
    const p = calculateInRingPerformance(w, duration, segment.stipulation);
    // Consistency: o seară proastă (un zar pe participant, în ordine).
    if (rng() < offNightChance(w)) {
      return { ...p, value: p.value - SKILLS.offNightPenalty, notes: [...p.notes, `${w.name} had an off night.`] };
    }
    return p;
  });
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
  // DirtyFinish, finalurile fără câștigător clar (DQ, count-out) și run-in-urile nu se cumulează.
  const runner = segment.runInId !== undefined ? ctx.wrestlers.find((w) => w.id === segment.runInId) : undefined;
  if (agentNotes.includes('DirtyFinish') || isNonFinish(segment) || runner) {
    rating -= MATCH.dirtyFinishPenalty;
    if (isNonFinish(segment)) notes.push('The crowd wanted a decisive finish.');
  }
  if (runner) {
    rating -= RUN_IN.ratingPenalty;
    notes.push(`${runner.name} ran in and changed the outcome.`);
  }

  // 3c'. Managerii la ring (Faza 10): bonus după mic, cel mult +3 pe meci.
  const managerBonus = managersAtRingside(participants, ctx.wrestlers);
  if (managerBonus.bonus > 0) {
    rating += managerBonus.bonus;
    notes.push(...managerBonus.notes);
  }

  // 3d. Spectacolul stipulației
  if (segment.stipulation) rating += STIPULATION_RULES[segment.stipulation].ratingBonus;

  // 3e. Obiectivul meciului (Faza 9)
  if (segment.aim) {
    rating += AIMS[segment.aim].ratingBonus;
    if (segment.aim === 'Story') {
      const told = duration >= STORY.minMinutes && maxPsychology >= STORY.minPsychology;
      rating += told ? STORY.bonus : -STORY.bonus;
      notes.push(told ? 'They told a compelling story.' : 'The story never came together.');
    }
  }

  // 3f. Varianță + clamp
  rating += variance(rng, MATCH.varianceRange);

  return { rating: clampRating(rating), notes };
}
