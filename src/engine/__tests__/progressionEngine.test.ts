import { describe, expect, it } from 'vitest';
import type { Contract, RoadAgentNote, Segment, Show, Wrestler } from '@/types/game';
import {
  advanceDay,
  advanceWeek,
  applyRest,
  applyShowProgression,
  calculateSegmentChanges,
  calculateShowRevenue,
  calculateWeeklyPayroll,
  processShow,
  updatePrestige,
  weeklyWage,
} from '../progressionEngine';
import { makeAngle, makePromotion, makeWrestler } from './fixtures';

function ratedMatch(
  ids: string[],
  rating: number,
  opts: { winnerId?: string; duration?: number; notes?: RoadAgentNote[] } = {},
): Segment {
  return {
    id: `m-${ids.join('-')}`,
    type: 'Match',
    participantIds: ids,
    winnerId: 'winnerId' in opts ? opts.winnerId : ids[0],
    durationMinutes: opts.duration ?? 10,
    roadAgentNotes: opts.notes ?? [],
    rating,
  };
}

function showOf(segments: Segment[], overallRating = 50, week = 1): Show {
  return { id: 's', name: 'Show', week, promotionId: 'p', segments, overallRating };
}

function pops(...pairs: [string, number][]): Map<string, number> {
  return new Map(pairs);
}

const byId = (list: Wrestler[], id: string) => {
  const w = list.find((x) => x.id === id);
  if (!w) throw new Error(id);
  return w;
};

describe('popularity', () => {
  it('great match: winner +2, others +1 when rating > popularity + 5', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b'], 70), pops(['a', 50], ['b', 50]));
    expect(c.a?.popularity).toBe(2);
    expect(c.b?.popularity).toBe(1);
  });

  it('no gain when rating is exactly popularity + 5 (strictly greater required)', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b'], 55), pops(['a', 50], ['b', 50]));
    expect(c.a?.popularity).toBe(0);
    expect(c.b?.popularity).toBe(0);
  });

  it('gain is checked per wrestler against their own popularity', () => {
    const c = calculateSegmentChanges(ratedMatch(['star', 'rookie'], 70), pops(['star', 80], ['rookie', 30]));
    expect(c.star?.popularity).toBe(0);
    expect(c.rookie?.popularity).toBe(1);
  });

  it('upset: losing to someone 15+ points less popular costs -2', () => {
    const c = calculateSegmentChanges(
      ratedMatch(['underdog', 'favourite'], 40, { winnerId: 'underdog' }),
      pops(['underdog', 55], ['favourite', 70]),
    );
    expect(c.favourite?.popularity).toBe(-2);
    expect(c.underdog?.popularity).toBe(0);
  });

  it('no upset penalty when the gap is 14', () => {
    const c = calculateSegmentChanges(
      ratedMatch(['underdog', 'favourite'], 40, { winnerId: 'underdog' }),
      pops(['underdog', 56], ['favourite', 70]),
    );
    expect(c.favourite?.popularity).toBe(0);
  });

  it('upset penalty and great-match bonus stack (+1 - 2 = -1)', () => {
    const c = calculateSegmentChanges(
      ratedMatch(['underdog', 'favourite'], 90, { winnerId: 'underdog' }),
      pops(['underdog', 40], ['favourite', 60]),
    );
    expect(c.underdog?.popularity).toBe(2);
    expect(c.favourite?.popularity).toBe(-1);
  });
});

describe('momentum', () => {
  it('clean win +5, loss -5', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b'], 50), pops(['a', 50], ['b', 50]));
    expect(c.a?.momentum).toBe(5);
    expect(c.b?.momentum).toBe(-5);
  });

  it('DirtyFinish: win +2, loss only -1', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b'], 50, { notes: ['DirtyFinish'] }), pops(['a', 50], ['b', 50]));
    expect(c.a?.momentum).toBe(2);
    expect(c.b?.momentum).toBe(-1);
  });

  it('every loser in a multi-person match loses momentum', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b', 'c'], 50), pops(['a', 50], ['b', 50], ['c', 50]));
    expect([c.a?.momentum, c.b?.momentum, c.c?.momentum]).toEqual([5, -5, -5]);
  });

  it('no winner → no momentum change', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b'], 50, { winnerId: undefined }), pops(['a', 50], ['b', 50]));
    expect(c.a?.momentum).toBe(0);
  });
});

