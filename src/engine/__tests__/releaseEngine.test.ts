import { describe, expect, it } from 'vitest';
import type { Contract, Promotion, Show } from '@/types/game';
import { askChance, bonusCost, freeAgentCareers, givePerk, RELEASE, refuseRelease, releaseRequests, trackBench, wantsRelease } from '../releaseEngine';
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

  it('AI companies keep popular wrestlers with a bonus or time off and let the rest go; the player gets a request', () => {
    const unhappy = { benchedWeeks: RELEASE.benchedWeeks, morale: RELEASE.maxMorale - 1, personality: 'Professional' as const };
    const wrestlers = [
      { ...makeWrestler('star'), ...unhappy, popularity: 60 },
      { ...makeWrestler('mid'), ...unhappy, popularity: 30 },
      { ...makeWrestler('low'), ...unhappy, popularity: 10 },
      { ...makeWrestler('calm'), ...unhappy, morale: RELEASE.maxMorale },
      { ...makeWrestler('me1'), ...unhappy },
      { ...makeWrestler('kid1'), ...unhappy },
    ];
    expect(wantsRelease(wrestlers[0]!)).toBe(true);
    expect(wantsRelease(wrestlers[3]!)).toBe(false);
    const contracts = ['star', 'mid', 'low', 'calm'].map((id) => contract(id, 'ai')).concat([contract('me1', 'me'), contract('kid1', 'kid')]);
    const promotions = [promo('ai', { money: 1_000_000 }), promo('me'), promo('kid', { parentId: 'me' })];
    const out = releaseRequests({ week: 9, playerPromotionId: 'me', wrestlers, contracts, promotions, requests: {} }, () => 0);
    expect(out.released.map((c) => c.wrestlerId)).toEqual(['low']);
    expect(out.contracts.map((c) => c.wrestlerId)).toEqual(['star', 'mid', 'calm', 'me1', 'kid1']);
    // Vedeta primește prima (plătită din banii AI), midcarderul timp liber.
    expect(out.promotions[0]?.money).toBe(1_000_000 - bonusCost(contract('star', 'ai')));
    expect(out.wrestlers[0]).toMatchObject({ morale: unhappy.morale + RELEASE.bonusMorale, lastPerkWeek: 9 });
    expect(out.wrestlers[1]).toMatchObject({ timeOffUntil: 9 + RELEASE.timeOffWeeks - 1, lastPerkWeek: 9 });
    expect(out.wrestlers[1]?.benchedWeeks).toBeUndefined();
    expect(out.requests).toEqual({ me1: 9, kid1: 9 });
    expect(out.events.map((e) => [e.wrestlerId, e.kind])).toEqual([
      ['low', 'askedRelease'],
      ['low', 'released'],
      ['me1', 'askedRelease'],
      ['kid1', 'askedRelease'],
    ]);
    // Fără bani pentru primă și cu un gest recent, AI-ul îl lasă să plece.
    const poor = releaseRequests(
      { week: 9, playerPromotionId: 'me', wrestlers: [{ ...wrestlers[0]!, lastPerkWeek: 5 }], contracts: [contract('star', 'ai')], promotions: [promo('ai', { money: 0 })], requests: {} },
      () => 0,
    );
    expect(poor.released.map((c) => c.wrestlerId)).toEqual(['star']);
  });

  it('not everyone asks: the chance depends on personality', () => {
    const base = { ...makeWrestler('x'), benchedWeeks: RELEASE.benchedWeeks, morale: 20 };
    expect(askChance({ ...base, personality: 'Loyal' })).toBe(RELEASE.askChance.Loyal);
    expect(askChance({ ...base, personality: 'PrimaDonna' })).toBeGreaterThan(askChance({ ...base, personality: 'Professional' }));
    const input = { week: 9, playerPromotionId: 'me', contracts: [contract('x', 'me')], promotions: [promo('me')], requests: {} };
    expect(releaseRequests({ ...input, wrestlers: [{ ...base, personality: 'Loyal' }] }, () => 0.5).requests).toEqual({});
    expect(releaseRequests({ ...input, wrestlers: [{ ...base, personality: 'PrimaDonna' }] }, () => 0.5).requests).toEqual({ x: 9 });
  });

  it('a bonus or time off lifts morale, once every few weeks; time off pauses the bench', () => {
    const w = { ...makeWrestler('x'), benchedWeeks: 7, morale: 30, personality: 'MoneyDriven' as const };
    const bonus = givePerk(w, { wagePerMonth: 8_000 }, 'bonus', 10);
    expect(bonus).toMatchObject({ cost: 8_000, wrestler: { morale: 30 + RELEASE.bonusMorale * 2, lastPerkWeek: 10, benchedWeeks: 7 } });
    if (typeof bonus === 'string') throw new Error(bonus);
    expect(givePerk(bonus.wrestler, { wagePerMonth: 8_000 }, 'timeOff', 10 + RELEASE.perkCooldownWeeks - 1)).toBeTypeOf('string');
    const off = givePerk(bonus.wrestler, { wagePerMonth: 8_000 }, 'timeOff', 10 + RELEASE.perkCooldownWeeks);
    if (typeof off === 'string') throw new Error(off);
    expect(off.cost).toBe(0);
    expect(off.wrestler.benchedWeeks).toBeUndefined();
    const week = 10 + RELEASE.perkCooldownWeeks;
    const contracts = [contract('x', 'p')];
    const shows = [show('p', ['someone'])];
    expect(trackBench([off.wrestler], contracts, shows, week + RELEASE.timeOffWeeks - 1)[0]?.benchedWeeks).toBeUndefined();
    expect(trackBench([off.wrestler], contracts, shows, week + RELEASE.timeOffWeeks)[0]?.benchedWeeks).toBe(1);
  });
  it('an ignored request costs morale while the wrestler stays benched, and ends once the wrestler is used', () => {
    const benched = { ...makeWrestler('me1'), benchedWeeks: 8, morale: 30, personality: 'Professional' as const };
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

  it('free agents nobody signs for a year, with little popularity, leave the business', () => {
    const wrestlers = [
      { ...makeWrestler('old'), popularity: 10, freeWeeks: RELEASE.quitFreeWeeks - 1 },
      { ...makeWrestler('known'), popularity: 40, freeWeeks: RELEASE.quitFreeWeeks - 1 },
      { ...makeWrestler('new'), popularity: 10 },
      { ...makeWrestler('kept'), popularity: 10, freeWeeks: 30 },
      { ...makeWrestler('grad'), popularity: 10, freeWeeks: 3 },
    ];
    const out = freeAgentCareers(wrestlers, [contract('kept', 'p')], 60, new Set(['grad']));
    expect(out.wrestlers[0]).toMatchObject({ retired: true });
    expect(out.wrestlers[0]?.freeWeeks).toBeUndefined();
    expect(out.wrestlers[1]).toMatchObject({ freeWeeks: RELEASE.quitFreeWeeks });
    expect(out.wrestlers[1]?.retired).toBeUndefined();
    expect(out.wrestlers[2]?.freeWeeks).toBe(1);
    expect(out.wrestlers[3]?.freeWeeks).toBeUndefined();
    expect(out.wrestlers[4]?.freeWeeks).toBeUndefined();
    expect(out.events).toEqual([{ week: 60, promotionId: '', wrestlerId: 'old', kind: 'leftBusiness', weeks: RELEASE.quitFreeWeeks }]);
  });
});
