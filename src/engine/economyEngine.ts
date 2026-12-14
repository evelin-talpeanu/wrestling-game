import { showMerchFactor } from './merchEngine';
import { companySize } from './sizeEngine';
import { SIZE } from './balance';
import {
  VENUE_IDS,
  type LedgerEntry,
  type Promotion,
  type Show,
  type ShowFinance,
  type ShowType,
  type VenueId,
  type Wrestler,
} from '@/types/game';
import { ECONOMY, VENUES } from './balance';
import { rivalShare } from './worldEngine';
import { broadcastIncome } from './broadcastEngine';
import { dateOfDay, formatCalendar, MONTHS, weekOfDay } from './calendar';

export { ECONOMY, VENUES } from './balance';

/** Prețul biletului, rotunjit și limitat la [minPrice, maxPrice]. */
export function clampPrice(price: number): number {
  if (!Number.isFinite(price)) return ECONOMY.referencePrice;
  return Math.max(ECONOMY.minPrice, Math.min(ECONOMY.maxPrice, Math.round(price)));
}

/** Puterea de star a cardului: media celor mai populari `starCount` participanți (popularitatea primită e deja regională). */
export function starPower(show: Pick<Show, 'segments'>, wrestlers: readonly Wrestler[]): number {
  const ids = new Set(show.segments.flatMap((s) => s.participantIds));
  const pops = wrestlers
    .filter((w) => ids.has(w.id))
    .map((w) => w.popularity)
    .toSorted((a, b) => b - a)
    .slice(0, ECONOMY.starCount);
  return pops.length === 0 ? 0 : pops.reduce((a, b) => a + b, 0) / pops.length;
}

/** Câți fani ar cumpăra bilet la prețul de referință. */
export function baseDemand(prestige: number, star: number, type: ShowType): number {
  return (prestige * ECONOMY.fansPerPrestige + star * ECONOMY.fansPerStar) * ECONOMY.demandMultiplier[type];
}

/** Cererea la un anumit preț: scade când prețul urcă peste referință (elasticitate 1.3). */
export function demandAt(base: number, price: number): number {
  return Math.round(base * Math.pow(ECONOMY.referencePrice / clampPrice(price), ECONOMY.priceElasticity));
}

/** Banii unui show într-o sală, la un preț. `broadcast` = venitul din televiziune (formula din §6.4 × tipul show-ului). */
export function financeFor(
  venueId: VenueId,
  price: number,
  base: number,
  star: number,
  type: ShowType,
  broadcast: number,
): ShowFinance {
  const venue = VENUES[venueId];
  const ticketPrice = clampPrice(price);
  const demand = demandAt(base, ticketPrice);
  const attendance = Math.min(venue.capacity, demand);
  return {
    venueId,
    ticketPrice,
    capacity: venue.capacity,
    demand,
    attendance,
    tickets: attendance * ticketPrice,
    merch: Math.round(attendance * ECONOMY.merchPerFan * (star / 50)),
    broadcast,
    production: ECONOMY.production[type],
    venueRent: venue.rent,
  };
}

/** Profitul unui show înainte de salarii. */
export function showProfit(f: ShowFinance): number {
  return f.tickets + f.merch + f.broadcast - f.production - f.venueRent;
}

/** Sala cu cel mai mare profit la prețul de referință (folosită de AI, house shows și ca recomandare). */
export function bestVenue(base: number, star: number, type: ShowType): VenueId {
  let best: VenueId = 'Hall';
  let bestProfit = -Infinity;
  for (const id of VENUE_IDS) {
    const profit = showProfit(financeFor(id, ECONOMY.referencePrice, base, star, type, 0));
    if (profit > bestProfit) {
      best = id;
      bestProfit = profit;
    }
  }
  return best;
}

/**
 * Banii unui show simulat: bilete (sală × cerere × preț), merchandise, televiziune, producție și chiria sălii.
 * `wrestlers` au popularitatea din regiunea show-ului (Faza 15).
 */