describe('fatigue', () => {
  it('adds duration * 0.8', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b'], 50, { duration: 20 }), pops(['a', 50], ['b', 50]));
    expect(c.a?.fatigue).toBeCloseTo(16);
  });

  it('AllOut adds +15 on top', () => {
    const c = calculateSegmentChanges(ratedMatch(['a', 'b'], 50, { duration: 20, notes: ['AllOut'] }), pops(['a', 50], ['b', 50]));
    expect(c.a?.fatigue).toBeCloseTo(31);
    expect(c.b?.fatigue).toBeCloseTo(31);
  });

  it('angles do not cause fatigue or any progression', () => {
    expect(calculateSegmentChanges({ ...makeAngle(['a']), rating: 90 }, pops(['a', 10]))).toEqual({});
  });

  it('unrated segments are ignored', () => {
    const seg = { ...ratedMatch(['a', 'b'], 50), rating: undefined };
    expect(calculateSegmentChanges(seg, pops(['a', 50], ['b', 50]))).toEqual({});
  });
});

describe('applyShowProgression', () => {
  it('applies, rounds and clamps the stats', () => {
    const roster = [
      makeWrestler('a', { popularity: 94, momentum: 98, fatigue: 90 }),
      makeWrestler('b', { popularity: 50, momentum: 2, fatigue: 0 }),
      makeWrestler('idle', { fatigue: 40 }),
    ];
    const show = showOf([ratedMatch(['a', 'b'], 100, { duration: 13, notes: ['AllOut'] })]);
    const { wrestlers, changes } = applyShowProgression(roster, show);

    expect(byId(wrestlers, 'a')).toMatchObject({ popularity: 96, momentum: 100, fatigue: 100 });
    // 13 * 0.8 + 15 = 25.4 → 25
    expect(byId(wrestlers, 'b')).toMatchObject({ popularity: 51, momentum: 0, fatigue: 25 });
    expect(byId(wrestlers, 'idle').fatigue).toBe(40);
    // Schimbările raportate sunt cele reale, după clamp
    expect(changes.a).toEqual({ popularity: 2, momentum: 2, fatigue: 10 });
    expect(changes.idle).toBeUndefined();
  });

  it('accumulates across several matches for the same wrestler', () => {
    const roster = [makeWrestler('a'), makeWrestler('b'), makeWrestler('c')];
    const show = showOf([ratedMatch(['a', 'b'], 50), ratedMatch(['a', 'c'], 50)]);
    const a = byId(applyShowProgression(roster, show).wrestlers, 'a');
    expect(a.momentum).toBe(60);
    expect(a.fatigue).toBe(16);
  });

  it('uses pre-show popularity for every segment (order does not matter)', () => {
    const roster = [makeWrestler('a', { popularity: 44 }), makeWrestler('b', { popularity: 10 }), makeWrestler('c', { popularity: 10 })];
    const order1 = showOf([ratedMatch(['a', 'b'], 50), ratedMatch(['a', 'c'], 50)]);
    const order2 = showOf([ratedMatch(['a', 'c'], 50), ratedMatch(['a', 'b'], 50)]);
    // 50 > 44 + 5 în ambele meciuri → +2 +2, indiferent de ordine
    expect(byId(applyShowProgression(roster, order1).wrestlers, 'a').popularity).toBe(48);
    expect(byId(applyShowProgression(roster, order2).wrestlers, 'a').popularity).toBe(48);
  });

  it('does not mutate the input roster', () => {
    const roster = [makeWrestler('a'), makeWrestler('b')];
    const before = structuredClone(roster);
    applyShowProgression(roster, showOf([ratedMatch(['a', 'b'], 90)]));
    expect(roster).toEqual(before);
  });
});

describe('applyRest', () => {
  it('-10 fatigue (min 0) only for wrestlers who did not wrestle', () => {
    const roster = [
      makeWrestler('worked', { fatigue: 50 }),
      makeWrestler('rested', { fatigue: 50 }),
      makeWrestler('almostFresh', { fatigue: 4 }),
    ];
    const result = applyRest(roster, new Set(['worked']));
    expect(result.map((w) => w.fatigue)).toEqual([50, 40, 0]);
  });
});

