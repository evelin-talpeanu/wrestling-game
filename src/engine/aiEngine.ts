import type { Chemistry, Contract, Promotion, PushLevel, Segment, Show, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { toCalendar } from './calendar';
import { askingWage, contractedIds, signContract, weeksRemaining } from './contractEngine';
import { calculateWeeklyPayroll, processShow } from './progressionEngine';
import { runShow } from './showEngine';

/** Constantele pentru promoțiile AI (CLAUDE.md §8, Faza 5). */
export const AI = {
  /** Wrestlerii cu oboseală peste prag nu sunt programați în meciuri (se odihnesc o săptămână). */
  maxFatigue: 50,
  durations: { mainEvent: 15, coMainEvent: 12, undercard: 8, angle: 6 },
  /** Câți wrestleri vrea să aibă o promoție AI; sub țintă semnează agenți liberi. */
  rosterTarget: 8,
  /** Reînnoiește contractele cu atâtea săptămâni rămase (sau mai puține). */
  renewWithinWeeks: 4,
  /** Nu reînnoiește wrestlerii cu popularitate sub prag: îi lasă să plece. */
  releaseBelowPopularity: 20,
  /** Semnează / reînnoiește doar dacă are în cont cel puțin atâtea luni din noul salariu. */
  affordMonths: 6,
  /** Contractele AI: exclusive, pe 52 de săptămâni, la cererea wrestlerului. */
  contractLength: 52,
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
 * - Main Event: primii 2 din rosterul odihnit (oboseală `<= maxFatigue`); Co-Main: următorii 2; Undercard: următorii 2;
 * - un promo (angle) cu cel mai bun vorbitor care nu e într-un meci (oboseala nu contează la angle-uri).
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

  const [m1, m2, c1, c2, u1, u2] = available;
  const main = match(m1, m2, AI.durations.mainEvent, 'main');
  const coMain = match(c1, c2, AI.durations.coMainEvent, 'comain');
  const undercard = match(u1, u2, AI.durations.undercard, 'undercard');

  const inMatches = new Set([...main, ...coMain, ...undercard].flatMap((s) => s.participantIds));
  const speaker = aiRosterOrder(roster)
    .filter((w) => !inMatches.has(w.id))
    .toSorted((a, b) => b.entertainment.mic - a.entertainment.mic)[0];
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

export interface AiSigningInput {
  week: number; // Săptămâna care începe (după expirări)
  playerPromotionId: string;
  promotions: readonly Promotion[];
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
}

/**
 * Mișcările de contracte ale promoțiilor AI, la începutul săptămânii (după expirări).
 * Promoțiile aleg în ordinea prestigiului (cea mai prestigioasă prima). Fiecare:
 * 1. reînnoiește contractele cu `<= renewWithinWeeks` rămase, dacă wrestlerul are popularitate
 *    `>= releaseBelowPopularity` și promoția își permite (`money >= cerere * affordMonths`);
 * 2. dacă rosterul e sub `rosterTarget`, semnează cel mai popular agent liber pe care și-l permite
 *    (cel mult unul pe săptămână).
 * Contractele sunt exclusive, pe 52 de săptămâni, la cererea wrestlerului (`askingWage`).
 */
export function runAiSigning(input: AiSigningInput): { contracts: Contract[]; events: WorldEvent[] } {
  const { week, playerPromotionId, wrestlers } = input;
  let contracts: Contract[] = [...input.contracts];
  const events: WorldEvent[] = [];
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const ai = input.promotions
    .filter((p) => p.id !== playerPromotionId)
    .toSorted((a, b) => b.prestige - a.prestige);

  const offerFor = (w: Wrestler, p: Promotion) => ({
    type: 'Exclusive' as const,
    wagePerMonth: askingWage(w, p, 'Exclusive', AI.contractLength),
    lengthWeeks: AI.contractLength,
  });
  const affords = (p: Promotion, wage: number) => p.money >= wage * AI.affordMonths;

  for (const promotion of ai) {
    // 1. Reînnoiri (cei mai populari întâi).
    const expiring = contracts
      .filter((c) => c.promotionId === promotion.id && weeksRemaining(c, week) <= AI.renewWithinWeeks)
      .map((c) => byId.get(c.wrestlerId))
      .filter((w): w is Wrestler => w !== undefined && w.popularity >= AI.releaseBelowPopularity)
      .toSorted((a, b) => b.popularity - a.popularity);
    for (const w of expiring) {
      const offer = offerFor(w, promotion);
      if (!affords(promotion, offer.wagePerMonth)) continue;
      contracts = signContract(contracts, w.id, promotion.id, offer, week);
      events.push({ week, promotionId: promotion.id, wrestlerId: w.id, kind: 'renewed', wagePerMonth: offer.wagePerMonth });
    }

    // 2. Un agent liber, dacă rosterul e sub țintă.
    const rosterSize = contracts.filter((c) => c.promotionId === promotion.id).length;
    if (rosterSize >= AI.rosterTarget) continue;
    const taken = contractedIds(contracts);
    const pick = wrestlers
      .filter((w) => !taken.has(w.id))
      .toSorted((a, b) => b.popularity - a.popularity)
      .find((w) => affords(promotion, offerFor(w, promotion).wagePerMonth));
    if (!pick) continue;
    const offer = offerFor(pick, promotion);
    contracts = signContract(contracts, pick.id, promotion.id, offer, week);
    events.push({ week, promotionId: promotion.id, wrestlerId: pick.id, kind: 'signed', wagePerMonth: offer.wagePerMonth });
  }

  return { contracts, events };
}

/** Știrile `left` pentru contractele AI care au expirat (wrestlerul devine agent liber). */
export function aiDepartures(expired: readonly Contract[], playerPromotionId: string, week: number): WorldEvent[] {
  return expired
    .filter((c) => c.promotionId !== playerPromotionId)
    .map((c) => ({ week, promotionId: c.promotionId, wrestlerId: c.wrestlerId, kind: 'left' as const }));
}
