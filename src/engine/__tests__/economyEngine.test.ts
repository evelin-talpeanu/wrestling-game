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
    expect(baseDemand(50, 70, 'TV')).toBe(50 * ECONOMY.fansPerPrestige + 70 * ECONOMY.fansPerStar);
    expect(baseDemand(50, 70, 'PPV')).toBe(baseDemand(50, 70, 'TV') * 2.5);
    expect(demandAt(1000, ECONOMY.referencePrice)).toBe(1000);
    expect(demandAt(1000, 40)).toBeLessThan(500);
    expect(demandAt(1000, 10)).toBeGreaterThan(2000);
    expect(clampPrice(1)).toBe(ECONOMY.minPrice);
    expect(clampPrice(1000)).toBe(ECONOMY.maxPrice);
  });

  it('attendance is capped by the venue', () => {
    const f = financeFor('Hall', 20, 5000, 50, 'TV', 0);
    expect(f.attendance).toBe(VENUES.Hall.capacity);
    expect(f.demand).toBe(5000);
    expect(f.tickets).toBe(VENUES.Hall.capacity * 20);
    expect(f.merch).toBe(VENUES.Hall.capacity * ECONOMY.merchPerFan);
    expect(f.venueRent).toBe(VENUES.Hall.rent);
    expect(showProfit(f)).toBe(f.tickets + f.merch - f.production - f.venueRent);
  });

  it('picks the most profitable venue for the crowd', () => {
    expect(bestVenue(300, 30, 'TV')).toBe('Hall');
    expect(bestVenue(2600, 80, 'TV')).toBe('Theater');
    expect(bestVenue(9000, 90, 'TV')).toBe('Arena');
    expect(bestVenue(30000, 90, 'PPV')).toBe('Stadium');
  });

  it('a show uses the chosen venue and price, and keeps the TV money', () => {
    const promotion = { ...makePromotion(0.6), prestige: 50 };
    const f = calculateShowFinance({ ...show, venueId: 'Arena', ticketPrice: 35 }, wrestlers, promotion);
    expect(f.venueId).toBe('Arena');
    expect(f.ticketPrice).toBe(35);
    expect(f.broadcast).toBe(50 * 40 + 60 * 20); // streaming (Faza 17)
    expect(f.broadcastSource).toBe('Own');
    const auto = calculateShowFinance(show, wrestlers, promotion);
    expect(auto.ticketPrice).toBe(ECONOMY.referencePrice);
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
