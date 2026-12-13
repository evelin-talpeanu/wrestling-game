import type { Contract, Segment, Show, Wrestler } from '@/types/game';
import type {
  DayAdvanceInput,
  DayAdvanceOutcome,
  ShowOutcome,
  ShowProcessingInput,
  StatChange,
  StatChanges,
  WeekAdvanceInput,
  WeekAdvanceOutcome,
} from '@/types/progression';
import { isLastDayOfWeek, weekOfDay, WEEKS_PER_YEAR } from './calendar';
import { isNonFinish, winnerIdsOf } from './sidesEngine';
import { average } from './utils';
import { AIMS, PROGRESSION, STIPULATION_RULES, STORY } from './balance';
import { weeklyRecovery } from './injuryEngine';

export { PROGRESSION } from './balance';

const ZERO: StatChange = { popularity: 0, momentum: 0, fatigue: 0 };

function clampStat(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function addChange(changes: StatChanges, id: string, delta: Partial<StatChange>): StatChanges {
  const prev = changes[id] ?? ZERO;
  return {
    ...changes,
    [id]: {
      popularity: prev.popularity + (delta.popularity ?? 0),
      momentum: prev.momentum + (delta.momentum ?? 0),
      fatigue: prev.fatigue + (delta.fatigue ?? 0),
    },
  };
}

/**
 * Schimbările brute (nerotunjite, fără clamp) produse de un singur segment.
 * `popularityById` = popularitatea de dinainte de show (snapshot), ca ordinea segmentelor să nu conteze.
 * Doar meciurile produc progresie (§6.4 vorbește de matchRating și meciuri).
 */
export function calculateSegmentChanges(
  segment: Segment,
  popularityById: ReadonlyMap<string, number>,
): StatChanges {
  if (segment.type !== 'Match' || segment.rating === undefined) return {};

  const rating = segment.rating;
  const { winnerId } = segment;
  // DQ și count-out protejează învinsul la fel ca DirtyFinish (nu se cumulează).
  const dirty = segment.roadAgentNotes.includes('DirtyFinish') || isNonFinish(segment);
  const allOut = segment.roadAgentNotes.includes('AllOut');
  // La tag câștigă toată echipa; popularitatea câștigătorilor = media echipei.
  const winners = winnerIdsOf(segment);
  const winnerPopularity =
    winners.length === 0 ? undefined : average(winners.map((id) => popularityById.get(id) ?? 0));
  let changes: StatChanges = {};

  for (const id of segment.participantIds) {
    const popularity = popularityById.get(id) ?? 0;
    const isWinner = winners.includes(id);
    const delta: StatChange = { ...ZERO };

    // Popularitate
    if (rating > popularity + PROGRESSION.popularityGainMargin) {
      delta.popularity += isWinner ? PROGRESSION.winnerPopularityGain : PROGRESSION.otherPopularityGain;
    }
    if (!isWinner && winnerPopularity !== undefined && popularity - winnerPopularity >= PROGRESSION.upsetPopularityGap) {
      delta.popularity -= PROGRESSION.upsetPopularityLoss;
    }

    // Momentum (doar dacă meciul are un câștigător)
    // Obiective: Protect nu lasă învinsul să piardă momentum; Story îl face să piardă mai puțin.
    if (winnerId !== undefined) {
      const loss =
        segment.aim === 'Protect'
          ? 0
          : segment.aim === 'Story' && !dirty
            ? STORY.loserMomentum
            : dirty ? PROGRESSION.dirtyLossMomentum : PROGRESSION.lossMomentum;
      delta.momentum += isWinner ? (dirty ? PROGRESSION.dirtyWinMomentum : PROGRESSION.winMomentum) : -loss;
    }

    // Oboseală
    const aim = segment.aim ? AIMS[segment.aim] : undefined;
    delta.fatigue +=
      segment.durationMinutes * PROGRESSION.fatiguePerMinute * (aim?.fatigueMultiplier ?? 1) +
      (aim?.extraFatigue ?? 0) +
      (allOut ? PROGRESSION.allOutFatigue : 0) +
      (segment.stipulation ? STIPULATION_RULES[segment.stipulation].extraFatigue : 0);

    changes = addChange(changes, id, delta);
  }
  return changes;
}

/** Wrestlerii care au luptat (au fost într-un meci) în show. */
export function wrestledIds(show: Show | undefined): Set<string> {
  if (!show) return new Set();
  return new Set(show.segments.filter((s) => s.type === 'Match').flatMap((s) => s.participantIds));
}

/** Wrestlerii care au apărut în orice segment (meci sau angle). */
export function appearedIds(show: Show | undefined): Set<string> {
  if (!show) return new Set();
  return new Set(show.segments.flatMap((s) => s.participantIds));
}

/** Diferența reală (după rotunjire și clamp) între două versiuni ale rosterului. */
export function diffStats(before: readonly Wrestler[], after: readonly Wrestler[]): StatChanges {
  const changes: StatChanges = {};
  for (const next of after) {
    const prev = before.find((w) => w.id === next.id);
    if (!prev) continue;
    const change: StatChange = {
      popularity: next.popularity - prev.popularity,
      momentum: next.momentum - prev.momentum,
      fatigue: next.fatigue - prev.fatigue,
    };
    if (change.popularity !== 0 || change.momentum !== 0 || change.fatigue !== 0) changes[next.id] = change;
  }
  return changes;
}

/** Aplică progresia unui show simulat asupra rosterului. Returnează wrestleri noi + schimbările efective. */
export function applyShowProgression(
  wrestlers: readonly Wrestler[],
  show: Show,
): { wrestlers: Wrestler[]; changes: StatChanges } {
  const popularityById = new Map(wrestlers.map((w) => [w.id, w.popularity]));
  let total: StatChanges = {};
  for (const segment of show.segments) {
    for (const [id, delta] of Object.entries(calculateSegmentChanges(segment, popularityById))) {
      total = addChange(total, id, delta);
    }
  }
  const next = wrestlers.map((w) => {
    const delta = total[w.id];
    if (!delta) return w;
    return {
      ...w,
      popularity: clampStat(w.popularity + delta.popularity),
      momentum: clampStat(w.momentum + delta.momentum),
      fatigue: clampStat(w.fatigue + delta.fatigue),
    };
  });
  return { wrestlers: next, changes: diffStats(wrestlers, next) };
}

/** Odihnă: -10 oboseală (minim 0) pentru wrestlerii care NU au luptat săptămâna asta. */
export function applyRest(wrestlers: readonly Wrestler[], worked: ReadonlySet<string>): Wrestler[] {
  return wrestlers.map((w) =>
    worked.has(w.id) || w.fatigue === 0
      ? w
      : { ...w, fatigue: Math.max(0, w.fatigue - PROGRESSION.restRecovery) },
  );
}

/** Venit show: (prestige * 100) + (showRating * 50). */
export function calculateShowRevenue(prestige: number, showRating: number): number {
  return prestige * PROGRESSION.revenuePerPrestige + showRating * PROGRESSION.revenuePerRating;
}

/** Prestigiul urcă/coboară cu 1 dacă show-ul e cu cel puțin 10 puncte peste/sub prestigiul curent. */
export function updatePrestige(prestige: number, showRating: number): number {
  if (showRating >= prestige + PROGRESSION.prestigeMargin) return clampStat(prestige + PROGRESSION.prestigeStep);
  if (showRating <= prestige - PROGRESSION.prestigeMargin) return clampStat(prestige - PROGRESSION.prestigeStep);
  return prestige;
}

/** Salariul săptămânal echivalent: wagePerMonth * 12 / 52, rotunjit. */
export function weeklyWage(contract: Contract): number {
  return Math.round((contract.wagePerMonth * 12) / WEEKS_PER_YEAR);
}

/**
 * Salariile unei săptămâni pentru o promoție:
 * - Exclusive: în fiecare săptămână.
 * - PayPerAppearance: doar dacă wrestlerul a apărut în show-ul săptămânii.
 */
export function calculateWeeklyPayroll(
  contracts: readonly Contract[],
  promotionId: string,
  appeared: ReadonlySet<string>,
): number {
  return contracts
    .filter((c) => c.promotionId === promotionId)
    .filter((c) => c.type === 'Exclusive' || appeared.has(c.wrestlerId))
    .reduce((sum, c) => sum + weeklyWage(c), 0);
}

/**
 * Pasul „după Run Show”: progresie pentru participanți, venit, prestigiu.
 * `show.expenses` = salariile săptămânii (se scad efectiv din buget la Advance Week).
 */
export function processShow({ show, wrestlers, promotion, contracts }: ShowProcessingInput): ShowOutcome {
  const rating = show.overallRating ?? 0;
  const revenue = calculateShowRevenue(promotion.prestige, rating);
  const expenses = calculateWeeklyPayroll(contracts, promotion.id, appearedIds(show));
  const progression = applyShowProgression(wrestlers, show);
  return {
    show: { ...show, revenue, expenses },
    wrestlers: progression.wrestlers,
    changes: progression.changes,
    promotion: {
      ...promotion,
      money: promotion.money + revenue,
      prestige: updatePrestige(promotion.prestige, rating),
    },
  };
}

/**
 * Pasul „Advance Day”: trece la ziua următoare.
 * Doar la trecerea duminică → luni se încheie săptămâna: odihnă + salarii (vezi advanceWeek).
 */
export function advanceDay({
  currentDay,
  wrestlers,
  promotion,
  contracts,
  weekShow,
  otherShows,
}: DayAdvanceInput): DayAdvanceOutcome {
  if (!isLastDayOfWeek(currentDay)) {
    return { currentDay: currentDay + 1, wrestlers: [...wrestlers], promotion, weekEnded: false, payroll: 0, healedIds: [] };
  }
  const week = advanceWeek({
    currentWeek: weekOfDay(currentDay),
    wrestlers,
    promotion,
    contracts,
    weekShow,
    ...(otherShows ? { otherShows } : {}),
  });
  return {
    currentDay: currentDay + 1,
    wrestlers: week.wrestlers,
    promotion: week.promotion,
    weekEnded: true,
    payroll: week.payroll,
    healedIds: week.healedIds,
  };
}

/** Încheierea unei săptămâni: odihnă, plata salariilor, săptămâna următoare. */
export function advanceWeek({
  currentWeek,
  wrestlers,
  promotion,
  contracts,
  weekShow,
  otherShows = [],
}: WeekAdvanceInput): WeekAdvanceOutcome {
  const payroll = calculateWeeklyPayroll(contracts, promotion.id, appearedIds(weekShow));
  // Odihnă: nu se odihnesc cei care au luptat în show-ul jucătorului sau în show-urile AI din săptămână.
  const worked = new Set([...wrestledIds(weekShow), ...otherShows.flatMap((s) => [...wrestledIds(s)])]);
  // Accidentările scad cu o săptămână, uzura scade pentru cei care n-au luptat.
  const recovered = weeklyRecovery(applyRest(wrestlers, worked), worked);
  return {
    currentWeek: currentWeek + 1,
    wrestlers: recovered.wrestlers,
    promotion: { ...promotion, money: promotion.money - payroll },
    payroll,
    healedIds: recovered.healedIds,
  };
}
