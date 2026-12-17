import { describe, expect, it } from 'vitest';
import type { Show } from '@/types/game';
import {
  baseDemand,
  bestVenue,
  calculateShowFinance,
  clampPrice,
  demandAt,
  ECONOMY,
  financeFor,
  ledgerForShow,
  monthlyReport,
  weeklyReport,
  showProfit,
  starPower,
  totalsByCategory,
  VENUES,
  applyDebt,
  ppvDemand,
  aiDividends,
  referencePrice,
} from '../economyEngine';
import { makePromotion, makeWrestler } from './fixtures';

const wrestlers = [
  makeWrestler('a', { popularity: 80 }),
  makeWrestler('b', { popularity: 60 }),
  makeWrestler('c', { popularity: 40 }),
];
const segment = { id: 's', type: 'Match' as const, participantIds: ['a', 'b'], durationMinutes: 10, roadAgentNotes: [], rating: 60 };
const show: Show = { id: 'x', name: 'Test Show', week: 1, promotionId: 'p', segments: [segment], overallRating: 60 };

describe('economyEngine', () => {
  it('star power = average of the most popular performers on the card', () => {
    expect(starPower(show, wrestlers)).toBe(70);
    expect(starPower({ segments: [] }, wrestlers)).toBe(0);
  });

  it('demand grows with prestige, stars and show type; falls with price', () => {
    expect(baseDemand(50, 70, 'TV')).toBeCloseTo(85 * Math.exp(50 / 18.5) * (0.6 + 70 / 125));
    // Scară reală: un indie ~250 de spectatori, o companie de 45 ~1,000, una de 72 ~4,000, una de 90 ~11,000.
    expect(Math.round(baseDemand(20, 30, 'TV'))).toBeGreaterThan(200);
    expect(Math.round(baseDemand(20, 30, 'TV'))).toBeLessThan(300);
    expect(Math.round(baseDemand(72, 60, 'TV'))).toBeGreaterThan(3500);
    expect(Math.round(baseDemand(90, 70, 'TV'))).toBeGreaterThan(10000);
    expect(bestVenue(baseDemand(20, 30, 'TV'), 30, 'TV', referencePrice(20))).toBe('Hall');
    expect(bestVenue(baseDemand(50, 60, 'TV'), 60, 'TV', referencePrice(50))).toBe('Theater');
    expect(bestVenue(baseDemand(90, 80, 'TV'), 80, 'TV', referencePrice(90))).toBe('Arena');
    expect(referencePrice(45)).toBe(42);
    expect(ppvDemand(50, 70, 'PPV')).toBe(baseDemand(50, 70, 'PPV'));
    expect(baseDemand(50, 70, 'PPV')).toBe(baseDemand(50, 70, 'TV') * 2.5);
    expect(demandAt(1000, 20, 20)).toBe(1000);
    expect(demandAt(1000, 40, 20)).toBeLessThan(500);
    expect(demandAt(1000, 10, 20)).toBeGreaterThan(2000);
    expect(clampPrice(1)).toBe(ECONOMY.minPrice);
    expect(clampPrice(1000)).toBe(ECONOMY.maxPrice);
  });

  it('AI companies pay out 25% of the money above their size reserve each week', () => {
    const rich = { ...makePromotion(0.6), id: 'ai', prestige: 70, money: 100_000_000 }; // Huge: rezervă 80M
    const me = { ...makePromotion(0.6), id: 'me', prestige: 70, money: 100_000_000 };
    const kid = { ...makePromotion(0.6), id: 'kid', parentId: 'ai', prestige: 70, money: 100_000_000 };
    const poor = { ...makePromotion(0.6), id: 'poor', prestige: 70, money: 1_000_000 };
    const [a, b, c, d] = aiDividends([rich, me, kid, poor], 'me');
    expect(a?.money).toBe(100_000_000 - 5_000_000);
    expect(b?.money).toBe(100_000_000);
    expect(c?.money).toBe(100_000_000);
    expect(d?.money).toBe(1_000_000);
  });
  it('attendance is capped by the venue', () => {
    const f = financeFor('Hall', 20, 5000, 50, 'TV', 0, 20);
    expect(f.attendance).toBe(VENUES.Hall.capacity);
    expect(f.demand).toBe(5000);
    expect(f.tickets).toBe(VENUES.Hall.capacity * 20);
    expect(f.merch).toBe(VENUES.Hall.capacity * ECONOMY.merchPerFan);
    expect(f.venueRent).toBe(VENUES.Hall.rent);
    expect(showProfit(f)).toBe(f.tickets + f.merch - f.production - f.venueRent);
  });

  it('picks the most profitable venue for the crowd', () => {
    expect(bestVenue(300, 30, 'TV', 30)).toBe('Hall');
    expect(bestVenue(2600, 80, 'TV', 45)).toBe('Theater');
    expect(bestVenue(12000, 90, 'TV', 65)).toBe('Arena');
    expect(bestVenue(60000, 90, 'PPV', 70)).toBe('Stadium');
  });

  it('a show uses the chosen venue and price, and keeps the TV money', () => {
    const promotion = { ...makePromotion(0.6), prestige: 50 };
    const f = calculateShowFinance({ ...show, venueId: 'Arena', ticketPrice: 35 }, wrestlers, promotion);
    expect(f.venueId).toBe('Arena');
    expect(f.ticketPrice).toBe(35);
    expect(f.broadcast).toBe(Math.round(200 * Math.pow(5, 3) + 60 * 100)); // streaming propriu
    expect(f.broadcastSource).toBe('Own');
    const auto = calculateShowFinance(show, wrestlers, promotion);
    expect(auto.ticketPrice).toBe(referencePrice(50));
  });

  it('ledger lines: income positive, costs negative, totals by category', () => {
    const promotion = { ...makePromotion(0.6), prestige: 50 };
    const finance = calculateShowFinance(show, wrestlers, promotion);
    const entries = ledgerForShow({ ...show, finance }, 10);
    const totals = totalsByCategory(entries);
    expect(totals.Tickets).toBe(finance.tickets);
    expect(totals.Production).toBe(-finance.production);
    expect(totals.Venue).toBe(-finance.venueRent);
    expect(ledgerForShow(show, 10)).toEqual([]);
  });

  it('groups the ledger by week and by month, newest first', () => {
    // Ziua 1 = luni 1 ianuarie 1990; ziua 31 = 31 ianuarie; ziua 32 = 1 februarie.
    const entries = [
      { day: 1, category: 'Tickets' as const, amount: 1000, label: 'a' },
      { day: 7, category: 'Wages' as const, amount: -400, label: 'w' },
      { day: 31, category: 'Merchandise' as const, amount: 200, label: 'b' },
      { day: 32, category: 'Venue' as const, amount: -100, label: 'c' },
    ];
    const weeks = weeklyReport(entries);
    expect(weeks.map((w) => w.key)).toEqual([5, 1]);
    expect(weeks[1]).toMatchObject({ income: 1000, expenses: 400, net: 600, label: 'week of 1 Jan 1990' });
    const months = monthlyReport(entries);
    expect(months.map((m) => m.label)).toEqual(['February 1990', 'January 1990']);
    expect(months[1]?.net).toBe(800);
    expect(months[1]?.totals.Merchandise).toBe(200);
  });
});

describe('debt', () => {
  it('a parent company in the red loses prestige; its wrestlers (and the child’s) lose morale', () => {
    const broke = { ...makePromotion(0.5), id: 'b', money: -10, prestige: 40 };
    const kid = { ...makePromotion(0.5), id: 'k', parentId: 'b', money: -5, prestige: 20 };
    const fine = { ...makePromotion(0.5), id: 'f', money: 10, prestige: 40 };
    const ws = [makeWrestler('a', { morale: 50 }), makeWrestler('c', { morale: 50 }), makeWrestler('d', { morale: 50 })];
    const out = applyDebt([broke, kid, fine], ws, [{ wrestlerId: 'a', promotionId: 'b' }, { wrestlerId: 'c', promotionId: 'k' }, { wrestlerId: 'd', promotionId: 'f' }]);
    expect(out.indebted).toEqual(['b']);
    expect(out.promotions.map((p) => p.prestige)).toEqual([39, 20, 40]);
    expect(out.wrestlers.map((w) => w.morale)).toEqual([49, 49, 50]);
  });
});
