import { describe, expect, it } from 'vitest';
import { parseTitle } from '@/data/parse';
import type { Segment, Show, Title } from '@/types/game';
import { validateCard } from '../bookingValidation';
import { simulateSegment } from '../showEngine';
import {
  processTitleMatches,
  reignLength,
  titleMatchModifier,
  titlesHeldBy,
  updateTitlePrestige,
  validateTitleCard,
  validateTitleSegment,
} from '../titleEngine';
import { makeAngle, makeContext, makeMatch, makeWrestler, noVariance } from './fixtures';

function makeTitle(id: string, prestige: number, holderId?: string): Title {
  return {
    id,
    name: `${id.toUpperCase()} Title`,
    promotionId: 'p',
    prestige,
    tier: 'World',
    holderIds: holderId ? [holderId] : [],
    history: holderId ? [{ holderIds: [holderId], wonWeek: 0, defenses: 2 }] : [],
  };
}

function titleMatch(ids: string[], winnerId: string, titleId: string, rating: number): Segment {
  return { ...makeMatch(ids, 10), winnerId, titleId, rating, notes: [] };
}

function showOf(segments: Segment[], week = 5): Show {
  return { id: 's', name: 'Show', week, promotionId: 'p', segments, overallRating: 60 };
}

// Tweenerii nu primesc bonus / penalizare de aliniere (Faza 9), ca testele să măsoare doar titlul.
const roster = [
  makeWrestler('a', { name: 'Champ' }),
  makeWrestler('b', { name: 'Challenger', alignment: 'Tweener' }),
  makeWrestler('c', { alignment: 'Tweener' }),
];

describe('titleMatchModifier', () => {
  it('is (prestige - 50) / 10, between -5 and +5', () => {
    expect(titleMatchModifier(makeTitle('t', 62))).toBeCloseTo(1.2);
    expect(titleMatchModifier(makeTitle('t', 50))).toBe(0);
    expect(titleMatchModifier(makeTitle('t', 100))).toBe(5);
    expect(titleMatchModifier(makeTitle('t', 0))).toBe(-5);
  });
});

describe('simulateSegment with a title on the line', () => {
  it('adds the prestige bonus and a note', () => {
    const ctx = { ...makeContext(roster), titles: [makeTitle('t', 70, 'a')] };
    const result = simulateSegment({ ...makeMatch(['a', 'b'], 10), titleId: 't' }, ctx, noVariance);
    expect(result.rating).toBe(52);
    expect(result.notes).toContain('The T Title was on the line (+2).');
  });

  it('a low-prestige title drags the rating down', () => {
    const ctx = { ...makeContext(roster), titles: [makeTitle('t', 20)] };
    expect(simulateSegment({ ...makeMatch(['a', 'b'], 10), titleId: 't' }, ctx, noVariance).rating).toBe(47);
  });

  it('non-title matches are unchanged', () => {
    const ctx = { ...makeContext(roster), titles: [makeTitle('t', 100, 'a')] };
    expect(simulateSegment(makeMatch(['a', 'b'], 10), ctx, noVariance).rating).toBe(50);
  });
});

