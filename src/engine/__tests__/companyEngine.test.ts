import { describe, expect, it } from 'vitest';
import type { Contract, Promotion, Show } from '@/types/game';
import {
  adjustRelation,
  loanedIds,
  loanFee,
  loanQuote,
  relationKey,
  relationOf,
  stanceOf,
  warRival,
  weeklyRelations,
} from '../companyEngine';
import { makePromotion } from './fixtures';

const promo = (id: string, extra: Partial<Promotion> = {}): Promotion => ({ ...makePromotion(0.5), id, ...extra });
const promotions = [promo('me'), promo('kid', { parentId: 'me' }), promo('ally'), promo('foe')];
const contract = (wrestlerId: string, promotionId: string, wagePerMonth = 5200): Contract => ({
  id: `c-${wrestlerId}-${promotionId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth,
  expiresWeek: 99,
});
const relations = { [relationKey('ally', 'me')]: 40, [relationKey('foe', 'me')]: -70 };

describe('company relations', () => {
  it('levels, stances and family', () => {
    expect(relationKey('b', 'a')).toBe('a|b');
    expect(relationOf(relations, promotions, 'me', 'ally')).toBe(40);
    expect(relationOf(relations, promotions, 'kid', 'foe')).toBe(-70);
    expect(relationOf(relations, promotions, 'me', 'kid')).toBe(100);
    expect([stanceOf(-70), stanceOf(-20), stanceOf(0), stanceOf(20), stanceOf(60), stanceOf(0, true)]).toEqual([
      'War',
      'Hostile',
      'Neutral',
      'Friendly',
      'Alliance',
      'Family',
    ]);
    expect(adjustRelation(relations, promotions, 'kid', 'ally', 100)[relationKey('ally', 'me')]).toBe(100);
  });

  it('at war, the enemy show counts as 1.5× more prestigious', () => {
    expect(warRival({ promotionId: 'foe', prestige: 40 }, 'me', relations, promotions)).toEqual({ promotionId: 'foe', prestige: 60 });
    expect(warRival({ promotionId: 'ally', prestige: 40 }, 'me', relations, promotions)).toEqual({ promotionId: 'ally', prestige: 40 });
    expect(warRival(undefined, 'me', relations, promotions)).toBeUndefined();
  });

  it('loans: friendly or family only, fee = two weekly wages', () => {
    const contracts = [contract('a', 'ally'), contract('f', 'foe'), contract('k', 'kid'), contract('m', 'me')];
    expect(loanFee(contract('a', 'ally', 52_000), false)).toBe(24_000); // 2 × 12,000 pe săptămână
    expect(loanFee(contract('a', 'ally', 100), false)).toBe(5_000); // minimul
    expect(loanQuote('a', 'me', contracts, promotions, relations, [], 3)).toEqual({ fee: 5_000, fromPromotionId: 'ally' });
    expect(loanQuote('k', 'me', contracts, promotions, relations, [], 3)).toEqual({ fee: 0, fromPromotionId: 'kid' });
    expect(loanQuote('f', 'me', contracts, promotions, relations, [], 3)).toMatch(/friendly/);
    expect(loanQuote('m', 'me', contracts, promotions, relations, [], 3)).toMatch(/elsewhere/);
    expect(loanQuote('a', 'me', contracts, promotions, relations, [{ wrestlerId: 'a', fromPromotionId: 'ally', week: 3, fee: 1 }], 3)).toMatch(/Already/);
    expect([...loanedIds([{ wrestlerId: 'a', fromPromotionId: 'ally', week: 3, fee: 1 }], 3)]).toEqual(['a']);
    expect(loanedIds([{ wrestlerId: 'a', fromPromotionId: 'ally', week: 3, fee: 1 }], 4).size).toBe(0);
  });

  it('weekly: poaching and clashes hurt, used loans help, everything drifts toward 0', () => {
    const show = (promotionId: string, extra: Partial<Show> = {}): Show => ({ id: promotionId, name: 'x', week: 3, promotionId, segments: [], ...extra });
    const out = weeklyRelations(
      {
        relations,
        promotions,
        contractsBefore: [contract('x', 'foe'), contract('y', 'kid')],
        contractsAfter: [contract('x', 'me'), contract('y', 'me')],
        shows: [
          show('me', {
            rival: { promotionId: 'foe', prestige: 30 },
            segments: [{ id: 's', type: 'Match', participantIds: ['a', 'm'], winnerId: 'a', durationMinutes: 10, roadAgentNotes: [] }],
          }),
        ],
        loans: [{ wrestlerId: 'a', fromPromotionId: 'ally', week: 3, fee: 2400 }],
        week: 3,
      },
      () => 0.99,
    );
    // Dușmanul: -70 - 10 (x semnat de la el) - 1 (show concurent); mutarea din familie (y) nu contează.
    expect(out[relationKey('foe', 'me')]).toBe(-81);
    expect(out[relationKey('ally', 'me')]).toBe(43);
    const drift = weeklyRelations({ relations, promotions, contractsBefore: [], contractsAfter: [], shows: [], loans: [], week: 3 }, () => 0);
    expect(drift).toEqual({ [relationKey('ally', 'me')]: 39, [relationKey('foe', 'me')]: -69 });
  });
});
