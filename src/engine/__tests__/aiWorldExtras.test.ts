import { describe, expect, it } from 'vitest';
import type { Contract, Promotion } from '@/types/game';
import { aiFillRoster } from '../careerEngine';
import { aiDiplomacy, aiLoans, aiTrades, chargeSigningBonuses, evaluateTrade, relationKey, swapContracts, tradeValue } from '../companyEngine';
import { aiClausesFor, aiOffer, askingWage, chargeAiClauseCosts, clauseFactor, travelCosts, winBonuses } from '../contractEngine';
import { ageStaff } from '../staffEngine';
import { salesByWrestler, sellerPull } from '../merchEngine';
import type { Show, StaffMember } from '@/types/game';
import { makePromotion, makeWrestler } from './fixtures';

const promo = (id: string, extra: Partial<Promotion> = {}): Promotion => ({ ...makePromotion(0.5), id, prestige: 40, money: 1_000_000, ...extra });
const contract = (wrestlerId: string, promotionId: string): Contract => ({
  id: `c-${wrestlerId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth: 2600,
  expiresWeek: 99,
});

describe('AI uses clauses', () => {
  it('creative control for a major star, iron clad from popularity 70, cheaper wage', () => {
    const p = promo('p', { prestige: 40 });
    const star = makeWrestler('s', { popularity: 80 });
    expect(aiClausesFor(star, p)).toEqual({ creativeControl: true, ironClad: true });
    expect(aiClausesFor(makeWrestler('n', { popularity: 30 }), p)).toBeUndefined();
    const offer = aiOffer(star, p, 52);
    expect(offer.clauses).toMatchObject({ creativeControl: true, ironClad: true });
    expect(offer.wagePerMonth).toBeLessThan(askingWage(star, p, 'Exclusive', 52));
  });
});

describe('AI fills its roster minimum', () => {
  it('signs up to two free agents a week when under the minimum, skipping reserved graduates', () => {
    // Prestigiu 40 = Medium: minimul e 8.
    const p = promo('p');
    const roster = Array.from({ length: 5 }, (_, i) => makeWrestler(`r${i}`));
    const free = [makeWrestler('f1', { popularity: 50 }), makeWrestler('f2', { popularity: 40 }), makeWrestler('f3', { popularity: 30 })];
    const contracts = roster.map((w) => contract(w.id, 'p'));
    const input = { week: 5, playerPromotionId: 'me', promotions: [p, promo('me')], wrestlers: [...roster, ...free], contracts, offers: [] };
    const out = aiFillRoster(input);
    expect(out.events.map((e) => e.wrestlerId)).toEqual(['f1', 'f2']);
    expect(aiFillRoster({ ...input, reserved: new Set(['f1']) }).events.map((e) => e.wrestlerId)).toEqual(['f2', 'f3']);
    expect(aiFillRoster({ ...input, promotions: [{ ...p, money: 0 }, promo('me')] }).events).toEqual([]);
  });
});

describe('AI loans and diplomacy', () => {
  it('a thin roster borrows from the friendliest AI company, never from the player', () => {
    const promotions = [promo('thin'), promo('friend'), promo('me')];
    const bench = Array.from({ length: 6 }, (_, i) => makeWrestler(`x${i}`,{ popularity: 10 }));
    const wrestlers = [makeWrestler('t1'), makeWrestler('a', { popularity: 70 }), makeWrestler('b', { popularity: 50 }), makeWrestler('m', { popularity: 90 }), ...bench];
    const contracts = [contract('t1', 'thin'), contract('a', 'friend'), contract('b', 'friend'), contract('m', 'me'), ...bench.map((w) => contract(w.id, 'friend'))];
    const relations = { [relationKey('friend', 'thin')]: 30, [relationKey('me', 'thin')]: 90 };
    const out = aiLoans(promotions, 'me', wrestlers, contracts, relations, [], 4);
    expect(out.loans.map((l) => [l.wrestlerId, l.borrowerId])).toEqual([
      ['a', 'thin'],
      ['b', 'thin'],
    ]);
    expect(out.events[0]).toMatchObject({ kind: 'loan', promotionId: 'thin', otherPromotionId: 'friend' });
    const thin = out.promotions.find((p) => p.id === 'thin');
    expect(thin?.money).toBe(1_000_000 - 2 * 5_000);
    expect(aiLoans(promotions, 'me', wrestlers, contracts, {}, [], 4).loans).toEqual([]);
  });

  it('extreme relations turn into wars and alliances; the AI declares against the player', () => {
    const promotions = [promo('a'), promo('b'), promo('c'), promo('kid', { parentId: 'a' })];
    const relations = { [relationKey('a', 'b')]: -50, [relationKey('a', 'c')]: 50, [relationKey('b', 'c')]: -80 };
    const out = aiDiplomacy(relations, promotions, 'a', 9, () => 0);
    expect(out.relations[relationKey('a', 'b')]).toBe(-70);
    expect(out.relations[relationKey('a', 'c')]).toBe(70);
    expect(out.relations[relationKey('b', 'c')]).toBe(-80);
    expect(out.events.map((e) => [e.kind, e.promotionId, e.otherPromotionId])).toEqual([
      ['war', 'b', 'a'],
      ['alliance', 'c', 'a'],
    ]);
    expect(aiDiplomacy(relations, promotions, 'a', 9, () => 0.99).events).toEqual([]);
  });
});

describe('the rest of the gaps', () => {
  it('AI stars get a signing bonus that lowers the monthly wage; new AI bonuses are charged', () => {
    const p = promo('p');
    const star = makeWrestler('s', { popularity: 80 });
    const offer = aiOffer(star, p, 52);
    expect(offer.clauses?.signingBonus).toBeGreaterThan(0);
    const contracts = [{ ...contract('s', 'p'), clauses: offer.clauses }];
    const charged = chargeSigningBonuses([], contracts, [p, promo('me')], 'me');
    expect(charged[0]?.money).toBe(1_000_000 - (offer.clauses?.signingBonus ?? 0));
    expect(chargeSigningBonuses(contracts, contracts, [p], 'me')[0]?.money).toBe(1_000_000);
  });

  it('AI goodwill warms a cold relation and costs the AI company', () => {
    const promotions = [promo('a'), { ...promo('b'), money: 5_000_000 }];
    const out = aiDiplomacy({ [relationKey('a', 'b')]: -20 }, promotions, 'a', 3, () => 0);
    expect(out.relations[relationKey('a', 'b')]).toBe(-10);
    expect(out.events[0]).toMatchObject({ kind: 'goodwill', promotionId: 'b' });
    expect(out.promotions.find((p) => p.id === 'b')?.money).toBeLessThan(5_000_000);
  });

  it('win bonuses pay per match won in the promotion shows', () => {
    const contracts = [{ ...contract('w', 'p'), clauses: { winBonus: 500 } }];
    const seg = { id: 's1', type: 'Match', participantIds: ['w', 'x'], winnerId: 'w' };
    const show = { promotionId: 'p', segments: [seg, { ...seg, id: 's2', winnerId: 'x' }] } as unknown as Show;
    expect(winBonuses(contracts, 'p', [show])).toBe(500);
    expect(winBonuses(contracts, 'other', [show])).toBe(0);
  });

  it('trades: fair value is accepted, a hostile company refuses, contracts swap', () => {
    const star = makeWrestler('a', { popularity: 80, age: 30 });
    const scrub = makeWrestler('b', { popularity: 20, age: 30 });
    expect(evaluateTrade(star, scrub, 0).accepted).toBe(true);
    expect(evaluateTrade(scrub, star, 50).accepted).toBe(false);
    expect(evaluateTrade(star, scrub, -50).accepted).toBe(false);
    expect(tradeValue(star)).toBeGreaterThan(tradeValue(scrub));
    const ca = contract('a', 'me');
    const cb = contract('b', 'them');
    const out = swapContracts([ca, cb], ca, cb, 7);
    expect(out.map((c) => [c.wrestlerId, c.promotionId])).toEqual([
      ['a', 'them'],
      ['b', 'me'],
    ]);
  });

  it('merch pulls more with a better gimmick and splits sales per wrestler', () => {
    const good = makeWrestler('g', { popularity: 60, gimmick: { name: 'G', rating: 100 } } as never);
    const bad = makeWrestler('b', { popularity: 60, gimmick: { name: 'B', rating: 0 } } as never);
    expect(sellerPull(good)).toBeGreaterThan(sellerPull(bad));
    const split = salesByWrestler(3, 50, [good, bad]);
    expect(split[0]?.amount).toBeGreaterThan(split[1]?.amount ?? 0);
  });

  it('staff age every year, the old retire', () => {
    const young: StaffMember = { id: 'y', name: 'Y', age: 25, role: 'Referee', skill: 50, respect: 50 };
    const old: StaffMember = { ...young, id: 'o', age: 74 };
    const out = ageStaff([young, old], () => 0.99);
    expect(out.staff).toEqual([{ ...young, age: 26, skill: 52 }]);
    expect(out.retired.map((m) => m.id)).toEqual(['o']);
  });
});

describe('AI trades, AI win bonuses, travel', () => {
  it('friendly AI companies swap close-valued wrestlers, never protected ones or the player', () => {
    const promotions = [promo('a'), promo('b'), promo('me')];
    const wrestlers = [makeWrestler('x', { popularity: 50, age: 30 }), makeWrestler('y', { popularity: 52, age: 30 }), makeWrestler('m', { popularity: 50, age: 30 })];
    const contracts = [contract('x', 'a'), contract('y', 'b'), contract('m', 'me')];
    const friendly = { [relationKey('a', 'b')]: 30, [relationKey('a', 'me')]: 90, [relationKey('b', 'me')]: 90 };
    const out = aiTrades(promotions, 'me', wrestlers, contracts, friendly, new Set(), 5, () => 0);
    expect(out.contracts.map((c) => [c.wrestlerId, c.promotionId])).toEqual([
      ['x', 'b'],
      ['y', 'a'],
      ['m', 'me'],
    ]);
    expect(out.relations[relationKey('a', 'b')]).toBe(35);
    expect(out.events).toHaveLength(2);
    expect(aiTrades(promotions, 'me', wrestlers, contracts, friendly, new Set(['x']), 5, () => 0).events).toEqual([]);
    expect(aiTrades(promotions, 'me', wrestlers, contracts, {}, new Set(), 5, () => 0).events).toEqual([]);
  });

  it('AI gives popular wrestlers a win bonus and charges it with travel', () => {
    const p = promo('p');
    const offer = aiOffer(makeWrestler('s', { popularity: 55 }), p, 52);
    expect(offer.clauses?.winBonus).toBeGreaterThan(0);
    expect(aiOffer(makeWrestler('n', { popularity: 30 }), p, 52).clauses?.winBonus).toBeUndefined();
    const contracts = [{ ...contract('w', 'p'), clauses: { winBonus: 300, travel: true } }];
    const seg = { id: 's1', type: 'Match', participantIds: ['w', 'x'], winnerId: 'w' };
    const show = { promotionId: 'p', type: 'TV', region: 'Europe', segments: [seg] } as unknown as Show;
    expect(travelCosts(contracts, { id: 'p', region: 'NorthAmerica' }, [show])).toBe(2_000);
    expect(travelCosts(contracts, { id: 'p', region: 'Europe' }, [show])).toBe(500);
    expect(travelCosts(contracts, { id: 'p' }, [{ ...show, type: 'House' } as Show])).toBe(0);
    const charged = chargeAiClauseCosts([{ ...p, region: 'Europe' }, promo('me')], contracts, [show], 'me');
    expect(charged[0]?.money).toBe(1_000_000 - 300 - 500);
    expect(clauseFactor({ travel: true })).toBe(0.95);
  });
});