export function calculateShowFinance(show: Show, wrestlers: readonly Wrestler[], promotion: Promotion): ShowFinance {
  const type = show.type ?? 'TV';
  const star = starPower(show, wrestlers);
  const full = baseDemand(promotion.prestige, star, type);
  // Faza 19: un show concurent în aceeași zi și regiune ia o parte din public (și din cumpărările PPV).
  const base = full * rivalShare(promotion.prestige, show.rival);
  const lost = Math.round(full - base);
  // Faza 17: contract TV, streaming sau cumpărări PPV (cererea PPV = cererea de bilete la prețul de referință).
  const income = broadcastIncome(type, promotion, show.overallRating ?? 0, base);
  const finance = financeFor(show.venueId ?? bestVenue(base, star, type), show.ticketPrice ?? ECONOMY.referencePrice, base, star, type, income.amount);
  return {
    ...finance,
    // Mărimea companiei: producția costă mai mult la companiile mari.
    production: Math.round(finance.production * SIZE.production[companySize(promotion)]),
    // Merchandising: nivelul promoției înmulțește vânzările de la show.
    merch: Math.round(finance.merch * showMerchFactor(promotion)),
    broadcastSource: income.source,
    ...(income.ppvBuys !== undefined ? { ppvBuys: income.ppvBuys } : {}),
    ...(lost > 0 ? { lostToRival: lost } : {}),
  };
}

/** Intrările de registru ale unui show (venituri pozitive, costuri negative; sumele zero se omit). */
export function ledgerForShow(show: Show, day: number): LedgerEntry[] {
  const f = show.finance;
  if (!f) return [];
  const label = show.name;
  const entries: LedgerEntry[] = [
    { day, category: 'Tickets', amount: f.tickets, label },
    { day, category: 'Merchandise', amount: f.merch, label },
    { day, category: 'Broadcast', amount: f.broadcast, label: f.broadcastSource ? `${label} · ${f.broadcastSource}` : label },
    { day, category: 'Production', amount: -f.production, label },
    { day, category: 'Venue', amount: -f.venueRent, label: `${label} · ${VENUES[f.venueId].name}` },
  ];
  return entries.filter((e) => e.amount !== 0);
}

/** Totalurile pe categorii ale unor intrări. */
export function totalsByCategory(entries: readonly LedgerEntry[]): Partial<Record<LedgerEntry['category'], number>> {
  const totals: Partial<Record<LedgerEntry['category'], number>> = {};
  for (const e of entries) totals[e.category] = (totals[e.category] ?? 0) + e.amount;
  return totals;
}

/** Un rând de raport financiar: totalurile pe categorii și profitul net al unei perioade. */
export interface FinanceRow {
  key: number;
  label: string;
  totals: Partial<Record<LedgerEntry['category'], number>>;
  income: number;
  expenses: number;
  net: number;
}

function report(entries: readonly LedgerEntry[], keyOf: (day: number) => number, labelOf: (key: number) => string): FinanceRow[] {
  const groups = new Map<number, LedgerEntry[]>();
  for (const e of entries) {
    const key = keyOf(e.day);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.entries()]
    .toSorted(([a], [b]) => b - a)
    .map(([key, list]) => {
      const income = list.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
      const expenses = list.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0);
      return { key, label: labelOf(key), totals: totalsByCategory(list), income, expenses, net: income - expenses };
    });
}

/** Raportul pe săptămâni (cea mai recentă prima). */
export function weeklyReport(entries: readonly LedgerEntry[]): FinanceRow[] {
  return report(entries, weekOfDay, formatCalendar);
}

/** Raportul pe luni calendaristice (cea mai recentă prima). */
export function monthlyReport(entries: readonly LedgerEntry[]): FinanceRow[] {
  return report(
    entries,
    (day) => {
      const d = dateOfDay(day);
      return d.year * 12 + (d.month - 1);
    },
    (key) => `${MONTHS[key % 12] ?? ''} ${Math.floor(key / 12)}`,
  );
}
