import { describe, expect, it } from 'vitest';
import type { RivalOffer } from '@/types/contract';
import type { Contract, Feud, Promotion, Stable, Title, Wrestler } from '@/types/game';
import {
  AGING,
  applyNewYear,
  availability,
  bestRivalOffer,
  CONTRACTS_II,
  departuresOf,
  endDepartedFeuds,
  freeAgents,
  pruneStablesByContract,
  releaseContract,
  releaseManagersByContract,
  runBidding,
  signExpiringWithRivals,
  vacateDeparted,
} from '../careerEngine';
import { askingWage, evaluateOffer } from '../contractEngine';
import { makePromotion, makeWrestler } from './fixtures';

const contract = (wrestlerId: string, promotionId: string, extra: Partial<Contract> = {}): Contract => ({
  id: `c-${wrestlerId}-${promotionId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth: 1300, // 300 / săptămână
  expiresWeek: 60,
  ...extra,
});
const promo = (id: string, money: number, prestige = 50): Promotion => ({ ...makePromotion(0.5), id, money, prestige });

describe('availability and free agents', () => {
  const w = makeWrestler('w');
  it('an exclusive deal elsewhere blocks; a pay-per-appearance deal allows only pay-per-appearance', () => {
    expect(availability(w, [], 'p')).toEqual({ available: true, ppaOnly: false });
    expect(availability(w, [contract('w', 'ai')], 'p')).toEqual({ available: false, ppaOnly: false });
    expect(availability(w, [contract('w', 'ai', { type: 'PayPerAppearance' })], 'p')).toEqual({ available: true, ppaOnly: true });
    expect(availability(w, [contract('w', 'p')], 'p')).toEqual({ available: true, ppaOnly: false });
    expect(availability({ ...w, retired: true }, [], 'p').available).toBe(false);
  });

  it('free agents have no contract and are not retired', () => {
    const list = [makeWrestler('a'), makeWrestler('b'), { ...makeWrestler('c'), retired: true }];
    expect(freeAgents(list, [contract('a', 'p')]).map((x) => x.id)).toEqual(['b']);
  });
});

describe('releases and departures', () => {
  it('releasing an exclusive pays at most 4 weeks of wages; a pay-per-appearance deal costs nothing', () => {
    const out = releaseContract([contract('a', 'p', { expiresWeek: 20 }), contract('b', 'p')], 'a', 'p', 10);
    expect(out.severance).toBe(300 * CONTRACTS_II.severanceWeeks);
    expect(out.contracts.map((c) => c.wrestlerId)).toEqual(['b']);
    expect(releaseContract([contract('a', 'p', { expiresWeek: 11 })], 'a', 'p', 10).severance).toBe(600);
    expect(releaseContract([contract('a', 'p', { type: 'PayPerAppearance' })], 'a', 'p', 10).severance).toBe(0);
    expect(releaseContract([], 'a', 'p', 10).released).toBeUndefined();
  });

  it('a departure only touches the titles, storylines, stables and managers of that promotion', () => {
    const remaining = [contract('a', 'ai', { type: 'PayPerAppearance' }), contract('b', 'p'), contract('c', 'p')];
    const deps = departuresOf([contract('a', 'p', { type: 'PayPerAppearance' })], remaining);
    expect(deps).toEqual([{ wrestlerId: 'a', promotionId: 'p' }]);

    const title = (id: string, promotionId: string): Title => ({
      id, name: id, promotionId, prestige: 50, tier: 'World', holderIds: ['a'], history: [{ holderIds: ['a'], wonWeek: 1, defenses: 0 }],
    });
    const titles = vacateDeparted([title('t-p', 'p'), title('t-ai', 'ai')], deps, 9);
    expect(titles.map((t) => t.holderIds)).toEqual([[], ['a']]);
    expect(titles[0]?.history[0]?.lostWeek).toBe(9);

    const feud = (id: string, promotionId: string): Feud => ({ id, promotionId, wrestlerIds: ['a', 'b'], heat: 30, startedWeek: 1 });
    const feuds = endDepartedFeuds([feud('f-p', 'p'), feud('f-ai', 'ai')], deps, 9);
    expect(feuds.map((f) => f.endedWeek)).toEqual([9, undefined]);

    const stables: Stable[] = [{ id: 's', name: 'S', promotionId: 'p', memberIds: ['a', 'b', 'c'] }];
    expect(pruneStablesByContract(stables, remaining)[0]?.memberIds).toEqual(['b', 'c']);

    const managed: Wrestler[] = [{ ...makeWrestler('b'), managerId: 'c' }, { ...makeWrestler('c'), managerId: 'a' }];
    const after = releaseManagersByContract(managed, remaining);
    expect(after[0]?.managerId).toBe('c');
    expect(after[1]?.managerId).toBeUndefined();
  });
});

describe('bidding', () => {
  const fa = makeWrestler('fa', { popularity: 60 });
  const big = promo('big', 1_000_000, 70);
  const small = promo('small', 1_000_000, 30);

  it('AI promotions bid on the most popular free agent; after the bidding window the best affordable offer signs', () => {
    const first = runBidding({ week: 10, playerPromotionId: 'player', promotions: [small, big], wrestlers: [fa], contracts: [], offers: [] });
    expect(first.contracts).toEqual([]);
    expect(first.offers.map((o) => o.promotionId)).toEqual(['big', 'small']);
    const bigOffer = first.offers.find((o) => o.promotionId === 'big')?.wagePerMonth ?? 0;
    const smallOffer = first.offers.find((o) => o.promotionId === 'small')?.wagePerMonth ?? 0;
    expect(bigOffer).toBeGreaterThan(smallOffer); // scară reală: compania mare plătește mai mult (piața)

    const waiting = runBidding({ week: 11, playerPromotionId: 'player', promotions: [small, big], wrestlers: [fa], contracts: [], offers: first.offers });
    expect(waiting.contracts).toEqual([]);
    const done = runBidding({ week: 10 + CONTRACTS_II.biddingWeeks, playerPromotionId: 'player', promotions: [small, big], wrestlers: [fa], contracts: [], offers: first.offers });
    expect(done.contracts[0]).toMatchObject({ wrestlerId: 'fa', promotionId: 'big', wagePerMonth: bigOffer, type: 'Exclusive' });
    expect(done.events[0]).toMatchObject({ kind: 'signed', promotionId: 'big', wrestlerId: 'fa' });
    expect(done.offers.filter((o) => o.wrestlerId === 'fa')).toEqual([]);
  });

  it('AI promotions make offers for popular wrestlers whose contracts end soon', () => {
    const star = makeWrestler('star', { popularity: CONTRACTS_II.poachMinPopularity });
    const low = makeWrestler('low', { popularity: CONTRACTS_II.poachMinPopularity - 1 });
    const later = makeWrestler('later', { popularity: 90 });
    const out = runBidding({
      week: 10,
      playerPromotionId: 'player',
      promotions: [big],
      wrestlers: [star, low, later],
      contracts: [contract('star', 'player', { expiresWeek: 13 }), contract('low', 'player', { expiresWeek: 13 }), contract('later', 'player', { expiresWeek: 14 })],
      offers: [],
    });
    expect(out.offers.map((o) => o.wrestlerId)).toEqual(['star']);
    expect(out.offers[0]?.wagePerMonth).toBe(Math.round((askingWage(star, big, 'Exclusive', 52) * CONTRACTS_II.premium) / 50) * 50);
  });

  it('at expiry the wrestler signs with the best rival; the player has to beat the rival offer', () => {
    const offers: RivalOffer[] = [
      { wrestlerId: 'x', promotionId: 'small', wagePerMonth: 3000, sinceWeek: 8 },
      { wrestlerId: 'x', promotionId: 'big', wagePerMonth: 3500, sinceWeek: 9 },
    ];
    expect(bestRivalOffer(offers, 'x', 'big')?.promotionId).toBe('small');
    const out = signExpiringWithRivals([contract('x', 'player')], [], offers, 12);
    expect(out.contracts[0]).toMatchObject({ wrestlerId: 'x', promotionId: 'big', wagePerMonth: 3500 });
    expect(out.offers).toEqual([]);

    const x = makeWrestler('x');
    const p = promo('player', 0);
    const ask = askingWage(x, p, 'Exclusive', 52);
    const rival = ask + 1000;
    expect(evaluateOffer({ type: 'Exclusive', wagePerMonth: ask, lengthWeeks: 52 }, x, p, 10, rival).kind).not.toBe('accepted');
    expect(evaluateOffer({ type: 'Exclusive', wagePerMonth: rival, lengthWeeks: 52 }, x, p, 10, rival).kind).toBe('accepted');
  });
});

describe('new year', () => {
  it('young wrestlers grow, veterans decline physically, everyone ages', () => {
    const young = makeWrestler('y', { age: 20 });
    const vet = makeWrestler('v', { age: 36 });
    const out = applyNewYear([young, vet], () => 0); // rng 0: fiecare șansă reușește, minimul de puncte
    const [y, v] = out.wrestlers;
    expect(y?.age).toBe(21);
    expect(y?.inRing.technical).toBe(young.inRing.technical + 1);
    expect(v?.age).toBe(37);
    expect(v?.inRing.stamina).toBe(vet.inRing.stamina - 1);
    expect(v?.inRing.technical).toBe(vet.inRing.technical);
    expect(out.retiredIds).toEqual([]);
  });

  it('retirement: chance grows from 38, certain at 50; retired wrestlers stay retired and stop aging', () => {
    const old = makeWrestler('o', { age: AGING.retireFrom - 1, wear: 0 });
    expect(applyNewYear([old], () => 0.07).retiredIds).toEqual(['o']); // 8% la 38
    expect(applyNewYear([old], () => 0.09).retiredIds).toEqual([]);
    const ancient = makeWrestler('a', { age: AGING.retireAt - 1 });
    const out = applyNewYear([ancient], () => 0.99);
    expect(out.wrestlers[0]?.retired).toBe(true);
    const again = applyNewYear(out.wrestlers, () => 0.99);
    expect(again.wrestlers[0]?.age).toBe(AGING.retireAt);
    expect(again.retiredIds).toEqual([]);
  });
});
