import type { RivalOffer } from '@/types/contract';
import type { BookingStyle, Contract, Feud, Promotion, RegionId, Segment, Show, ShowRival, ShowType, Stipulation, Title } from '@/types/game';
import type { WorldEvent } from '@/types/world';
import { WORLD_II } from './balance';
import { DAYS_PER_WEEK, firstDayOfWeek } from './calendar';
import { homeRegion } from './regionEngine';

export { WORLD_II } from './balance';

// ─── Stiluri de booking AI ────────────────────────────────────────────────

/** Stilul unei promoții: cel salvat, altfel dedus din product (workrate, poveste, staruri). */
export function bookingStyleOf(promotion: Promotion): BookingStyle {
  if (promotion.bookingStyle) return promotion.bookingStyle;
  const w = promotion.product.inRingWeight;
  if (w >= WORLD_II.workrateFrom) return 'Workrate';
  if (w <= WORLD_II.starsUntil) return 'Stars';
  return 'Story';
}

/** Stipulația Main Event-ului AI la un PPV, după stil. */
export const PPV_STIPULATION: Record<BookingStyle, Stipulation> = { Workrate: 'Ladder', Story: 'Cage', Stars: 'NoDQ' };

const isFeudMatch = (s: Segment, feud: Feud | undefined) =>
  feud !== undefined && feud.wrestlerIds.every((id) => s.participantIds.includes(id));

/**
 * Aplică stilul pe un card AI (ultimul segment = Main Event):
 * - Workrate: Main Event-ul primește `StealTheShow` și `workrateExtraMinutes` minute în plus;
 * - Story: meciurile feud-ului primesc `Story`;
 * - Stars: meciurile de cel mult 8 minute primesc `ShortAndSweet`.
 * La un PPV, Main Event-ul singles primește stipulația stilului (`PPV_STIPULATION`).
 */
export function styleAiCard(segments: readonly Segment[], style: BookingStyle, type: ShowType, feud?: Feud): Segment[] {
  const mainIndex = segments.findLastIndex((s) => s.type === 'Match');
  return segments.map((s, i) => {
    if (s.type !== 'Match') return s;
    let next: Segment = s;
    if (style === 'Workrate' && i === mainIndex) {
      next = { ...next, aim: 'StealTheShow', durationMinutes: next.durationMinutes + WORLD_II.workrateExtraMinutes };
    }
    if (style === 'Story' && isFeudMatch(s, feud)) next = { ...next, aim: 'Story' };
    if (style === 'Stars' && s.durationMinutes <= 8) next = { ...next, aim: 'ShortAndSweet' };
    if (type === 'PPV' && i === mainIndex && !s.sides) next = { ...next, stipulation: PPV_STIPULATION[style] };
    return next;
  });
}

// ─── Competiție ──────────────────────────────────────────────────────────

/** Ziua în care rulează show-ul AI al unei săptămâni (duminica). */
export function aiShowDay(week: number): number {
  return firstDayOfWeek(week) + DAYS_PER_WEEK - 1;
}

/** Un show planificat (sau rulat), pentru căutarea concurenței. */
export interface ScheduledShow {
  promotionId: string;
  day: number;
  region: RegionId;
  type?: ShowType;
}

/** Show-urile AI planificate în săptămâna `week` (fiecare promoție AI, acasă, duminica). */
export function plannedAiShows(promotions: readonly Promotion[], playerPromotionId: string, week: number): ScheduledShow[] {
  return promotions
    .filter((p) => p.id !== playerPromotionId)
    .map((p) => ({ promotionId: p.id, day: aiShowDay(week), region: homeRegion(p) }));
}

