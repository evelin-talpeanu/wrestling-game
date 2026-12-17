import { describe, expect, it } from 'vitest';
import type { Contract, Promotion, Title } from '@/types/game';
import type { ContractOffer } from '@/types/contract';
import { validateSegment } from '../bookingValidation';
import {
  askingWage,
  CONTRACTS,
  evaluateOffer,
  expireContracts,
  isLocked,
  rumouredRange,
  signContract,
  signedIds,
  weeksRemaining,
} from '../contractEngine';
import { endFeudsOf } from '../feudEngine';
import { vacateTitles } from '../titleEngine';
import { makeMatch, makeWrestler } from './fixtures';

const promotion: Promotion = {
  id: 'p',
  name: 'P',
  money: 100_000,
  prestige: 50,
  product: { inRingWeight: 0.5, popularityWeight: 0.5 },
};

/** popularity 50, starQuality 50, momentum 50 → scor 62.5 → 114 × e^(62.5 / 18) ≈ 3,650 înainte de multiplicatori. */
const midcarder = makeWrestler('m', {
  push: 'Midcard',
  popularity: 50,
  momentum: 50,
  morale: 60,
  entertainment: { mic: 50, charisma: 50, starQuality: 50 },
});

function contract(wrestlerId: string, expiresWeek: number, extra: Partial<Contract> = {}): Contract {
  return {
    id: `c-${wrestlerId}`,
    wrestlerId,
    promotionId: 'p',
    type: 'Exclusive',
    wagePerMonth: 1000,
    expiresWeek,
    ...extra,
  };
}

describe('askingWage', () => {
  it('base formula, rounded to $50 (midcard, exclusive, 26 weeks, prestige 50)', () => {
    expect(askingWage(midcarder, promotion, 'Exclusive', 26)).toBe(3650);
  });

  it('push, contract type and length change the ask', () => {
    expect(askingWage({ ...midcarder, push: 'Main Event' }, promotion, 'Exclusive', 26)).toBe(5500)
    expect(askingWage({ ...midcarder, push: 'Jobber' }, promotion, 'Exclusive', 26)).toBe(2200)
    expect(askingWage(midcarder, promotion, 'PayPerAppearance', 26)).toBe(4750)
    expect(askingWage(midcarder, promotion, 'Exclusive', 13)).toBe(4050)
    expect(askingWage(midcarder, promotion, 'Exclusive', 104)).toBe(3300)
  });

  it('morale and promotion prestige change the ask', () => {
    expect(askingWage({ ...midcarder, morale: 30 }, promotion, 'Exclusive', 26)).toBe(4200)
    expect(askingWage({ ...midcarder, morale: 90 }, promotion, 'Exclusive', 26)).toBe(3500)
    expect(askingWage(midcarder, { ...promotion, prestige: 100 }, 'Exclusive', 26)).toBe(12800); // piața: × e^(50 / 40)
    // Prestigiu 0: piața × e^(-50 / 40), dar wrestlerul e Major Star pentru companie (×1.2).
    expect(askingWage(midcarder, { ...promotion, prestige: 0 }, 'Exclusive', 26)).toBe(1250);
    // Un necunoscut pentru companie cere mai puțin (×0.9).
    expect(askingWage({ ...midcarder, popularity: 10 }, { ...promotion, prestige: 60 }, 'Exclusive', 26)).toBeLessThan(
      askingWage({ ...midcarder, popularity: 10 }, { ...promotion, prestige: 15 }, 'Exclusive', 26) * Math.exp(45 / 40),
    );
  });

  it('never goes below the minimum wage', () => {
    const nobody = makeWrestler('n', {
      push: 'Jobber',
      popularity: 0,
      momentum: 0,
      entertainment: { mic: 0, charisma: 0, starQuality: 0 },
    });
    expect(askingWage(nobody, promotion, 'Exclusive', 104)).toBe(CONTRACTS.minWage);
  });

  it('the rumoured range brackets the real ask', () => {
    expect(rumouredRange(3650)).toEqual([3300, 4000]);
  });
});

