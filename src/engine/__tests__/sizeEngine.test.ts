import { describe, expect, it } from 'vitest';
import type { Contract, Promotion, Segment } from '@/types/game';
import { moraleCauses } from '../backstageEngine';
import { calculateShowFinance } from '../economyEngine';
import { runShow } from '../showEngine';
import { applyRosterMinimum, companySize, mainEventPerceptionModifier, perceptionOf, rosterStatus } from '../sizeEngine';
import { makeContext, makePromotion, makeWrestler } from './fixtures';

const promo = (id: string, prestige: number, extra: Partial<Promotion> = {}): Promotion => ({ ...makePromotion(0.5), id, prestige, ...extra });
const contract = (wrestlerId: string, promotionId: string): Contract => ({
  id: `c-${wrestlerId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth: 1000,
  expiresWeek: 60,
});

describe('company size', () => {
  it('follows prestige', () => {
    expect([5, 10, 25, 45, 50, 72, 80].map((prestige) => companySize({ prestige }))).toEqual([
      'Insignificant',
      'Tiny',
      'Small',
      'Medium',
      'Big',
      'Huge',
      'Titanic',
    ]);
  });

  it('bigger companies pay more for production', () => {
    const show = { id: 's', name: 'S', week: 1, promotionId: 'p', segments: [], overallRating: 50 };
    const small = calculateShowFinance(show, [], promo('p', 25)).production;
    const medium = calculateShowFinance(show, [], promo('p', 45)).production;
    const huge = calculateShowFinance(show, [], promo('p', 70)).production;
    expect(small).toBe(8_000);
    expect(medium).toBe(25_000);
    expect(huge).toBe(150_000);
  });

  it('a promotion under its roster minimum loses prestige; children count for the parent and are exempt', () => {
    const parent = promo('parent', 45); // Medium: 8
    const child = promo('child', 15, { parentId: 'parent' });
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const wrestlers = ids.map((id) => makeWrestler(id));
    const contracts = [...ids.slice(0, 6).map((id) => contract(id, 'parent')), ...ids.slice(6).map((id) => contract(id, 'child'))];
    expect(rosterStatus(parent, [parent, child], contracts, wrestlers)).toEqual({ count: 8, minimum: 8 });
    expect(applyRosterMinimum([parent, child], contracts, wrestlers).shortIds).toEqual([]);
    const short = applyRosterMinimum([parent, child], contracts.slice(1), wrestlers);
    expect(short.shortIds).toEqual(['parent']);
    expect(short.promotions[0]?.prestige).toBe(44);
    expect(short.promotions[1]?.prestige).toBe(15);
  });
});

describe('perception', () => {
  it('compares popularity with prestige', () => {
    expect(perceptionOf(52, 45)).toBe('MajorStar');
    expect(perceptionOf(41, 45)).toBe('Star');
    expect(perceptionOf(34, 45)).toBe('WellKnown');
    expect(perceptionOf(23, 45)).toBe('Recognisable');
    expect(perceptionOf(10, 45)).toBe('Unknown');
  });

  it('a Major Star kept in the midcard loses morale', () => {
    const p = promo('p', 30);
    const star = makeWrestler('s', { popularity: 80, push: 'Midcard' });
    const pushed = { ...star, push: 'Main Event' as const };
    expect(moraleCauses(star, contract('s', 'p'), p, undefined) - moraleCauses(pushed, contract('s', 'p'), p, undefined)).toBe(-2);
  });

  it('unknowns in the main event cost 3; the rest of the card does not care', () => {
    const nobodies = [makeWrestler('a', { popularity: 5 }), makeWrestler('b', { popularity: 5 })];
    const match: Segment = { id: 'm', type: 'Match', participantIds: ['a', 'b'], winnerId: 'a', durationMinutes: 10, roadAgentNotes: [] };
    expect(mainEventPerceptionModifier(match, true, nobodies, 50).modifier).toBe(-3);
    expect(mainEventPerceptionModifier(match, false, nobodies, 50).modifier).toBe(0);
    expect(mainEventPerceptionModifier(match, true, nobodies, 8).modifier).toBe(0);
    const show = runShow({ id: 's', name: 'S', week: 1, promotionId: 'p', segments: [match] }, { ...makeContext(nobodies), promotion: promo('p', 50) }, () => 0.5);
    expect(show.segments[0]?.notes).toContain("The crowd didn't buy them as main eventers (-3).");
  });
});
