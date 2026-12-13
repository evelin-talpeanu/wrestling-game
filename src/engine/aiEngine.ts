import type { Chemistry, Contract, Promotion, PushLevel, Segment, Show, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import { toCalendar } from './calendar';
import { calculateWeeklyPayroll, processShow } from './progressionEngine';
import { runShow } from './showEngine';

/** Constantele pentru promoțiile AI (CLAUDE.md §8, Faza 5). */
export const AI = {
  /** Wrestlerii cu oboseală peste prag nu sunt programați. */
  maxFatigue: 70,
  durations: { mainEvent: 18, coMainEvent: 14, undercard: 10, angle: 6 },
} as const;

const PUSH_RANK: Record<PushLevel, number> = {
  'Main Event': 5,
  'Upper Midcard': 4,
  Midcard: 3,
  Opener: 2,
  Jobber: 1,
};

/** Ordinea în care AI-ul își folosește rosterul: push, apoi popularitate. */
export function aiRosterOrder(roster: readonly Wrestler[]): Wrestler[] {
  return roster.toSorted((a, b) => PUSH_RANK[b.push] - PUSH_RANK[a.push] || b.popularity - a.popularity);
}

/** Câștigătorul unui meci AI: șansă proporțională cu popularity + momentum. */
export function pickAiWinner(a: Wrestler, b: Wrestler, rng: Rng = Math.random): string {
  const scoreA = a.popularity + a.momentum;
  const scoreB = b.popularity + b.momentum;
  const total = scoreA + scoreB;
  if (total === 0) return a.id;
  return rng() < scoreA / total ? a.id : b.id;
}

/**
 * Cardul unei promoții AI (ultimul segment = Main Event):
 * - Main Event: primii 2 din rosterul disponibil; Co-Main: următorii 2; Undercard: următorii 2;
 * - un promo (angle) cu cel mai bun vorbitor rămas nefolosit.
 * Segmentele pentru care nu sunt destui wrestleri disponibili se omit.
 */
export function bookAiCard(roster: readonly Wrestler[], idPrefix: string, rng: Rng = Math.random): Segment[] {
  const available = aiRosterOrder(roster.filter((w) => w.fatigue <= AI.maxFatigue));

  const match = (a: Wrestler | undefined, b: Wrestler | undefined, minutes: number, key: string): Segment[] =>
    a && b
      ? [
          {
            id: `${idPrefix}-${key}`,
            type: 'Match',
            participantIds: [a.id, b.id],
            winnerId: pickAiWinner(a, b, rng),
            durationMinutes: minutes,
            roadAgentNotes: ['CleanFinish'],
          },
        ]
      : [];

  const [m1, m2, c1, c2, u1, u2, ...rest] = available;
  const main = match(m1, m2, AI.durations.mainEvent, 'main');
  const coMain = match(c1, c2, AI.durations.coMainEvent, 'comain');
  const undercard = match(u1, u2, AI.durations.undercard, 'undercard');

  const speaker = rest.toSorted((a, b) => b.entertainment.mic - a.entertainment.mic)[0];
  const angle: Segment[] = speaker
    ? [
        {
          id: `${idPrefix}-angle`,
          type: 'Angle',
          participantIds: [speaker.id],
          durationMinutes: AI.durations.angle,
          roadAgentNotes: [],
        },
      ]
    : [];

  return [...undercard, ...angle, ...coMain, ...main];
}

/** Numele scurt al show-ului AI: inițialele promoției + săptămâna. */
export function aiShowName(promotion: Promotion, week: number): string {
  const initials = promotion.name
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .toUpperCase();
  return `${initials} Week ${toCalendar(week).week}`;
}

export interface AiWeekInput {
  week: number;
  playerPromotionId: string;
  promotions: readonly Promotion[];
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  chemistry: readonly Chemistry[];
}

export interface AiWeekOutcome {
  shows: Show[];
  wrestlers: Wrestler[];
  promotions: Promotion[];
}

/**
 * Săptămâna fiecărei promoții AI, rulată la final de săptămână:
 * își face cardul, rulează show-ul (rating, progresie, venit, prestigiu) și își plătește salariile.
 * Promoția jucătorului nu e atinsă. Funcție pură (cu `rng` opțional).
 */
export function runAiWeek(input: AiWeekInput, rng: Rng = Math.random): AiWeekOutcome {
  const { week, playerPromotionId, contracts, chemistry } = input;
  let wrestlers: Wrestler[] = [...input.wrestlers];
  const shows: Show[] = [];

  const promotions = input.promotions.map((promotion) => {
    if (promotion.id === playerPromotionId) return promotion;

    const signed = new Set(contracts.filter((c) => c.promotionId === promotion.id).map((c) => c.wrestlerId));
    const roster = wrestlers.filter((w) => signed.has(w.id));
    const segments = bookAiCard(roster, `${promotion.id}-w${week}`, rng);

    if (segments.length === 0) {
      // Fără show: salariile exclusive se plătesc oricum.
      return { ...promotion, money: promotion.money - calculateWeeklyPayroll(contracts, promotion.id, new Set()) };
    }

    const draft: Show = { id: `${promotion.id}-w${week}`, name: aiShowName(promotion, week), week, promotionId: promotion.id, segments };
    const rated = runShow(draft, { wrestlers, promotion, chemistry }, rng);
    const outcome = processShow({ show: rated, wrestlers, promotion, contracts });
    wrestlers = outcome.wrestlers;
    shows.push(outcome.show);
    // Venitul intră la show, salariile săptămânii (show.expenses) se plătesc imediat, la final de săptămână.
    return { ...outcome.promotion, money: outcome.promotion.money - (outcome.show.expenses ?? 0) };
  });

  return { shows, wrestlers, promotions };
}