/** Show-ul concurent cel mai prestigios din aceeași zi și regiune (house show-urile nu contează). */
export function rivalShow(
  promotionId: string,
  day: number,
  region: RegionId,
  shows: readonly ScheduledShow[],
  promotions: readonly Promotion[],
): ShowRival | undefined {
  // Mama și filialele ei nu-și fac concurență.
  const rootOf = (id: string) => promotions.find((p) => p.id === id)?.parentId ?? id;
  const family = rootOf(promotionId);
  return shows
    .filter((s) => rootOf(s.promotionId) !== family && s.day === day && s.region === region && s.type !== 'House')
    .map((s) => promotions.find((p) => p.id === s.promotionId))
    .filter((p): p is Promotion => p !== undefined)
    .toSorted((a, b) => b.prestige - a.prestige)
    .map((p) => ({ promotionId: p.id, prestige: p.prestige }))[0];
}

/** Cât din public rămâne cu un concurent: `1 - rivalDemandCut × rival / (prestige + rival)`. */
export function rivalShare(prestige: number, rival: ShowRival | undefined): number {
  if (!rival) return 1;
  const total = prestige + rival.prestige;
  return total <= 0 ? 1 - WORLD_II.rivalDemandCut / 2 : 1 - (WORLD_II.rivalDemandCut * rival.prestige) / total;
}

// ─── Știri ───────────────────────────────────────────────────────────────

/**
 * Știrile unui show: rezultatul Main Event-ului (ultimul meci cu câștigător) și titlurile care și-au schimbat
 * campionul (comparând titlurile promoției de dinainte și de după show).
 */
export function showNews(show: Show, titlesBefore: readonly Title[], titlesAfter: readonly Title[]): WorldEvent[] {
  const news: WorldEvent[] = [];
  const main = show.segments.findLast((s) => s.type === 'Match' && s.winnerId !== undefined);
  if (main?.winnerId !== undefined) {
    const winners = main.sides?.find((side) => side.includes(main.winnerId ?? '')) ?? [main.winnerId];
    news.push({
      week: show.week,
      promotionId: show.promotionId,
      wrestlerId: main.winnerId,
      kind: 'result',
      showName: show.name,
      opponentIds: main.participantIds.filter((id) => !winners.includes(id)),
      ...(show.overallRating !== undefined ? { rating: show.overallRating } : {}),
    });
  }
  for (const after of titlesAfter) {
    if (after.promotionId !== show.promotionId) continue;
    const before = titlesBefore.find((t) => t.id === after.id);
    const holder = after.holderIds[0];
    if (holder === undefined || (before && before.holderIds.join() === after.holderIds.join())) continue;
    news.push({ week: show.week, promotionId: show.promotionId, wrestlerId: holder, kind: 'titleChange', titleId: after.id });
  }
  return news;
}

/**
 * Zvonurile: fiecare ofertă rivală nouă (care nu era în `before`) devine o știre. Promoția știrii = cea a
 * contractului actual al wrestlerului (agenții liberi: promoția interesată).
 */
export function rumourNews(
  before: readonly RivalOffer[],
  after: readonly RivalOffer[],
  contracts: readonly Contract[],
  week: number,
): WorldEvent[] {
  const key = (o: RivalOffer) => `${o.wrestlerId}|${o.promotionId}`;
  const old = new Set(before.map(key));
  return after
    .filter((o) => !old.has(key(o)))
    .map((o) => ({
      week,
      promotionId: contracts.find((c) => c.wrestlerId === o.wrestlerId)?.promotionId ?? o.promotionId,
      wrestlerId: o.wrestlerId,
      kind: 'rumour' as const,
      otherPromotionId: o.promotionId,
    }));
}

/** Clasamentul săptămânii: cea mai bună notă a fiecărei promoții (show-uri TV / PPV), descrescător. */
export function ratingsWar(shows: readonly Show[], week: number): { promotionId: string; rating: number; showName: string }[] {
  const best = new Map<string, Show>();
  for (const s of shows) {
    if (s.week !== week || s.type === 'House' || s.overallRating === undefined) continue;
    const current = best.get(s.promotionId);
    if (!current || (current.overallRating ?? 0) < s.overallRating) best.set(s.promotionId, s);
  }
  return [...best.values()]
    .map((s) => ({ promotionId: s.promotionId, rating: s.overallRating ?? 0, showName: s.name }))
    .toSorted((a, b) => b.rating - a.rating);
}
