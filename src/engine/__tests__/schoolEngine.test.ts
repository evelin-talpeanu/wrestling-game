import { describe, expect, it } from 'vitest';
import type { Promotion, TrainingSchool } from '@/types/game';
import { runBidding } from '../careerEngine';
import { seededRng } from '../rng';
import {
  cleanSchools,
  generateGraduate,
  graduateYear,
  newDojo,
  pruneFirstRefusal,
  reservedFor,
  schoolCosts,
  schoolWeeklyCost,
  setAffiliation,
} from '../schoolEngine';
import { makePromotion } from './fixtures';

const promo = (id: string, extra: Partial<Promotion> = {}): Promotion => ({ ...makePromotion(0.5), id, money: 1_000_000, ...extra });
const school = (id: string, extra: Partial<TrainingSchool> = {}): TrainingSchool => ({
  id,
  name: id,
  region: 'Europe',
  kind: 'School',
  facility: 2,
  training: 3,
  ...extra,
});

describe('training schools', () => {
  it('costs: owners pay all, affiliates 25%', () => {
    expect(schoolWeeklyCost({ facility: 2, training: 3 })).toBe(5_000 + 4_000 + 9_000);
    const costs = schoolCosts([school('a', { affiliateIds: ['p', 'q'] }), school('d', { kind: 'Dojo', ownerId: 'p' })]);
    expect(costs).toEqual({ p: 4_500 + 18_000, q: 4_500 });
  });

  it('graduates are young, rooted in the school region and capped by potential', () => {
    const rng = seededRng(7).next;
    const strong = generateGraduate(school('a', { training: 5 }), 'g1', 10, rng);
    expect(strong.age).toBeGreaterThanOrEqual(18);
    expect(strong.age).toBeLessThanOrEqual(23);
    expect(strong.trainedAt).toBe('a');
    expect(strong.regionalPopularity?.Europe).toBeGreaterThanOrEqual(3);
    expect((strong.regionalPopularity?.Asia ?? 0) <= (strong.regionalPopularity?.Europe ?? 0)).toBe(true);
    expect(strong.potential ?? 0).toBeGreaterThanOrEqual(Math.max(strong.inRing.brawling, strong.inRing.technical));
    // Antrenamentul mai bun dă abilități mai bune, în medie.
    const avg = (t: number) => {
      const r = seededRng(1).next;
      let sum = 0;
      for (let i = 0; i < 30; i++) sum += generateGraduate(school('a', { training: t }), `g${i}`, 1, r).inRing.technical;
      return sum / 30;
    };
    expect(avg(5)).toBeGreaterThan(avg(1) + 15);
  });

  it('a year of graduates: AI dojo signs everyone, the player gets first refusal, the rest are free; once a year', () => {
    const apex = promo('apex');
    const child = promo('apex-kid', { parentId: 'apex' });
    const schools = [
      school('dojo', { kind: 'Dojo', ownerId: 'apex', facility: 1 }),
      school('mine', { affiliateIds: ['me'], facility: 1 }),
      school('free', { facility: 1 }),
    ];
    const out = graduateYear(
      { schools, promotions: [apex, child, promo('me')], playerPromotionId: 'me', wrestlers: [], contracts: [], year: 2027, week: 3 },
      seededRng(3).next,
    );
    expect(out.wrestlers).toHaveLength(6);
    expect(out.contracts.map((c) => c.promotionId)).toEqual(['apex-kid', 'apex-kid']);
    expect(Object.values(out.firstRefusal)).toEqual([
      { promotionId: 'me', untilWeek: 10 },
      { promotionId: 'me', untilWeek: 10 },
    ]);
    expect(out.events.filter((e) => e.kind === 'graduated')).toHaveLength(6);
    expect(out.schools.every((s) => s.lastGraduationYear === 2027)).toBe(true);
    const again = graduateYear({ ...{ schools: out.schools, promotions: [apex], playerPromotionId: 'me', wrestlers: out.wrestlers, contracts: out.contracts }, year: 2027, week: 4 });
    expect(again.wrestlers).toHaveLength(6);
  });

  it('first refusal keeps graduates away from AI bidding until it runs out', () => {
    const out = graduateYear(
      { schools: [school('mine', { affiliateIds: ['me'], facility: 1 })], promotions: [promo('ai'), promo('me')], playerPromotionId: 'me', wrestlers: [], contracts: [], year: 2027, week: 3 },
      seededRng(5).next,
    );
    const reserved = reservedFor(out.firstRefusal, 5);
    const bidding = runBidding({ week: 5, playerPromotionId: 'me', promotions: [promo('ai')], wrestlers: out.wrestlers, contracts: [], offers: [], reserved });
    expect(bidding.offers).toEqual([]);
    expect(pruneFirstRefusal(out.firstRefusal, 11)).toEqual({});
    expect(reservedFor(out.firstRefusal, 11).size).toBe(0);
  });

  it('affiliation, dojos and cleanup', () => {
    const s = [school('a'), school('d', { kind: 'Dojo', ownerId: 'gone' })];
    expect(setAffiliation(s, 'a', 'me', true)[0]?.affiliateIds).toEqual(['me']);
    expect(setAffiliation(setAffiliation(s, 'a', 'me', true), 'a', 'me', false)[0]?.affiliateIds).toBeUndefined();
    expect(setAffiliation(s, 'd', 'me', true)[1]).toEqual(s[1]);
    const built = newDojo(s, promo('p-me'), 'Asia', 'My Dojo');
    expect(built[2]).toMatchObject({ id: 'sch-dojo-me', kind: 'Dojo', ownerId: 'p-me', region: 'Asia' });
    expect(cleanSchools(s, [{ id: 'me' }])[1]).toMatchObject({ kind: 'School' });
    expect(cleanSchools(s, [{ id: 'me' }])[1]?.ownerId).toBeUndefined();
  });
});
