import { describe, expect, it } from 'vitest';
import type { Contract, Promotion } from '@/types/game';
import { aiFillRoster } from '../careerEngine';
import { aiDiplomacy, aiLoans, relationKey } from '../companyEngine';
import { aiClausesFor, aiOffer, askingWage } from '../contractEngine';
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
    expect(offer.clauses).toEqual({ creativeControl: true, ironClad: true });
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
    expect(thin?.money).toBe(1_000_000 - 2 * 1200);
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
