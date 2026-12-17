import { describe, expect, it } from 'vitest';
import type { Contract, Promotion, Show } from '@/types/game';
import { RELEASE, refuseRelease, releaseRequests, trackBench, wantsRelease } from '../releaseEngine';
import { makePromotion, makeWrestler } from './fixtures';

const contract = (wrestlerId: string, promotionId: string): Contract => ({
  id: `c-${wrestlerId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth: 5_000,
  expiresWeek: 100,
});
const show = (promotionId: string, ids: string[], type: Show['type'] = 'TV'): Show => ({
  id: `s-${promotionId}-${type}`,
  name: 'S',
  week: 1,
  promotionId,
  type,
  segments: [{ id: 'x', type: 'Match', participantIds: ids, durationMinutes: 10, roadAgentNotes: [] }],
});
const promo = (id: string, extra: Partial<Promotion> = {}): Promotion => ({ ...makePromotion(0.5), id, ...extra });

describe('release requests', () => {
  it('the bench counts healthy, unused weeks and resets on any appearance', () => {
    const wrestlers = [
      makeWrestler('used'),
      { ...makeWrestler('bench'), benchedWeeks: 2 },
      { ...makeWrestler('hurt'), benchedWeeks: 2, injury: { weeksLeft: 2, weeks: 3, sinceWeek: 1 } },
      { ...makeWrestler('house'), benchedWeeks: 4 },
      { ...makeWrestler('idle'), benchedWeeks: 3 },
      { ...makeWrestler('free'), benchedWeeks: 3 },
    ];
    const contracts = [contract('used', 'p'), contract('bench', 'p'), contract('hurt', 'p'), contract('house', 'p'), contract('idle', 'q')];
    const out = trackBench(wrestlers, contracts, [show('p', ['used']), show('p', ['house'], 'House')]);
    expect(out.map((w) => w.benchedWeeks)).toEqual([undefined, 3, 2, undefined, 3, undefined]);
  });

  it('AI companies let unhappy benched wrestlers go; the player gets a request to answer', () => {
    const unhappy = { benchedWeeks: RELEASE.benchedWeeks, morale: RELEASE.maxMorale - 1 };
    const wrestlers = [
      { ...makeWrestler('ai1'), ...unhappy },
      { ...makeWrestler('ai2'), ...unhappy, morale: RELEASE.maxMorale },
      { ...makeWrestler('me1'), ...unhappy },
      { ...makeWrestler('kid1'), ...unhappy },
    ];
    expect(wantsRelease(wrestlers[0]!)).toBe(true);
    expect(wantsRelease(wrestlers[1]!)).toBe(false);
    const contracts = [contract('ai1', 'ai'), contract('ai2', 'ai'), contract('me1', 'me'), contract('kid1', 'kid')];
    const promotions = [promo('ai'), promo('me'), promo('kid', { parentId: 'me' })];
    const out = releaseRequests({ week: 9, playerPromotionId: 'me', wrestlers, contracts, promotions, requests: {} });
    expect(out.contracts.map((c) => c.wrestlerId)).toEqual(['ai2', 'me1', 'kid1']);
    expect(out.released.map((c) => c.wrestlerId)).toEqual(['ai1']);
    expect(out.requests).toEqual({ me1: 9, kid1: 9 });
    expect(out.events.map((e) => [e.wrestlerId, e.kind])).toEqual([
      ['ai1', 'askedRelease'],
      ['ai1', 'released'],
      ['me1', 'askedRelease'],
      ['kid1', 'askedRelease'],
    ]);
    expect(out.wrestlers[0]?.benchedWeeks).toBeUndefined();
  });

  it('an ignored request costs morale while the wrestler stays benched, and ends once the wrestler is used', () => {
    const benched = { ...makeWrestler('me1'), benchedWeeks: 8, morale: 30 };
    const input = { week: 10, playerPromotionId: 'me', contracts: [contract('me1', 'me')], promotions: [promo('me')], requests: { me1: 9 } };
    const ignored = releaseRequests({ ...input, wrestlers: [benched] });
    expect(ignored.wrestlers[0]?.morale).toBe(30 + RELEASE.ignoredMorale);
    expect(ignored.requests).toEqual({ me1: 9 });
    expect(ignored.events).toEqual([]);
    const used = releaseRequests({ ...input, wrestlers: [{ ...benched, benchedWeeks: 0 }] });
    expect(used.requests).toEqual({});
    expect(releaseRequests({ ...input, contracts: [], wrestlers: [benched] }).requests).toEqual({});
  });

  it('refusing costs morale and trust and restarts the bench', () => {
    const out = refuseRelease({ ...makeWrestler('me1'), benchedWeeks: 7, morale: 30 }, 50);
    expect(out.wrestler.morale).toBe(30 + RELEASE.refuseMorale);
    expect(out.wrestler.benchedWeeks).toBeUndefined();
    expect(out.trust).toBe(50 + RELEASE.refuseTrust);
  });
});