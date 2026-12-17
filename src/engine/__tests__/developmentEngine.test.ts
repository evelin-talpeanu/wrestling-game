import { describe, expect, it } from 'vitest';
import type { Contract, Promotion } from '@/types/game';
import { runAiSigning } from '../aiEngine';
import { runBidding } from '../careerEngine';
import {
  aiDevelopmentMoves,
  DEVELOPMENT,
  developmentTraining,
  familyContract,
  logGains,
  moveContract,
  rootOf,
  settleChildFinances,
  trainerFactor,
} from '../developmentEngine';
import { rivalShow } from '../worldEngine';
import { makePromotion, makeWrestler } from './fixtures';

const promo = (id: string, extra: Partial<Promotion> = {}): Promotion => ({ ...makePromotion(0.5), id, ...extra });
const contract = (wrestlerId: string, promotionId: string, expiresWeek = 60): Contract => ({
  id: `c-${wrestlerId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth: 1000,
  expiresWeek,
});

const parent = promo('parent', { money: 100_000 });
const child = promo('child', { parentId: 'parent', money: 0 });

describe('developmental families', () => {
  it('finds the family and moves contracts inside it', () => {
    expect(rootOf([parent, child], 'child')).toBe('parent');
    expect(rootOf([parent, child], 'parent')).toBe('parent');
    const contracts = [contract('a', 'child'), contract('b', 'other')];
    expect(familyContract(contracts, [parent, child], 'a', 'parent')?.promotionId).toBe('child');
    expect(familyContract(contracts, [parent, child], 'b', 'parent')).toBeUndefined();
    expect(moveContract(contracts, 'a', 'child', 'parent')[0]).toMatchObject({ promotionId: 'parent', expiresWeek: 60, wagePerMonth: 1000 });
  });

  it("the child's weekly balance goes to the parent", () => {
    const out = settleChildFinances([parent, { ...child, money: -3000 }, promo('solo', { money: 5 })]);
    expect(out.transfers).toEqual({ parent: -3000 });
    expect(out.promotions.map((p) => p.money)).toEqual([97_000, 0, 5]);
  });

  it('training improves young wrestlers at the child only, up to the cap', () => {
    const young = makeWrestler('y', { age: 20 });
    const older = makeWrestler('o', { age: 30 });
    const capped = makeWrestler('c', {
      age: 20,
      inRing: { brawling: 80, technical: 80, aerial: 80, psychology: 80, selling: 80, stamina: 80 },
    });
    const main = makeWrestler('m', { age: 20 });
    const contracts = [contract('y', 'child'), contract('o', 'child'), contract('c', 'child'), contract('m', 'parent')];
    const out = developmentTraining([young, older, capped, main], contracts, [parent, child], () => 0);
    expect(out.improved).toEqual(['y']);
    expect(out.wrestlers[0]?.inRing.brawling).toBe(young.inRing.brawling + 1);
    expect(out.wrestlers.slice(1)).toEqual([older, capped, main]);
    expect(developmentTraining([young], [contract('y', 'child')], [parent, child], () => DEVELOPMENT.youngChance).improved).toEqual([]);
  });

  it('W7: focus, trainers, appearances and the gains log', () => {
    const young = makeWrestler('y', { age: 20, potential: 90 });
    const contracts = [contract('y', 'child')];
    const trainer = { id: 't', name: 'T', age: 50, role: 'Trainer' as const, skill: 60, respect: 50, promotionId: 'child' };
    expect(trainerFactor([trainer], 'child')).toBe(1.3);
    expect(trainerFactor([], 'child')).toBe(1);
    // Focus pe mic: o aruncare sub 2 × 25% merge la mic.
    const focused = developmentTraining([young], contracts, [parent, child], () => 0.45, { focus: { y: 'mic' } });
    expect(focused.wrestlers[0]?.entertainment.mic).toBe(young.entertainment.mic + 1);
    expect(focused.gains).toEqual([{ wrestlerId: 'y', attr: 'mic' }]);
    // Fără focus, 0.3 e peste 25%, dar cu antrenorul (×1.3 → 32.5%) iese.
    expect(developmentTraining([young], contracts, [parent, child], () => 0.3).improved).toEqual([]);
    expect(developmentTraining([young], contracts, [parent, child], () => 0.3, { staff: [trainer] }).improved).toEqual(['y']);
    // Apariția la filială: experiență.
    const shown = developmentTraining([young], contracts, [parent, child], () => 0.29, { appeared: new Set(['y']), focus: { y: 'experience' } });
    expect(shown.gains.map((g) => g.attr)).toEqual(['experience', 'experience']);
    // Jurnalul păstrează doar ultimele 52 de săptămâni și doar wrestlerii jucătorului.
    const log = logGains({ y: [{ week: 1, attr: 'mic' }], z: [{ week: 60, attr: 'mic' }] }, [{ wrestlerId: 'y', attr: 'basics' }], 60, new Set(['y']));
    expect(log).toEqual({ y: [{ week: 60, attr: 'basics' }] });
  });

  it('AI parents call up ready prospects and send down young unknowns', () => {
    const star = makeWrestler('star', { popularity: DEVELOPMENT.callUpPopularity });
    const kid = makeWrestler('kid', { age: 20, popularity: 10 });
    const vet = makeWrestler('vet', { age: 35, popularity: 10 });
    const contracts = [contract('star', 'child'), contract('kid', 'parent'), contract('vet', 'parent')];
    const out = aiDevelopmentMoves([parent, child], 'player', [star, kid, vet], contracts, 5);
    expect(out.contracts.map((c) => [c.wrestlerId, c.promotionId])).toEqual([
      ['star', 'parent'],
      ['kid', 'child'],
      ['vet', 'parent'],
    ]);
    expect(out.events.map((e) => e.kind)).toEqual(['calledUp', 'sentDown']);
    // Filiala jucătorului o gestionează jucătorul.
    expect(aiDevelopmentMoves([parent, child], 'parent', [star, kid], contracts, 5).events).toEqual([]);
  });

  it('children do not sign or bid on their own; the parent renews their contracts; no rivalry inside a family', () => {
    const kid = makeWrestler('kid', { age: 20, popularity: 5 });
    const signing = runAiSigning({
      week: 58,
      playerPromotionId: 'player',
      promotions: [parent, child],
      wrestlers: [kid],
      contracts: [contract('kid', 'child', 60)],
    });
    expect(signing.contracts[0]).toMatchObject({ wrestlerId: 'kid', promotionId: 'child' });
    expect(signing.contracts[0]?.expiresWeek).toBeGreaterThan(60);

    const bidding = runBidding({
      week: 5,
      playerPromotionId: 'player',
      promotions: [{ ...child, money: 10_000_000 }],
      wrestlers: [makeWrestler('fa')],
      contracts: [],
      offers: [],
    });
    expect(bidding.offers).toEqual([]);

    const shows = [{ promotionId: 'child', day: 7, region: 'NorthAmerica' as const }];
    expect(rivalShow('parent', 7, 'NorthAmerica', shows, [parent, child])).toBeUndefined();
    expect(rivalShow('x', 7, 'NorthAmerica', shows, [parent, child, promo('x')])).toEqual({ promotionId: 'child', prestige: child.prestige });
  });
});
