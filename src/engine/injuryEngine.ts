import type { Contract, Segment, Show, Title, Wrestler } from '@/types/game';
import type { NewInjury } from '@/types/progression';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { AIMS, INJURY, SKILLS, STIPULATION_RULES, WEAR } from './balance';
import { skillsOf } from './skillEngine';
import { vacateTitles } from './titleEngine';

export { INJURY, WEAR } from './balance';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Șansa ca un wrestler să se accidenteze într-un meci (0-1):
 * bază + stipulație + AllOut + oboseală peste prag + uzură + vârstă + adversari nesiguri (safety), totul
 * înmulțit cu duritatea (toughness).
 */
export function injuryChance(wrestler: Wrestler, segment: Segment, opponents: readonly Wrestler[] = []): number {
  let chance = INJURY.baseChance;
  if (segment.stipulation) chance += STIPULATION_RULES[segment.stipulation].injuryChance;
  if (segment.aim) chance += AIMS[segment.aim].injuryChance;
  if (segment.roadAgentNotes.includes('AllOut')) chance += INJURY.allOutChance;
  if (wrestler.fatigue > INJURY.fatigueThreshold) {
    chance += (wrestler.fatigue - INJURY.fatigueThreshold) * INJURY.fatigueChancePerPoint;
  }
  chance += (wrestler.wear / 100) * INJURY.maxWearChance;
  if (wrestler.age > INJURY.ageThreshold) chance += (wrestler.age - INJURY.ageThreshold) * INJURY.ageChancePerYear;
  for (const o of opponents) {
    chance += Math.max(0, SKILLS.safetyThreshold - skillsOf(o).safety) * SKILLS.safetyChancePerPoint;
  }
  chance *= SKILLS.toughnessBase - skillsOf(wrestler).toughness / SKILLS.toughnessDivisor;
  return clamp(chance, 0, 1);
}

/** Uzura adăugată de un meci: pe minut, plus AllOut și stipulație. */
export function matchWear(segment: Segment): number {
  return (
    segment.durationMinutes * WEAR.perMatchMinute +
    (segment.roadAgentNotes.includes('AllOut') ? WEAR.allOut : 0) +
    (segment.stipulation ? STIPULATION_RULES[segment.stipulation].extraWear : 0)
  );
}

/**
 * După un show: fiecare participant la un meci primește uzura meciului și dă cu zarul pentru accidentare
 * (cu starea de dinainte de show, ca oboseala acumulată în acest show să nu conteze de două ori).
 * Un wrestler accidentat: `injury` setat, nota pe segment, iar dacă lipsește cel puțin `vacateTitleWeeks`
 * săptămâni, titlurile lui devin vacante. Funcție pură; zarurile se dau în ordinea segmentelor și participanților.
 */
export function applyShowInjuries(
  show: Show,
  before: readonly Wrestler[],
  after: readonly Wrestler[],
  titles: readonly Title[],
  rng: Rng = Math.random,
): { show: Show; wrestlers: Wrestler[]; titles: Title[]; injuries: NewInjury[] } {
  const byId = new Map(before.map((w) => [w.id, w]));
  const wear = new Map<string, number>();
  const injuries: NewInjury[] = [];
  const segments = show.segments.map((segment) => {
    if (segment.type !== 'Match') return segment;
    const notes: string[] = [];
    for (const id of segment.participantIds) {
      const w = byId.get(id);
      if (!w) continue;
      wear.set(id, (wear.get(id) ?? 0) + matchWear(segment));
      if (w.injury || injuries.some((i) => i.wrestlerId === id)) continue;
      const opponents = segment.participantIds
        .filter((o) => o !== id)
        .map((o) => byId.get(o))
        .filter((o): o is Wrestler => o !== undefined);
      if (rng() < injuryChance(w, segment, opponents)) {
        const weeks = INJURY.minWeeks + Math.floor(rng() * (INJURY.maxWeeks - INJURY.minWeeks + 1));
        injuries.push({ wrestlerId: id, weeks, segmentId: segment.id });
        notes.push(`${w.name} was injured and will be out for ${weeks} week${weeks === 1 ? '' : 's'}.`);
      }
    }
    return notes.length > 0 ? { ...segment, notes: [...(segment.notes ?? []), ...notes] } : segment;
  });

  const wrestlers = after.map((w) => {
    const added = wear.get(w.id);
    const injury = injuries.find((i) => i.wrestlerId === w.id);
    if (added === undefined && !injury) return w;
    const next: Wrestler = { ...w, wear: clamp(Math.round(w.wear + (added ?? 0)), 0, 100) };
    if (injury) next.injury = { weeksLeft: injury.weeks, weeks: injury.weeks, sinceWeek: show.week };
    return next;
  });

  const longOut = new Set(injuries.filter((i) => i.weeks >= INJURY.vacateTitleWeeks).map((i) => i.wrestlerId));
  return { show: { ...show, segments }, wrestlers, titles: vacateTitles(titles, longOut, show.week), injuries };
}

/**
 * Final de săptămână: accidentările scad cu o săptămână (la 0 wrestlerul revine), iar uzura scade
 * pentru cei care n-au luptat (mai repede pentru cei accidentați). Returnează și cine s-a vindecat.
 */
export function weeklyRecovery(
  wrestlers: readonly Wrestler[],
  worked: ReadonlySet<string>,
): { wrestlers: Wrestler[]; healedIds: string[] } {
  const healedIds: string[] = [];
  const next = wrestlers.map((w) => {
    if (!w.injury && (worked.has(w.id) || w.wear === 0)) return w;
    const recovery = w.injury ? WEAR.injuredRecovery : worked.has(w.id) ? 0 : WEAR.weeklyRecovery;
    const { injury, ...rest } = w;
    const updated: Wrestler = { ...rest, wear: Math.max(0, w.wear - recovery) };
    if (injury) {
      if (injury.weeksLeft > 1) updated.injury = { ...injury, weeksLeft: injury.weeksLeft - 1 };
      else healedIds.push(w.id);
    }
    return updated;
  });
  return { wrestlers: next, healedIds };
}

/** Știrile pentru accidentările noi ale unei promoții. */
export function injuryNews(injuries: readonly NewInjury[], promotionId: string, week: number): WorldEvent[] {
  return injuries.map((i) => ({ week, promotionId, wrestlerId: i.wrestlerId, kind: 'injured', weeks: i.weeks }));
}

/** Știrile pentru wrestlerii vindecați: promoția = cea la care au contract (agenții liberi nu apar). */
export function returnNews(healedIds: readonly string[], contracts: readonly Contract[], week: number): WorldEvent[] {
  return healedIds.flatMap((id) => {
    const contract = contracts.find((c) => c.wrestlerId === id);
    return contract ? [{ week, promotionId: contract.promotionId, wrestlerId: id, kind: 'returned' as const }] : [];
  });
}

/** Wrestlerii sănătoși (fără accidentare). */
export function healthy<T extends Wrestler>(wrestlers: readonly T[]): T[] {
  return wrestlers.filter((w) => !w.injury);
}
