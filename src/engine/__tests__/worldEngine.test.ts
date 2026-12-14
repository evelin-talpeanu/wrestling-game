import { describe, expect, it } from 'vitest';
import type { Feud, Promotion, Segment, Show, Title } from '@/types/game';
import { calculateShowFinance } from '../economyEngine';
import {
  aiShowDay,
  bookingStyleOf,
  plannedAiShows,
  ratingsWar,
  rivalShare,
  rivalShow,
  rumourNews,
  showNews,
  styleAiCard,
  WORLD_II,
} from '../worldEngine';
import { makePromotion, makeWrestler } from './fixtures';

const promo = (id: string, inRing: number, prestige = 50, extra: Partial<Promotion> = {}): Promotion => ({
  ...makePromotion(inRing),
  id,
  prestige,
  ...extra,
});
const match = (id: string, ids: string[], minutes: number, extra: Partial<Segment> = {}): Segment => ({
  id,
  type: 'Match',
  participantIds: ids,
  winnerId: ids[0],
  durationMinutes: minutes,
  roadAgentNotes: ['CleanFinish'],
  ...extra,
});
const angle: Segment = { id: 'ang', type: 'Angle', participantIds: ['x'], durationMinutes: 6, roadAgentNotes: [] };

describe('booking styles', () => {
  it('is derived from the product unless set', () => {
    expect(bookingStyleOf(promo('a', 0.7))).toBe('Workrate');
    expect(bookingStyleOf(promo('a', 0.5))).toBe('Story');
    expect(bookingStyleOf(promo('a', 0.3))).toBe('Stars');
    expect(bookingStyleOf(promo('a', 0.7, 50, { bookingStyle: 'Stars' }))).toBe('Stars');
  });

  it('shapes the AI card: workrate main events, storytelling feuds, short star undercards, PPV stipulations', () => {
    const card = [match('under', ['e', 'f'], 8), angle, match('co', ['c', 'd'], 12), match('main', ['a', 'b'], 15)];
    const feud: Feud = { id: 'f', promotionId: 'p', wrestlerIds: ['c', 'd'], heat: 30, startedWeek: 1 };

    const workrate = styleAiCard(card, 'Workrate', 'TV');
    expect(workrate[3]).toMatchObject({ aim: 'StealTheShow', durationMinutes: 15 + WORLD_II.workrateExtraMinutes });
    expect(workrate[0]?.aim).toBeUndefined();
    expect(workrate[3]?.stipulation).toBeUndefined();

    const story = styleAiCard(card, 'Story', 'TV', feud);
    expect(story.map((s) => s.aim)).toEqual([undefined, undefined, 'Story', undefined]);

    const stars = styleAiCard(card, 'Stars', 'PPV');
    expect(stars[0]?.aim).toBe('ShortAndSweet');
    expect(stars[3]?.stipulation).toBe('NoDQ');
    expect(styleAiCard(card, 'Story', 'PPV')[3]?.stipulation).toBe('Cage');
    // Un Main Event tag nu primește stipulație.
    const tag = [match('main', ['a', 'b', 'c', 'd'], 15, { sides: [['a', 'b'], ['c', 'd']] })];
    expect(styleAiCard(tag, 'Workrate', 'PPV')[0]?.stipulation).toBeUndefined();
  });
});

