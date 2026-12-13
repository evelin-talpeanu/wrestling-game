import { describe, expect, it } from 'vitest';
import type { Contract, Feud, Show, ShowSchedule, Title } from '@/types/game';
import { playHouseShow } from '../aiEngine';
import { PPV, SHOW_TYPE_RULES } from '../balance';
import { DEFAULT_SCHEDULE, isShowDay, nextPpvWeek, scheduleOf, showsOfWeek, showTypeOfWeek } from '../calendar';
import { advanceWeek, calculateShowRevenue, calculateWeeklyPayroll, processShow } from '../progressionEngine';
import { weeklyFeudDecay } from '../feudEngine';
import { runShow } from '../showEngine';
import { makeContext, makeMatch, makePromotion, makeWrestler, noVariance } from './fixtures';

const schedule: ShowSchedule = { tvDays: ['Monday', 'Wednesday'], ppvDay: 'Sunday', ppvEveryWeeks: 3, houseShows: false };

describe('schedule', () => {
  it('several TV shows a week, plus a PPV every Nth week on its own day', () => {
    expect(showsOfWeek(schedule, 2)).toEqual([
      { day: 'Monday', type: 'TV' },
      { day: 'Wednesday', type: 'TV' },
    ]);
    expect(showsOfWeek(schedule, 3)).toEqual([
      { day: 'Monday', type: 'TV' },
      { day: 'Wednesday', type: 'TV' },
      { day: 'Sunday', type: 'PPV' },
    ]);
    expect(showTypeOfWeek(schedule, 3)).toBe('PPV');
    expect(nextPpvWeek(schedule, 4)).toBe(6);
    expect(nextPpvWeek(schedule, 6)).toBe(6);
  });

  it('a PPV on a TV day takes that show’s place', () => {
    expect(showsOfWeek({ ...schedule, ppvDay: 'Wednesday' }, 3)).toEqual([
      { day: 'Monday', type: 'TV' },
      { day: 'Wednesday', type: 'PPV' },
    ]);
  });

  it('show days follow the schedule (day 15 = Monday of week 3, day 21 = its Sunday)', () => {
    expect(isShowDay(15, schedule)).toBe(true);
    expect(isShowDay(17, schedule)).toBe(true);
    expect(isShowDay(18, schedule)).toBe(false);
    expect(isShowDay(21, schedule)).toBe(true);
    expect(isShowDay(14, schedule)).toBe(false); // Sunday of week 2: no PPV
    expect(scheduleOf({})).toBe(DEFAULT_SCHEDULE);
  });
});

describe('several shows in a week', () => {
  const promotion = { ...makePromotion(0.6), id: 'p' };
  const a = makeWrestler('a', { fatigue: 30 });
  const b = makeWrestler('b', { fatigue: 30 });
  const c = makeWrestler('c', { fatigue: 30 });
  const contracts: Contract[] = ['a', 'b', 'c'].map((id) => ({
    id, wrestlerId: id, promotionId: 'p', type: 'PayPerAppearance', wagePerMonth: 1300, expiresWeek: 99,
  }));
  const tv1: Show = { id: '1', name: 'TV 1', week: 2, promotionId: 'p', segments: [makeMatch(['a', 'b'], 10)] };
  const tv2: Show = { id: '2', name: 'TV 2', week: 2, promotionId: 'p', segments: [makeMatch(['a'], 10)] };

  it('per-appearance wages are paid once for anyone in any show; only those who never wrestled rest', () => {
    const out = advanceWeek({ currentWeek: 2, wrestlers: [a, b, c], promotion, contracts, weekShow: tv1, moreShows: [tv2] });
    expect(out.payroll).toBe(calculateWeeklyPayroll(contracts, 'p', new Set(['a', 'b'])));
    expect(out.wrestlers.find((w) => w.id === 'c')?.fatigue).toBeLessThan(30);
    expect(out.wrestlers.find((w) => w.id === 'a')?.fatigue).toBe(30);
  });

  it('a feud featured in any of the week’s shows keeps its heat', () => {
    const feud: Feud = { id: 'f', promotionId: 'p', wrestlerIds: ['a', 'b'], heat: 40, startedWeek: 1 };
    expect(weeklyFeudDecay([feud], [tv2, tv1], 2, 'p')[0]?.heat).toBe(40);
    expect(weeklyFeudDecay([feud], [tv2], 2, 'p')[0]?.heat).toBeLessThan(40);
  });
});

const show = (type: Show['type'], rating = 60): Show => ({
  id: 's',
  name: 'S',
  week: 3,
  promotionId: 'p',
  type,
  overallRating: rating,
  segments: [{ ...makeMatch(['a', 'b'], 10), winnerId: 'a', rating }],
});