describe('finances', () => {
  it('revenue = prestige * 100 + showRating * 50', () => {
    expect(calculateShowRevenue(45, 70)).toBe(8000);
    expect(calculateShowRevenue(0, 0)).toBe(0);
  });

  it('prestige moves by 1 when the show is 10+ points above or below it', () => {
    expect(updatePrestige(45, 55)).toBe(46);
    expect(updatePrestige(45, 54)).toBe(45);
    expect(updatePrestige(45, 35)).toBe(44);
    expect(updatePrestige(45, 36)).toBe(45);
    expect(updatePrestige(100, 100)).toBe(100);
    expect(updatePrestige(0, 0)).toBe(0);
    // Scară reală: cel mult o creștere la 4 săptămâni, și doar cu vedete la nivelul prestigiului.
    expect(updatePrestige(45, 60, { week: 10, lastGainWeek: 8, ceiling: 60 })).toBe(45);
    expect(updatePrestige(45, 60, { week: 12, lastGainWeek: 8, ceiling: 60 })).toBe(46);
    expect(updatePrestige(45, 60, { week: 12, ceiling: 40 })).toBe(45);
    expect(updatePrestige(45, 30, { week: 10, lastGainWeek: 9, ceiling: 10 })).toBe(44);
  });

  const contract = (id: string, type: Contract['type'], wagePerMonth: number, promotionId = 'p'): Contract => ({
    id: `c-${id}`,
    wrestlerId: id,
    promotionId,
    type,
    wagePerMonth,
    expiresWeek: 52,
  });

  it('weekly wage = monthly * 12 / 52, rounded', () => {
    expect(weeklyWage(contract('a', 'Exclusive', 5200))).toBe(1200);
    expect(weeklyWage(contract('a', 'Exclusive', 4800))).toBe(1108);
  });

  it('payroll: exclusive every week, pay-per-appearance only when they appeared', () => {
    const contracts = [
      contract('ex', 'Exclusive', 5200),
      contract('ppa', 'PayPerAppearance', 2600),
      contract('other', 'Exclusive', 5200, 'rival'),
    ];
    expect(calculateWeeklyPayroll(contracts, 'p', new Set())).toBe(1200);
    expect(calculateWeeklyPayroll(contracts, 'p', new Set(['ppa']))).toBe(1800);
  });
});

describe('processShow', () => {
  const roster = [makeWrestler('a'), makeWrestler('b'), makeWrestler('ppa')];
  const contracts: Contract[] = [
    { id: 'c1', wrestlerId: 'a', promotionId: 'p', type: 'Exclusive', wagePerMonth: 5200, expiresWeek: 52 },
    { id: 'c2', wrestlerId: 'ppa', promotionId: 'p', type: 'PayPerAppearance', wagePerMonth: 2600, expiresWeek: 52 },
  ];
  const promotion = { ...makePromotion(0.6), money: 10_000, prestige: 45 };
  const show = showOf([{ ...makeAngle(['ppa']), rating: 60 }, ratedMatch(['a', 'b'], 70)], 70);

  it('adds revenue, records expenses, updates prestige and roster', () => {
    const out = processShow({ show, wrestlers: roster, promotion, contracts });
    const f = out.show.finance;
    expect(f?.broadcast).toBe(Math.round(200 * 4.5 ** 3 + 70 * 100)); // streaming, fără contract TV (Faza 17)
    expect(out.show.revenue).toBe((f?.tickets ?? 0) + (f?.merch ?? 0) + (f?.broadcast ?? 0));
    expect(out.show.expenses).toBe(1200 + 600);
    // Salariile se scad la Advance Week; producția și sala la show (Faza 16).
    expect(out.promotion.money).toBe(10_000 + (out.show.revenue ?? 0) - (f?.production ?? 0) - (f?.venueRent ?? 0));
    expect(out.promotion.prestige).toBe(46);
    expect(byId(out.wrestlers, 'a').popularity).toBe(52);
    expect(out.changes.a).toEqual({ popularity: 2, momentum: 5, fatigue: 8 });
  });

  it('does not mutate its inputs', () => {
    const before = structuredClone({ show, roster, promotion });
    processShow({ show, wrestlers: roster, promotion, contracts });
    expect({ show, roster, promotion }).toEqual(before);
  });
});

