import { describe, expect, it } from 'vitest';
import type { MatchFinish, Segment, Show, Title } from '@/types/game';
import { validateSegment } from '../bookingValidation';
import { simulateMatch } from '../matchEngine';
import { calculateSegmentChanges } from '../progressionEngine';
import { hasTeams, matchTypeOf, reshapeSides, sidesOf, validateSides, winnerIdsOf } from '../sidesEngine';
import { processTitleMatches } from '../titleEngine';
import { makeAngle, makeContext, makeMatch, makeWrestler, noVariance } from './fixtures';

function match(sides: string[][], winnerId?: string, extra: Partial<Segment> = {}): Segment {
  const segment: Segment = {
    id: 'm',
    type: 'Match',
    participantIds: sides.flat(),
    sides,
    durationMinutes: 10,
    roadAgentNotes: [],
    ...extra,
  };
  if (winnerId !== undefined) segment.winnerId = winnerId;
  return segment;
}

describe('sides and match types', () => {
  it('a match without sides has one side per participant; angles have none', () => {
    expect(sidesOf(makeMatch(['a', 'b', 'c'], 10))).toEqual([['a'], ['b'], ['c']]);
    expect(sidesOf(makeAngle(['a']))).toEqual([]);
    expect(hasTeams(makeMatch(['a', 'b'], 10))).toBe(false);
    expect(hasTeams(match([['a', 'b'], ['c', 'd']]))).toBe(true);
  });

  it('derives the match type from the sides', () => {
    expect(matchTypeOf([['a'], ['b']])).toBe('Singles');
    expect(matchTypeOf([['a'], ['b'], ['c']])).toBe('TripleThreat');
    expect(matchTypeOf([['a'], ['b'], ['c'], ['d']])).toBe('FatalFourWay');
    expect(matchTypeOf([['a'], ['b'], ['c'], ['d'], ['e']])).toBe('MultiMan');
    expect(matchTypeOf([['a', 'b'], ['c', 'd']])).toBe('Tag');
    expect(matchTypeOf([['a', 'b', 'c'], ['d', 'e', 'f']])).toBe('SixManTag');
    expect(matchTypeOf([['a', 'b'], ['c', 'd'], ['e', 'f']])).toBe('MultiTeamTag');
    expect(matchTypeOf([['a'], ['b', 'c']])).toBe('Handicap');
  });
});

describe('reshapeSides', () => {
  it('fills the sides in order, keeping empty team slots but not empty solo sides', () => {
    expect(reshapeSides(['a', 'b', 'c'], [2, 2])).toEqual([['a', 'b'], ['c']]);
    expect(reshapeSides(['a', 'b'], [3, 3])).toEqual([['a', 'b'], []]);
    expect(reshapeSides(['a', 'b', 'c', 'd', 'e'], [1, 1, 1])).toEqual([['a'], ['b'], ['c']]);
    expect(reshapeSides(['a'], [1, 1, 1, 1])).toEqual([['a']]);
    expect(reshapeSides(['a', 'b', 'c'], [1, 2])).toEqual([['a'], ['b', 'c']]);
  });
});

describe('winnerIdsOf', () => {
  it('the whole side of the wrestler who won the fall wins', () => {
    expect(winnerIdsOf(match([['a', 'b'], ['c', 'd']], 'd'))).toEqual(['c', 'd']);
    expect(winnerIdsOf(match([['a', 'b', 'c'], ['d', 'e', 'f']], 'e'))).toEqual(['d', 'e', 'f']);
    expect(winnerIdsOf(match([['a'], ['b', 'c']], 'a'))).toEqual(['a']);
  });

  it('only the winner in singles; nobody without a winner', () => {
    expect(winnerIdsOf(makeMatch(['a', 'b'], 10))).toEqual(['a']);
    expect(winnerIdsOf(match([['a', 'b'], ['c', 'd']]))).toEqual([]);
  });
});

