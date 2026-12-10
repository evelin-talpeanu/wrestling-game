import { describe, expect, it } from 'vitest';
import type { Segment } from '@/types/game';
import { isCardValid, toggleRoadAgentNote, validateCard, validateSegment } from '../bookingValidation';
import { makeAngle, makeMatch, makeWrestler } from './fixtures';

const roster = [makeWrestler('a'), makeWrestler('b'), makeWrestler('c')];

describe('validateSegment', () => {
  it('accepts a valid match', () => {
    expect(validateSegment(makeMatch(['a', 'b'], 10), roster)).toEqual([]);
  });

  it('requires 2+ wrestlers and a winner for matches', () => {
    const seg: Segment = { ...makeMatch(['a'], 10), winnerId: undefined };
    expect(validateSegment(seg, roster)).toEqual(['A match needs at least 2 wrestlers.', 'Pick a winner.']);
  });

  it('rejects a winner who is not in the match', () => {
    expect(validateSegment({ ...makeMatch(['a', 'b'], 10), winnerId: 'c' }, roster)).toContain(
      'The winner must be in the match.',
    );
  });

  it('accepts a solo angle without a winner', () => {
    expect(validateSegment(makeAngle(['a']), roster)).toEqual([]);
  });

  it('rejects empty angles, duplicates, unknown ids and bad durations', () => {
    expect(validateSegment(makeAngle([]), roster)).toContain('An angle needs at least 1 wrestler.');
    expect(validateSegment(makeMatch(['a', 'a'], 10), roster)).toContain('A wrestler is listed twice.');
    expect(validateSegment(makeMatch(['a', 'zzz'], 10), roster)).toContain('Unknown wrestler in segment.');
    expect(validateSegment(makeMatch(['a', 'b'], 0), roster)).toContain('Duration must be 1-60 minutes.');
    expect(validateSegment(makeMatch(['a', 'b'], 61), roster)).toContain('Duration must be 1-60 minutes.');
  });
});

describe('validateCard', () => {
  it('an empty card is invalid', () => {
    expect(validateCard([], roster).cardErrors).toEqual(['Add at least one segment.']);
    expect(isCardValid([], roster)).toBe(false);
  });

  it('indexes segment errors by id', () => {
    const bad = { ...makeAngle([]), id: 'bad' };
    const { segmentErrors } = validateCard([makeMatch(['a', 'b'], 10), bad], roster);
    expect(Object.keys(segmentErrors)).toEqual(['bad']);
  });
});

describe('toggleRoadAgentNote', () => {
  it('adds and removes a note', () => {
    expect(toggleRoadAgentNote([], 'AllOut')).toEqual(['AllOut']);
    expect(toggleRoadAgentNote(['AllOut'], 'AllOut')).toEqual([]);
  });

  it('Clean and Dirty finish are mutually exclusive', () => {
    expect(toggleRoadAgentNote(['CleanFinish', 'AllOut'], 'DirtyFinish')).toEqual(['AllOut', 'DirtyFinish']);
  });

  it('Call in ring and Scripted are mutually exclusive', () => {
    expect(toggleRoadAgentNote(['Scripted'], 'CallInRing')).toEqual(['CallInRing']);
  });
});
