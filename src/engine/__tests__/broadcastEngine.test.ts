import { describe, expect, it } from 'vitest';
import type { Promotion } from '@/types/game';
import {
  aiBroadcastDeals,
  applyTvRating,
  broadcastIncome,
  freeRegions,
  monthsToWeeks,
  ppvBuysFor,
  quoteDeal,
  signMediaDeal,
  signSponsor,
  sponsorOffers,
  weeklyBroadcasting,
} from '../broadcastEngine';
import { makePromotion } from './fixtures';

const promo = (id: string, prestige: number, extra: Partial<Promotion> = {}): Promotion => ({
  ...makePromotion(0.6),
  id,
  prestige,
  money: 0,
  ...extra,
});

function sign(p: Promotion, all: Promotion[], ...args: Parameters<typeof signMediaDeal> extends [unknown, unknown, ...infer R] ? R : never): Promotion {
  const r = signMediaDeal(p, all, ...args);
  if (typeof r === 'string') throw new Error(r);
  return r;
}

describe('broadcastEngine: media deals', () => {
  it('pays more for a better-known partner, more regions and shorter deals', () => {
    expect(monthsToWeeks(1)).toBe(4);
    expect(monthsToWeeks(60)).toBe(260);
    // 10,000,000 × 0.85 × 0.35 × 0.6³ × 1 = 642,600 → 643,000
    expect(quoteDeal('Vortex', ['NorthAmerica'], 12, 60)).toBe(643_000);
    expect(quoteDeal('Vortex', ['NorthAmerica'], 12, 59)).toBeUndefined();
    const one = quoteDeal('StreamVault', ['NorthAmerica'], 12, 60) ?? 0;
    const world = quoteDeal('StreamVault', ['NorthAmerica', 'LatinAmerica', 'Europe', 'Asia', 'Oceania'], 12, 60) ?? 0;
    expect(world).toBeGreaterThan(one * 2.5);
    expect(quoteDeal('Vortex', ['NorthAmerica'], 1, 60)).toBeGreaterThan(quoteDeal('Vortex', ['NorthAmerica'], 60, 60) ?? 0);
    expect(quoteDeal('SkyBox', ['NorthAmerica'], 12, 40)).toBe(35); // $50 × 0.7
  });

  it('a partner gives each region to one promotion; a promotion has one deal per type per region', () => {
    const rival = sign(promo('r', 70), [], 'StreamVault', ['Europe'], 12, 1);
    const me = promo('p', 70);
    expect(freeRegions('StreamVault', me, [rival])).toEqual(['NorthAmerica', 'LatinAmerica', 'Asia', 'Oceania']);
    const signed = sign(me, [rival], 'StreamVault', ['NorthAmerica', 'Asia'], 24, 1);
    expect(signed.mediaDeals?.[0]?.endWeek).toBe(104);
    // Alt streaming nu mai poate lua America de Nord pentru aceeași promoție; un canal TV poate.
    expect(freeRegions('PlayWave', signed, [rival])).toEqual(['LatinAmerica', 'Europe']);
    expect(freeRegions('Vortex', signed, [rival])).toEqual(['NorthAmerica']);
    expect(signMediaDeal(signed, [rival], 'StreamVault', ['Europe'], 12, 1)).toBeTypeOf('string');
    expect(signMediaDeal(me, [], 'StreamVault', [], 12, 1)).toBeTypeOf('string');
  });

  it('TV shows earn every TV and streaming fee; PPVs earn per buy through distributors; otherwise own media', () => {
    let p = promo('p', 60);
    expect(broadcastIncome('TV', p, 50, 0)).toEqual({ amount: 200 * 6 ** 3 + 50 * 100, source: 'Own' });
    expect(broadcastIncome('PPV', p, 50, 1000)).toEqual({ amount: 2000 * 30, source: 'Own', ppvBuys: 2000 });
    p = sign(p, [], 'Vortex', ['NorthAmerica'], 12, 1);
    p = sign(p, [], 'PlayWave', ['Europe'], 12, 1);
    p = sign(p, [], 'SkyBox', ['NorthAmerica', 'LatinAmerica'], 12, 1);
    const fees = (p.mediaDeals ?? []).filter((d) => d.partnerId !== 'SkyBox').reduce((s, d) => s + d.fee, 0);
    expect(broadcastIncome('TV', p, 50, 0)).toEqual({ amount: fees, source: 'Deals' });
    const ppv = p.mediaDeals?.find((d) => d.partnerId === 'SkyBox');
    const buys = ppv ? ppvBuysFor(ppv, 1000) : 0;
    expect(buys).toBe(Math.round(1000 * 8 * 0.7 * 0.47));
    expect(broadcastIncome('PPV', p, 50, 1000)).toEqual({ amount: buys * (ppv?.fee ?? 0), source: 'Deals', ppvBuys: buys });
    expect(broadcastIncome('House', p, 50, 1000).amount).toBe(0);
  });

  it('three TV shows under a partner minimum end that deal only', () => {
    let p = sign(promo('p', 60), [], 'Vortex', ['NorthAmerica'], 12, 1); // minim 55
    p = sign(p, [], 'Metro', ['Europe'], 12, 1); // minim 30
    p = applyTvRating(p, 'TV', 40);
    p = applyTvRating(p, 'PPV', 10); // doar show-urile TV contează
    p = applyTvRating(applyTvRating(p, 'TV', 40), 'TV', 40);
    expect(p.mediaDeals?.map((d) => d.partnerId)).toEqual(['Metro']);
  });

  it('deals expire at their end week', () => {
    const p = sign(promo('p', 60), [], 'Metro', ['Europe'], 1, 10);
    expect(weeklyBroadcasting(p, 12).expiredDeals).toEqual([]);
    const ended = weeklyBroadcasting(p, 13);
    expect(ended.expiredDeals).toEqual(['Metro']);
    expect(ended.promotion.mediaDeals).toEqual([]);
  });

  it('sponsors: prestige needed, at most two, pay weekly and leave when the deal ends or prestige drops', () => {
    expect(sponsorOffers(promo('p', 25), [], 1).map((s) => s.sponsorId)).toEqual(['PeakProtein']);
    let p = promo('p', 50);
    for (const id of ['Redline', 'Ironclad'] as const) {
      const r = signSponsor(p, [p], id, 1);
      if (typeof r !== 'string') p = r;
    }
    expect(signSponsor(p, [p], 'PeakProtein', 1)).toBeTypeOf('string');
    const week = weeklyBroadcasting({ ...p, prestige: 39 }, 2);
    expect(week.sponsorIncome).toBe(180_000);
    expect(week.lostSponsors).toEqual(['Redline']);
    expect(weeklyBroadcasting(p, 26).lostSponsors).toEqual(['Redline', 'Ironclad']);
  });

  it('the AI signs a year with the best TV, streaming and PPV partner it can get, and a sponsor', () => {
    const all = aiBroadcastDeals([promo('player', 80), promo('a', 65), promo('b', 50)], 'player', 1);
    expect(all.find((p) => p.id === 'player')?.mediaDeals).toBeUndefined();
    const a = all.find((p) => p.id === 'a');
    expect(a?.mediaDeals?.map((d) => d.partnerId)).toEqual(['Vortex', 'StreamVault', 'GlobeCast']);
    expect(a?.mediaDeals?.every((d) => d.regions.length === 1 && d.regions[0] === 'NorthAmerica')).toBe(true);
    expect(a?.mediaDeals?.every((d) => d.months === 12)).toBe(true);
    const b = all.find((p) => p.id === 'b');
    expect(b?.mediaDeals?.map((d) => d.partnerId)).toEqual(['Summit', 'PlayWave', 'SkyBox']);
    expect(a?.sponsors?.[0]?.sponsorId).toBe('Nimbus');
  });
});