describe('validateSides', () => {
  it('accepts tag, 6-man, handicap and triple threat sides that match the participants', () => {
    expect(validateSides(match([['a', 'b'], ['c', 'd']], 'a'))).toEqual([]);
    expect(validateSides(match([['a', 'b', 'c'], ['d', 'e', 'f']], 'a'))).toEqual([]);
    expect(validateSides(match([['a'], ['b', 'c']], 'a'))).toEqual([]);
    expect(validateSides(match([['a'], ['b'], ['c']], 'a', { titleId: 't' }))).toEqual([]);
    expect(validateSides(makeMatch(['a', 'b'], 10))).toEqual([]);
  });

  it('rejects bad side sizes, out-of-sync participants, one side, and titles with teams', () => {
    expect(validateSides(match([['a', 'b', 'c', 'd'], ['e']], 'a'))).toContain('Each side needs 1-3 wrestlers.');
    expect(validateSides(match([[], ['e']], 'e'))).toContain('Each side needs 1-3 wrestlers.');
    expect(validateSides({ ...match([['a', 'b'], ['c', 'd']]), participantIds: ['a', 'b', 'c'] })).toContain(
      'Sides and participants are out of sync.',
    );
    expect(validateSides(match([['a', 'b']], 'a'))).toContain('A match needs at least 2 sides.');
    // Titlurile cu echipe le validează titleEngine (Faza 13), după nivelul titlului.
    expect(validateSides(match([['a', 'b'], ['c', 'd']], 'a', { titleId: 't' }))).toEqual([]);
  });

  it('DQ and count-out need exactly 2 sides; angles have no sides or finish', () => {
    const dq: Partial<Segment> = { finish: 'DQ' };
    expect(validateSides(match([['a'], ['b']], 'a', dq))).toEqual([]);
    expect(validateSides(match([['a'], ['b'], ['c']], 'a', { finish: 'CountOut' }))).toContain(
      'Only matches with 2 sides can end by DQ or count-out.',
    );
    expect(validateSides(match([['a'], ['b'], ['c']], 'a', { finish: 'Submission' }))).toEqual([]);
    expect(validateSides({ ...makeAngle(['a']), sides: [['a']], finish: 'DQ' })).toEqual([
      'Only matches have sides.',
      'Only matches have a finish.',
    ]);
  });

  it('is part of validateSegment', () => {
    const wrestlers = ['a', 'b', 'c'].map((id) => makeWrestler(id));
    expect(validateSegment(match([['a'], ['b', 'c']], 'a'), wrestlers)).toEqual([]);
    expect(validateSegment(match([['a'], ['b'], ['c']], 'a', { finish: 'DQ' }), wrestlers)).toEqual([
      'Only matches with 2 sides can end by DQ or count-out.',
    ]);
  });
});

describe('finishes', () => {
  const wrestlers = ['a', 'b'].map((id) => makeWrestler(id));
  const rate = (finish?: MatchFinish, extra: Partial<Segment> = {}) =>
    simulateMatch(match([['a'], ['b']], 'a', { ...(finish ? { finish } : {}), ...extra }), makeContext(wrestlers), noVariance);

  it('DQ and count-out cost 3 points like a dirty finish, without stacking; submission costs nothing', () => {
    const clean = rate().rating;
    expect(rate('Submission').rating).toBe(clean);
    expect(rate('DQ').rating).toBe(clean - 3);
    expect(rate('CountOut').rating).toBe(clean - 3);
    expect(rate('DQ', { roadAgentNotes: ['DirtyFinish'] }).rating).toBe(clean - 3);
    expect(rate('DQ').notes).toContain('The crowd wanted a decisive finish.');
  });

  it('DQ protects the loser momentum like a dirty finish', () => {
    const pops = new Map([
      ['a', 50],
      ['b', 50],
    ]);
    const changes = calculateSegmentChanges({ ...match([['a'], ['b']], 'a', { finish: 'DQ' }), rating: 50 }, pops);
    expect(changes.a?.momentum).toBe(2);
    expect(changes.b?.momentum).toBe(-1);
  });
});

describe('titles and finishes', () => {
  const title = (holderId?: string): Title => ({
    id: 't',
    name: 'Belt',
    promotionId: 'p',
    prestige: 50,
    tier: 'World',
    holderIds: holderId ? [holderId] : [],
    history: holderId ? [{ holderIds: [holderId], wonWeek: 0, defenses: 0 }] : [],
  });
  const show = (segment: Segment): Show => ({ id: 's', name: 'S', week: 4, promotionId: 'p', segments: [segment] });
  const wrestlers = ['a', 'b', 'c'].map((id) => makeWrestler(id));

  it('the champion keeps the title when losing by DQ or count-out (counts as a defense)', () => {
    for (const finish of ['DQ', 'CountOut'] as const) {
      const out = processTitleMatches(show(match([['a'], ['b']], 'b', { titleId: 't', finish, rating: 55 })), [title('a')], wrestlers);
      expect(out.titles[0]?.holderIds).toEqual(['a']);
      expect(out.titles[0]?.history).toEqual([{ holderIds: ['a'], wonWeek: 0, defenses: 1 }]);
      expect(out.show.segments[0]?.notes?.[0]).toMatch(/A lost by .* but retained the Belt\./);
    }
  });

  it('a submission win changes the champion; a vacant title is not won by DQ', () => {
    const sub = processTitleMatches(show(match([['a'], ['b']], 'b', { titleId: 't', finish: 'Submission', rating: 55 })), [title('a')], wrestlers);
    expect(sub.titles[0]?.holderIds).toEqual(['b']);
    const vacant = processTitleMatches(show(match([['a'], ['b']], 'b', { titleId: 't', finish: 'DQ', rating: 55 })), [title()], wrestlers);
    expect(vacant.titles[0]?.holderIds).toEqual([]);
    expect(vacant.show.segments[0]?.notes).toEqual(['The Belt remains vacant.']);
  });

  it('a triple threat title match changes hands normally', () => {
    const out = processTitleMatches(show(match([['a'], ['b'], ['c']], 'c', { titleId: 't', rating: 60 })), [title('a')], wrestlers);
    expect(out.titles[0]?.holderIds).toEqual(['c']);
  });
});
