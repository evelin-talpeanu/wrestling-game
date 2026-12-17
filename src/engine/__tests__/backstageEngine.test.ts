import { describe, expect, it } from 'vitest';
import type { Contract, Show, Wrestler } from '@/types/game';
import {
  applyWeeklyMorale,
  backstageRating,
  moraleCauses,
  moraleModifier,
  personalityOf,
} from '../backstageEngine';
import { askingWage } from '../contractEngine';
import { makeMatch, makePromotion, makeWrestler } from './fixtures';

const promotion = { ...makePromotion(0.6), id: 'p' };
const contract = (id: string, wagePerMonth: number): Contract => ({
  id: `c-${id}`, wrestlerId: id, promotionId: 'p', type: 'Exclusive', wagePerMonth, expiresWeek: 99,
});
/** Salariul corect, ca banii să nu schimbe moralul. */
const fairWage = (w: Wrestler) => askingWage({ ...w, morale: 60 }, promotion, 'Exclusive', 52);
const show = (segments: Show['segments']): Show => ({ id: 's', name: 'S', week: 3, promotionId: 'p', segments });
const never = () => 0.99;

describe('personality', () => {
  it('uses the saved one or a stable one from the id', () => {
    expect(personalityOf({ id: 'x', personality: 'Leader' })).toBe('Leader');
    expect(personalityOf({ id: 'abc' })).toBe(personalityOf({ id: 'abc' }));
  });

  it('MoneyDriven asks for 10% more', () => {
    const base = askingWage(makeWrestler('a', { personality: 'Professional' }), promotion, 'Exclusive', 52);
    const greedy = askingWage(makeWrestler('a', { personality: 'MoneyDriven' }), promotion, 'Exclusive', 52);
    expect(greedy).toBeGreaterThan(base);
  });
});

describe('morale effects', () => {
  it('in-ring modifier is (avg - 50) / 25, max ±2', () => {
    expect(moraleModifier([makeWrestler('a', { morale: 75 })])).toBe(1);
    expect(moraleModifier([makeWrestler('a', { morale: 0 })])).toBe(-2);
  });

  it('backstage rating rewards happy leaders and punishes troublemakers', () => {
    const roster = [
      makeWrestler('a', { morale: 70, personality: 'Leader' }),
      makeWrestler('b', { morale: 50, personality: 'Troublemaker' }),
    ];
    expect(backstageRating(roster)).toBe(60);
  });
});

describe('weekly morale', () => {
  it('causes: appearing, winning, losing while pushed, being left off', () => {
    const match = { ...makeMatch(['a', 'b'], 10), winnerId: 'a' };
    const s = show([match]);
    const a = makeWrestler('a', { personality: 'Professional' });
    const b = makeWrestler('b', { personality: 'Professional', push: 'Main Event' });
    const idle = makeWrestler('c', { personality: 'PrimaDonna' });
    expect(moraleCauses(a, contract('a', fairWage(a)), promotion, s)).toBe(4);
    expect(moraleCauses(b, contract('b', fairWage(b)), promotion, s)).toBe(0);
    expect(moraleCauses(idle, contract('c', fairWage(idle)), promotion, s)).toBe(-4);
    // Timp liber dat de companie: lipsa din show nu mai scade moralul.
    expect(moraleCauses({ ...idle, timeOffUntil: 5 }, contract('c', fairWage(idle)), promotion, s, 5)).toBeGreaterThan(-4);
    expect(moraleCauses({ ...idle, timeOffUntil: 5 }, contract('c', fairWage(idle)), promotion, s, 6)).toBe(-4);
    expect(moraleCauses(a, contract('a', 100), promotion, undefined)).toBe(-1);
  });

  it('applies atmosphere, halves Loyal losses and logs incidents', () => {
    const leader = makeWrestler('l', { morale: 80, personality: 'Leader' });
    const loyal = makeWrestler('y', { morale: 50, personality: 'Loyal' });
    const wrestlers = [leader, loyal];
    const contracts = [contract('l', fairWage(leader)), contract('y', 100)];
    const out = applyWeeklyMorale({ week: 3, wrestlers, contracts, promotions: [promotion], shows: [] }, never);
    // Loyal: -1 (salariu mic) +1 (Leader) = 0.
    expect(out.wrestlers[1]?.morale).toBe(50);
    expect(out.news).toEqual([]);

    const trouble = makeWrestler('t', { morale: 20, personality: 'Troublemaker', momentum: 50 });
    const hit = applyWeeklyMorale(
      { week: 3, wrestlers: [trouble], contracts: [contract('t', fairWage(trouble))], promotions: [promotion], shows: [] },
      () => 0,
    );
    expect(hit.news).toEqual([{ week: 3, promotionId: 'p', wrestlerId: 't', kind: 'incident', incident: 'Argument' }]);
    expect(hit.wrestlers[0]).toMatchObject({ morale: 15, momentum: 47 });
  });

  it('free agents are untouched', () => {
    const w = makeWrestler('f');
    expect(applyWeeklyMorale({ week: 1, wrestlers: [w], contracts: [], promotions: [promotion], shows: [] }, () => 0).wrestlers[0]).toBe(w);
  });
});