describe('processTitleMatches', () => {
  it('title change: closes the old reign and starts a new one', () => {
    const titles = [makeTitle('t', 60, 'a')];
    const out = processTitleMatches(showOf([titleMatch(['a', 'b'], 'b', 't', 60)]), titles, roster);
    const t = out.titles[0];
    expect(t?.holderIds).toEqual(['b']);
    expect(t?.history).toEqual([
      { holderIds: ['a'], wonWeek: 0, defenses: 2, lostWeek: 5 },
      { holderIds: ['b'], wonWeek: 5, defenses: 0 },
    ]);
    expect(out.show.segments[0]?.notes).toContain('NEW CHAMPION: Challenger won the T Title!');
  });

  it('successful defense: same champion, +1 defense', () => {
    const out = processTitleMatches(showOf([titleMatch(['a', 'b'], 'a', 't', 60)]), [makeTitle('t', 60, 'a')], roster);
    expect(out.titles[0]?.holderIds).toEqual(['a']);
    expect(out.titles[0]?.history).toEqual([{ holderIds: ['a'], wonWeek: 0, defenses: 3 }]);
    expect(out.show.segments[0]?.notes).toContain('Champ retained the T Title.');
  });

  it('vacant title: the winner becomes the first champion', () => {
    const out = processTitleMatches(showOf([titleMatch(['b', 'c'], 'b', 't', 60)]), [makeTitle('t', 30)], roster);
    expect(out.titles[0]?.holderIds).toEqual(['b']);
    expect(out.titles[0]?.history).toEqual([{ holderIds: ['b'], wonWeek: 5, defenses: 0 }]);
    expect(out.show.segments[0]?.notes).toContain('Challenger won the vacant T Title!');
  });

  it('adjusts title prestige from the match rating', () => {
    const run = (rating: number) =>
      // Campionul are popularitatea egală cu prestigiul, ca atracția campionului să nu mute prestigiul.
      processTitleMatches(showOf([titleMatch(['a', 'b'], 'a', 't', rating)]), [makeTitle('t', 60, 'a')], roster.map((w) => ({ ...w, popularity: 60 })))
        .titles[0]?.prestige;
    expect(run(70)).toBe(61);
    expect(run(69)).toBe(60);
    expect(run(50)).toBe(59);
    expect(updateTitlePrestige(100, 100)).toBe(100);
  });

  it('ignores non-title segments and handles several titles in one show', () => {
    const titles = [makeTitle('t1', 60, 'a'), makeTitle('t2', 40)];
    const show = showOf([
      { ...makeAngle(['c']), rating: 70 },
      titleMatch(['b', 'c'], 'c', 't2', 50),
      titleMatch(['a', 'b'], 'a', 't1', 60),
    ]);
    const out = processTitleMatches(show, titles, roster);
    expect(out.show.segments[0]).toEqual(show.segments[0]);
    expect(titlesHeldBy('a', out.titles).map((t) => t.id)).toEqual(['t1']);
    expect(titlesHeldBy('c', out.titles).map((t) => t.id)).toEqual(['t2']);
  });

  it('does not mutate its inputs', () => {
    const titles = [makeTitle('t', 60, 'a')];
    const show = showOf([titleMatch(['a', 'b'], 'b', 't', 60)]);
    const before = structuredClone({ titles, show });
    processTitleMatches(show, titles, roster);
    expect({ titles, show }).toEqual(before);
  });
});

describe('title booking validation', () => {
  const titles = [makeTitle('t', 60, 'a'), makeTitle('v', 30)];

  it('the champion must be in a title match', () => {
    expect(validateTitleSegment({ ...makeMatch(['b', 'c'], 10), titleId: 't' }, titles, roster)).toEqual([
      'Champ must defend the T Title.',
    ]);
    expect(validateTitleSegment({ ...makeMatch(['a', 'c'], 10), titleId: 't' }, titles, roster)).toEqual([]);
  });

  it('a vacant title can be contested by anyone', () => {
    expect(validateTitleSegment({ ...makeMatch(['b', 'c'], 10), titleId: 'v' }, titles, roster)).toEqual([]);
  });

  it('rejects titles on angles and unknown titles', () => {
    expect(validateTitleSegment({ ...makeAngle(['a']), titleId: 't' }, titles, roster)).toEqual([
      'Only matches can be for a title.',
    ]);
    expect(validateTitleSegment({ ...makeMatch(['a', 'b'], 10), titleId: 'x' }, titles, roster)).toEqual([
      'Unknown title.',
    ]);
  });

  it('the same title cannot be on the card twice', () => {
    const segs = [
      { ...makeMatch(['a', 'b'], 10), id: 's1', titleId: 'v' },
      { ...makeMatch(['c', 'b'], 10), id: 's2', titleId: 'v' },
    ];
    expect(validateTitleCard(segs, titles)).toEqual(['The V Title is on the card twice.']);
    expect(validateCard(segs, roster, titles).cardErrors).toContain('The V Title is on the card twice.');
  });
});

describe('reignLength', () => {
  it('counts weeks until the loss, or until now for the current reign', () => {
    expect(reignLength({ holderIds: ['a'], wonWeek: 3, lostWeek: 10, defenses: 1 }, 20)).toBe(7);
    expect(reignLength({ holderIds: ['a'], wonWeek: 3, defenses: 1 }, 20)).toBe(17);
    expect(reignLength({ holderIds: ['a'], wonWeek: 5, defenses: 0 }, 5)).toBe(0);
    // O domnie de dinainte de start se numără de la săptămâna de start a jocului.
    expect(reignLength({ holderIds: ['a'], wonWeek: 0, defenses: 0 }, 1930, 1925)).toBe(5);
    expect(reignLength({ holderIds: ['a'], wonWeek: 0, lostWeek: 1927, defenses: 0 }, 1930, 1925)).toBe(2);
  });
});

describe('parseTitle', () => {
  it('rejects a holder that does not match the open reign', () => {
    const bad = { ...makeTitle('t', 60, 'a'), holderIds: ['b'] };
    expect(() => parseTitle(bad)).toThrow(/open reign/);
  });
});
