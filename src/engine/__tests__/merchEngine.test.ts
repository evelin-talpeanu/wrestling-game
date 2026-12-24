import { describe, expect, it } from 'vitest';
import type { Contract, Promotion } from '@/types/game';
import {
  aiMerchMoves,
  changeMerchLevel,
  MERCH,
  merchChangeCost,
  merchLevelOf,
  onlineSales,
  showMerchFactor,
  topSellers,
  weeklyMerch,
} from '../merchEngine';
import { makePromotion, makeWrestler } from './fixtures';

const promo = (id: string, extra: Partial<Promotion> = {}): Promotion => ({ ...makePromotion(0.5), id, prestige: 50, money: 100_000, ...extra });
const contract = (wrestlerId: string, promotionId = 'p'): Contract => ({ id: `c-${wrestlerId}`, wrestlerId, promotionId, type: 'Exclusive', wagePerMonth: 1000, expiresWeek: 99 });
const roster = [60, 60, 60, 60, 60, 10].map((pop, i) => makeWrestler(`w${i}`, { popularity: pop }));
const contracts = roster.map((w) => contract(w.id));

describe('merchandise levels', () => {
  it('defaults to Basic and scales show sales', () => {
    expect(merchLevelOf({})).toBe(1);
    expect(showMerchFactor({})).toBe(1);
    expect(showMerchFactor({ merchLevel: 0 })).toBe(0);
    expect(showMerchFactor({ merchLevel: 4 })).toBe(3);
  });

  it('online sales come from the five most popular wrestlers', () => {
    expect(topSellers('p', roster, contracts).map((w) => w.id)).toEqual(['w0', 'w1', 'w2', 'w3', 'w4']);
    const sellers = topSellers('p', roster, contracts);
    expect(onlineSales(1, 50, sellers)).toBe(0);
    expect(onlineSales(2, 50, sellers)).toBe(60 * 50 * 30);
    expect(onlineSales(3, 50, [])).toBe(0);
  });

  it('weekly settlement: online minus cost; children and Basic are skipped', () => {
    const out = weeklyMerch([promo('p', { merchLevel: 2, prestige: 60 }), promo('kid', { parentId: 'p', merchLevel: 4 }), promo('q')], roster, contracts);
    expect(out.results).toEqual({ p: { online: 108_000, cost: 90_000 } });
    expect(out.promotions[0]?.money).toBe(118_000);
    expect(out.promotions[1]?.money).toBe(100_000);
  });

  it('changing level: prestige gate, set-up cost going up, free going down', () => {
    expect(merchChangeCost(1, 3)).toBe(480_000);
    expect(merchChangeCost(3, 1)).toBe(0);
    expect(changeMerchLevel(promo('p', { prestige: 30 }), 3)).toMatch(/prestige 35/);
    expect(changeMerchLevel(promo('p', { money: 30_000 }), 3)).toMatch(/money/);
    const up = changeMerchLevel(promo('p', { money: 1_000_000 }), 3);
    expect(typeof up === 'string' ? up : up.promotion).toMatchObject({ merchLevel: 3, money: 520_000 });
    const down = changeMerchLevel(promo('p', { merchLevel: 3, prestige: 10 }), 0);
    expect(typeof down === 'string' ? down : down.cost).toBe(0);
  });

  it('AI moves up to the best level that pays for itself and back down when it does not', () => {
    const small = [30, 30, 30, 30, 30].map((pop, i) => makeWrestler(`m${i}`, { popularity: pop }));
    const smallContracts = small.map((w) => contract(w.id));
    // Prestigiu 30: Standard 30 × 30 × 30 = 27,000 < 90,000 → rămâne Basic; jucătorul nu e atins.
    const [ai, player] = aiMerchMoves([promo('p', { prestige: 30 }), promo('me')], 'me', small, smallContracts);
    expect(merchLevelOf(ai ?? {})).toBe(1);
    expect(player?.merchLevel).toBeUndefined();
    // Prestigiu 85, vedete de 60: Global 60 × 85 × 120 = 612,000 >= 600,000 și are bani → Global.
    const rich = aiMerchMoves([promo('p', { prestige: 85, money: 10_000_000 })], 'me', roster, contracts)[0];
    expect(rich?.merchLevel).toBe(4);
    expect(rich?.money).toBe(10_000_000 - 1_200_000);
    // Fără bani de pornire (3 × 1,200,000), alege cel mai bun nivel pe care și-l permite.
    expect(aiMerchMoves([promo('p', { prestige: 85, money: 2_000_000 })], 'me', roster, contracts)[0]?.merchLevel).toBe(3);
    // Premium cu vedete de 30 și prestigiu 40: 30 × 40 × 60 = 72,000 < 240,000 → coboară un nivel.
    const fallen = aiMerchMoves([promo('p', { merchLevel: 3, prestige: 40 })], 'me', small, smallContracts)[0];
    expect(fallen?.merchLevel).toBe(2);
  });

  it('each level has its stage: a bigger line only wins with enough prestige', () => {
    // Vedete de 76 (ca CHW la start); câștigul online minus cost, fără vânzările de la show.
    const stars = [76, 76, 76, 76, 76].map((pop, i) => makeWrestler(`s${i}`, { popularity: pop }));
    const best = (prestige: number) => {
      const net = MERCH.levels.map((l, i) => onlineSales(i, prestige, stars) - l.weeklyCost);
      return MERCH.levels[net.indexOf(Math.max(...net))]?.name;
    };
    expect(best(45)).toBe('Standard');
    expect(best(70)).toBe('Premium');
    expect(best(90)).toBe('Global');
  });
});