describe('evaluateOffer', () => {
  const offer = (wagePerMonth: number): ContractOffer => ({ type: 'Exclusive', wagePerMonth, lengthWeeks: 26 });

  it('accepts at or above the ask', () => {
    expect(evaluateOffer(offer(3650), midcarder, promotion, 5)).toEqual({ kind: 'accepted', asking: 3650 });
    expect(evaluateOffer(offer(4500), midcarder, promotion, 5).kind).toBe('accepted');
  });

  it('counters at the ask from 85%', () => {
    expect(evaluateOffer(offer(3150), midcarder, promotion, 5)).toEqual({
      kind: 'countered',
      asking: 3650,
      counterWage: 3650,
    });
  });

  it('rejects from 70% to 85%', () => {
    expect(evaluateOffer(offer(3100), midcarder, promotion, 5).kind).toBe('rejected');
    expect(evaluateOffer(offer(2560), midcarder, promotion, 5).kind).toBe('rejected');
  });

  it('is insulted below 70% and refuses to talk for 2 weeks', () => {
    expect(evaluateOffer(offer(2500), midcarder, promotion, 5)).toEqual({
      kind: 'insulted',
      asking: 3650,
      lockedUntilWeek: 7,
    });
    expect(isLocked(7, 5)).toBe(true);
    expect(isLocked(7, 6)).toBe(true);
    expect(isLocked(7, 7)).toBe(false);
    expect(isLocked(undefined, 7)).toBe(false);
  });
});

describe('signing and expiry', () => {
  it('signContract replaces the old contract and covers N weeks from now', () => {
    const contracts = [contract('a', 10), contract('b', 20)];
    const next = signContract(contracts, 'a', 'p', { type: 'PayPerAppearance', wagePerMonth: 900, lengthWeeks: 13 }, 8);
    expect(next.filter((c) => c.wrestlerId === 'a')).toEqual([
      { id: 'c-a-8', wrestlerId: 'a', promotionId: 'p', type: 'PayPerAppearance', wagePerMonth: 900, expiresWeek: 20 },
    ]);
    expect(next).toHaveLength(2);
    expect(contracts[0]?.expiresWeek).toBe(10);
  });

  it('a free agent gets a new contract', () => {
    const next = signContract([], 'z', 'p', { type: 'Exclusive', wagePerMonth: 1000, lengthWeeks: 52 }, 3);
    expect(next).toHaveLength(1);
    expect(signedIds(next, 'p').has('z')).toBe(true);
  });

  it('contracts expire at the end of their last week', () => {
    const contracts = [contract('a', 4), contract('b', 5), contract('c', 3)];
    const out = expireContracts(contracts, 4);
    expect(out.contracts.map((c) => c.wrestlerId)).toEqual(['b']);
    expect(out.expired.map((c) => c.wrestlerId)).toEqual(['a', 'c']);
  });

  it('weeksRemaining counts the current week', () => {
    expect(weeksRemaining(contract('a', 10), 10)).toBe(1);
    expect(weeksRemaining(contract('a', 10), 3)).toBe(8);
    expect(weeksRemaining(contract('a', 10), 12)).toBe(0);
  });
});

describe('when a wrestler leaves', () => {
  it('their titles become vacant and their reign ends', () => {
    const titles: Title[] = [
      { id: 't', name: 'T', promotionId: 'p', prestige: 50, tier: 'World', holderIds: ['a'], history: [{ holderIds: ['a'], wonWeek: 1, defenses: 2 }] },
      { id: 'u', name: 'U', promotionId: 'p', prestige: 50, tier: 'World', holderIds: ['b'], history: [{ holderIds: ['b'], wonWeek: 1, defenses: 0 }] },
    ];
    const out = vacateTitles(titles, new Set(['a']), 6);
    expect(out[0]).toEqual({ id: 't', name: 'T', promotionId: 'p', prestige: 50, tier: 'World', holderIds: [], history: [{ holderIds: ['a'], wonWeek: 1, defenses: 2, lostWeek: 6 }] });
    expect(out[1]).toBe(titles[1]);
  });

  it('their feuds end', () => {
    const feuds = [
      { id: 'f', promotionId: 'p', wrestlerIds: ['a', 'b'] as [string, string], heat: 40, startedWeek: 1 },
      { id: 'g', promotionId: 'p', wrestlerIds: ['c', 'd'] as [string, string], heat: 40, startedWeek: 1 },
    ];
    const out = endFeudsOf(feuds, new Set(['b']), 6);
    expect(out.map((f) => f.endedWeek)).toEqual([6, undefined]);
  });

  it('they can no longer be booked', () => {
    const roster = [makeWrestler('a', { name: 'Ace' }), makeWrestler('b', { name: 'Blade' })];
    const seg = { ...makeMatch(['a', 'b'], 10), winnerId: 'a' };
    expect(validateSegment(seg, roster, [], new Set(['a']))).toEqual(['Blade is not under contract.']);
    expect(validateSegment(seg, roster, [], new Set(['a', 'b']))).toEqual([]);
  });
});