describe('advanceDay', () => {
  const roster = [makeWrestler('worker', { fatigue: 30 }), makeWrestler('idle', { fatigue: 30 })];
  const contracts: Contract[] = [
    { id: 'c1', wrestlerId: 'worker', promotionId: 'p', type: 'Exclusive', wagePerMonth: 5200, expiresWeek: 52 },
  ];
  const promotion = { ...makePromotion(0.6), money: 10_000 };
  const weekShow = showOf([ratedMatch(['worker', 'other'], 50)]);

  it('mid-week: only the day changes (no rest, no wages)', () => {
    const out = advanceDay({ currentDay: 5, wrestlers: roster, promotion, contracts, weekShow });
    expect(out.currentDay).toBe(6);
    expect(out.weekEnded).toBe(false);
    expect(out.payroll).toBe(0);
    expect(out.promotion.money).toBe(10_000);
    expect(out.wrestlers.map((w) => w.fatigue)).toEqual([30, 30]);
  });

  it('Sunday → Monday ends the week: rest for non-wrestlers and wages paid', () => {
    const out = advanceDay({ currentDay: 7, wrestlers: roster, promotion, contracts, weekShow });
    expect(out.currentDay).toBe(8);
    expect(out.weekEnded).toBe(true);
    expect(out.payroll).toBe(1200);
    expect(out.promotion.money).toBe(8800);
    expect(out.wrestlers.map((w) => w.fatigue)).toEqual([30, 20]);
  });

  it('a full week of days equals one week of rest and wages', () => {
    let state = { currentDay: 1, wrestlers: roster, promotion };
    for (let i = 0; i < 7; i++) {
      const out = advanceDay({ ...state, contracts, weekShow: undefined });
      state = { currentDay: out.currentDay, wrestlers: out.wrestlers, promotion: out.promotion };
    }
    expect(state.currentDay).toBe(8);
    expect(state.promotion.money).toBe(8800);
    expect(state.wrestlers.map((w) => w.fatigue)).toEqual([20, 20]);
  });
});

describe('advanceWeek', () => {
  const roster = [makeWrestler('worker', { fatigue: 30 }), makeWrestler('talker', { fatigue: 30 }), makeWrestler('idle', { fatigue: 30 })];
  const contracts: Contract[] = [
    { id: 'c1', wrestlerId: 'worker', promotionId: 'p', type: 'Exclusive', wagePerMonth: 5200, expiresWeek: 52 },
    { id: 'c2', wrestlerId: 'talker', promotionId: 'p', type: 'PayPerAppearance', wagePerMonth: 2600, expiresWeek: 52 },
  ];
  const promotion = { ...makePromotion(0.6), money: 10_000 };

  it('pays wages, rests non-wrestlers (angle-only counts as rested) and moves to next week', () => {
    const weekShow = showOf([{ ...makeAngle(['talker']), rating: 60 }, ratedMatch(['worker', 'idle'], 50)]);
    const out = advanceWeek({ currentWeek: 3, wrestlers: roster, promotion, contracts, weekShow });
    expect(out.currentWeek).toBe(4);
    expect(out.payroll).toBe(1800);
    expect(out.promotion.money).toBe(8200);
    expect(out.wrestlers.map((w) => w.fatigue)).toEqual([30, 20, 30]);
  });

  it('a week without a show: exclusive wages still paid, everyone rests', () => {
    const out = advanceWeek({ currentWeek: 1, wrestlers: roster, promotion, contracts, weekShow: undefined });
    expect(out.payroll).toBe(1200);
    expect(out.wrestlers.every((w) => w.fatigue === 20)).toBe(true);
  });

  it('money can go negative', () => {
    const out = advanceWeek({ currentWeek: 1, wrestlers: roster, promotion: { ...promotion, money: 100 }, contracts, weekShow: undefined });
    expect(out.promotion.money).toBe(-1100);
  });
});