describe('show types: money and progression', () => {
  const promotion = { ...makePromotion(0.6), id: 'p' };
  const wrestlers = [makeWrestler('a', { popularity: 30 }), makeWrestler('b', { popularity: 30 })];
  const contracts: Contract[] = wrestlers.map((w) => ({
    id: w.id, wrestlerId: w.id, promotionId: 'p', type: 'Exclusive', wagePerMonth: 1000, expiresWeek: 99,
  }));

  it('PPV earns ×2.5, a house show ×0.4 and pays no wages', () => {
    const base = calculateShowRevenue(promotion.prestige, 60);
    expect(processShow({ show: show('PPV'), wrestlers, promotion, contracts }).show.revenue).toBe(base * SHOW_TYPE_RULES.PPV.revenue);
    const house = processShow({ show: show('House'), wrestlers, promotion, contracts });
    expect(house.show.revenue).toBe(Math.round(base * SHOW_TYPE_RULES.House.revenue));
    expect(house.show.expenses).toBe(0);
  });

  it('a house show leaves popularity, momentum and prestige alone but tires the workers', () => {
    const house = processShow({ show: show('House', 90), wrestlers, promotion, contracts });
    expect(house.wrestlers.map((w) => [w.popularity, w.momentum])).toEqual(wrestlers.map((w) => [w.popularity, w.momentum]));
    expect(house.wrestlers[0]?.fatigue).toBeGreaterThan(wrestlers[0]?.fatigue ?? 0);
    expect(house.promotion.prestige).toBe(promotion.prestige);
    const tv = processShow({ show: show('TV', 90), wrestlers, promotion, contracts });
    expect(tv.wrestlers[0]?.popularity).toBeGreaterThan(30);
  });
});

describe('show types: ratings', () => {
  const roster = ['a', 'b'].map((id) => makeWrestler(id, { alignment: 'Tweener' }));
  const title: Title = {
    id: 't', name: 'Belt', promotionId: 'p', tier: 'World', prestige: 50, holderIds: ['a'],
    history: [{ holderIds: ['a'], wonWeek: 0, defenses: 0 }],
  };
  const rate = (type: Show['type'], segment = { ...makeMatch(['a', 'b'], 10), winnerId: 'a' }, extra = {}) =>
    runShow({ id: 's', name: 'S', week: 3, promotionId: 'p', type, segments: [segment] }, { ...makeContext(roster), ...extra }, noVariance)
      .segments[0];

  it('PPV crowds start hotter', () => {
    expect((rate('PPV')?.rating ?? 0) - (rate('TV')?.rating ?? 0)).toBe(1);
    expect(rate('PPV')?.notes).toContain('The crowd was hot (+1).');
  });

  it('title matches and Climax blow-offs mean more on PPV', () => {
    const titled = { ...makeMatch(['a', 'b'], 10), winnerId: 'a', titleId: 't' };
    const ppv = rate('PPV', titled, { titles: [title] });
    expect(ppv?.notes).toContain(`A title on pay-per-view means more (+${PPV.titleBonus}).`);
    const feud: Feud = { id: 'f', promotionId: 'p', wrestlerIds: ['a', 'b'], heat: 80, startedWeek: 1 };
    const blowOff = { ...makeMatch(['a', 'b'], 10), winnerId: 'a', blowOff: true };
    expect(rate('PPV', blowOff, { feuds: [feud] })?.notes).toContain(
      `The pay-per-view stage made the blow-off bigger (+${PPV.blowOffBonus}).`,
    );
    expect(rate('TV', blowOff, { feuds: [feud] })?.notes?.some((n) => n.includes('pay-per-view'))).toBe(false);
  });
});

describe('house shows', () => {
  it('book rested, healthy wrestlers of the promotion and run as type House', () => {
    const promotion = { ...makePromotion(0.6), id: 'p' };
    const wrestlers = ['a', 'b', 'c', 'd', 'x'].map((id) => makeWrestler(id, { fatigue: 0 }));
    wrestlers[3] = { ...makeWrestler('d'), injury: { weeksLeft: 2, weeks: 3, sinceWeek: 1 } };
    const contracts: Contract[] = ['a', 'b', 'c', 'd'].map((id) => ({
      id, wrestlerId: id, promotionId: 'p', type: 'Exclusive', wagePerMonth: 1000, expiresWeek: 99,
    }));
    const out = playHouseShow({ week: 2, promotion, wrestlers, contracts, chemistry: [] }, () => 0.5);
    expect(out?.show.type).toBe('House');
    const used = new Set(out?.show.segments.flatMap((s) => s.participantIds));
    expect(used.has('d')).toBe(false);
    expect(used.has('x')).toBe(false);
    expect(out?.show.expenses).toBe(0);
    expect(playHouseShow({ week: 2, promotion, wrestlers, contracts: [], chemistry: [] })).toBeUndefined();
  });
});