describe('competition', () => {
  const big = promo('big', 0.5, 80);
  const small = promo('small', 0.5, 20);
  const euro = promo('euro', 0.5, 90, { region: 'Europe' });

  it('finds the most prestigious rival show the same day in the same region', () => {
    const week = 10;
    const day = aiShowDay(week);
    const planned = plannedAiShows([big, small, euro], 'player', week);
    expect(planned).toHaveLength(3);
    expect(rivalShow('player', day, 'NorthAmerica', planned, [big, small, euro])).toEqual({ promotionId: 'big', prestige: 80 });
    expect(rivalShow('big', day, 'NorthAmerica', planned, [big, small, euro])).toEqual({ promotionId: 'small', prestige: 20 });
    expect(rivalShow('player', day - 1, 'NorthAmerica', planned, [big, small, euro])).toBeUndefined();
    expect(rivalShow('x', day, 'NorthAmerica', [{ promotionId: 'big', day, region: 'NorthAmerica', type: 'House' }], [big])).toBeUndefined();
  });

  it('a rival takes a share of the crowd, more when it is more prestigious', () => {
    expect(rivalShare(50, undefined)).toBe(1);
    expect(rivalShare(50, { promotionId: 'r', prestige: 50 })).toBeCloseTo(1 - WORLD_II.rivalDemandCut / 2);
    expect(rivalShare(20, { promotionId: 'r', prestige: 80 })).toBeLessThan(rivalShare(80, { promotionId: 'r', prestige: 20 }));

    const show: Show = { id: 's', name: 'S', week: 1, promotionId: 'p', segments: [match('m', ['a', 'b'], 10)], overallRating: 60 };
    const wrestlers = [makeWrestler('a', { popularity: 70 }), makeWrestler('b', { popularity: 60 })];
    const p = promo('p', 0.5, 50);
    const alone = calculateShowFinance(show, wrestlers, p);
    const contested = calculateShowFinance({ ...show, rival: { promotionId: 'r', prestige: 50 } }, wrestlers, p);
    expect(contested.demand).toBeLessThan(alone.demand);
    expect(contested.lostToRival).toBeGreaterThan(0);
    expect(alone.lostToRival).toBeUndefined();
  });
});

describe('news', () => {
  const title = (holderIds: string[]): Title => ({ id: 't', name: 'Belt', promotionId: 'p', prestige: 50, tier: 'World', holderIds, history: [] });
  const show: Show = {
    id: 's',
    name: 'Big Night',
    week: 4,
    promotionId: 'p',
    segments: [match('under', ['c', 'd'], 8), match('main', ['b', 'a'], 15)],
    overallRating: 72,
  };

  it('reports the main event result and title changes', () => {
    expect(showNews(show, [title(['a'])], [title(['b'])])).toEqual([
      { week: 4, promotionId: 'p', wrestlerId: 'b', kind: 'result', showName: 'Big Night', opponentIds: ['a'], rating: 72 },
      { week: 4, promotionId: 'p', wrestlerId: 'b', kind: 'titleChange', titleId: 't' },
    ]);
    expect(showNews(show, [title(['b'])], [title(['b'])]).map((e) => e.kind)).toEqual(['result']);
    expect(showNews(show, [title(['b'])], [title([])]).map((e) => e.kind)).toEqual(['result']); // vacant: nu e știre
  });

  it('turns new rival offers into rumours', () => {
    const old = [{ wrestlerId: 'x', promotionId: 'ai', wagePerMonth: 1000, sinceWeek: 1 }];
    const now = [...old, { wrestlerId: 'y', promotionId: 'ai', wagePerMonth: 2000, sinceWeek: 2 }, { wrestlerId: 'z', promotionId: 'ai', wagePerMonth: 900, sinceWeek: 2 }];
    const contracts = [{ id: 'c', wrestlerId: 'y', promotionId: 'player', type: 'Exclusive' as const, wagePerMonth: 1, expiresWeek: 3 }];
    expect(rumourNews(old, now, contracts, 2)).toEqual([
      { week: 2, promotionId: 'player', wrestlerId: 'y', kind: 'rumour', otherPromotionId: 'ai' },
      { week: 2, promotionId: 'ai', wrestlerId: 'z', kind: 'rumour', otherPromotionId: 'ai' },
    ]);
  });

  it('ranks the best TV / PPV show of each promotion in a week', () => {
    const s = (promotionId: string, rating: number, extra: Partial<Show> = {}): Show => ({
      id: `${promotionId}${rating}`, name: `${promotionId}-${rating}`, week: 4, promotionId, segments: [], overallRating: rating, ...extra,
    });
    expect(ratingsWar([s('a', 50), s('a', 70), s('b', 60), s('b', 90, { type: 'House' }), s('c', 99, { week: 3 })], 4)).toEqual([
      { promotionId: 'a', rating: 70, showName: 'a-70' },
      { promotionId: 'b', rating: 60, showName: 'b-60' },
    ]);
  });
});
