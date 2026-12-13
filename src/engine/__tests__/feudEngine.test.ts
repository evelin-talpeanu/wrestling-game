import { describe, expect, it } from 'vitest';
import { parseFeud } from '@/data/parse';
import type { Feud, Segment, Show } from '@/types/game';
import {
  activeFeudOf,
  applyShowHeat,
  createFeud,
  endFeud,
  FEUDS,
  feudForSegment,
  feudModifier,
  segmentHeatChange,
  validateNewFeud,
  weeklyFeudDecay,
} from '../feudEngine';
import { simulateSegment } from '../showEngine';
import { makeAngle, makeContext, makeMatch, makeWrestler, noVariance } from './fixtures';

const roster = [
  makeWrestler('a', { name: 'Ace' }),
  makeWrestler('b', { name: 'Blade' }),
  makeWrestler('c', { name: 'Cole' }),
  makeWrestler('d', { name: 'Drake' }),
];

function feud(id: string, ids: [string, string], heat: number, extra: Partial<Feud> = {}): Feud {
  return { id, promotionId: 'p', wrestlerIds: ids, heat, startedWeek: 1, ...extra };
}

function rated(segment: Segment, rating: number): Segment {
  return { ...segment, rating, notes: [] };
}

function showOf(segments: Segment[]): Show {
  return { id: 's', name: 'Show', week: 3, promotionId: 'p', segments, overallRating: 60 };
}

describe('feudForSegment', () => {
  const feuds = [feud('f1', ['a', 'b'], 40), feud('f2', ['c', 'd'], 40, { endedWeek: 2 })];

  it('needs both rivals in the segment, in any order', () => {
    expect(feudForSegment(makeMatch(['b', 'a'], 10), feuds)?.id).toBe('f1');
    expect(feudForSegment(makeMatch(['a', 'c', 'b'], 10), feuds)?.id).toBe('f1');
    expect(feudForSegment(makeMatch(['a', 'c'], 10), feuds)).toBeUndefined();
  });

  it('ignores ended feuds', () => {
    expect(feudForSegment(makeMatch(['c', 'd'], 10), feuds)).toBeUndefined();
  });
});

describe('simulateSegment with a feud', () => {
  const feuds = [feud('f1', ['a', 'b'], 60)];

  it('adds heat / 10 to matches and angles between rivals', () => {
    const base = makeContext(roster);
    const ctx = { ...base, feuds };
    for (const seg of [makeMatch(['a', 'b'], 10), makeAngle(['a', 'b'])]) {
      const plain = simulateSegment(seg, base, noVariance).rating;
      const result = simulateSegment(seg, ctx, noVariance);
      expect(result.rating).toBe(plain + 6);
      expect(result.notes).toContain('The crowd was invested in the feud (+6).');
    }
  });

  it('does nothing for wrestlers who are not rivals', () => {
    const base = makeContext(roster);
    const seg = makeMatch(['a', 'c'], 10);
    expect(simulateSegment(seg, { ...base, feuds }, noVariance)).toEqual(simulateSegment(seg, base, noVariance));
  });

  it('feudModifier tops out at +10', () => {
    expect(feudModifier(feud('f', ['a', 'b'], 100))).toBe(10);
    expect(feudModifier(feud('f', ['a', 'b'], 0))).toBe(0);
  });
});

describe('segmentHeatChange', () => {
  it('angles always build heat, more when they are good', () => {
    expect(segmentHeatChange(rated(makeAngle(['a', 'b']), 50))).toBe(10);
    expect(segmentHeatChange(rated(makeAngle(['a', 'b']), 70))).toBe(15);
  });

  it('good matches build heat, bad ones kill it', () => {
    expect(segmentHeatChange(rated(makeMatch(['a', 'b'], 10), 60))).toBe(5);
    expect(segmentHeatChange(rated(makeMatch(['a', 'b'], 10), 50))).toBe(0);
    expect(segmentHeatChange(rated(makeMatch(['a', 'b'], 10), 39))).toBe(-5);
  });
});

describe('applyShowHeat', () => {
  it('updates heat for each rival segment and adds a note', () => {
    const feuds = [feud('f1', ['a', 'b'], 30), feud('f2', ['c', 'd'], 30)];
    const show = showOf([rated(makeAngle(['a', 'b']), 75), rated(makeMatch(['a', 'b'], 10), 65), rated(makeMatch(['c', 'd'], 10), 20)]);
    const out = applyShowHeat(show, feuds, roster);
    expect(out.feuds.map((f) => f.heat)).toEqual([50, 25]);
    expect(out.show.segments[0]?.notes).toContain('The feud between Ace and Blade heated up (+15 heat).');
    expect(out.show.segments[2]?.notes).toContain('The feud between Cole and Drake cooled off (-5 heat).');
  });

  it('clamps heat to 0-100 and does not mutate inputs', () => {
    const feuds = [feud('f1', ['a', 'b'], 95)];
    const show = showOf([rated(makeAngle(['a', 'b']), 90)]);
    const before = structuredClone({ feuds, show });
    expect(applyShowHeat(show, feuds, roster).feuds[0]?.heat).toBe(100);
    expect({ feuds, show }).toEqual(before);
  });
});

describe('weeklyFeudDecay per promotion', () => {
  it('only touches the feuds of the given promotion', () => {
    const ours = feud('f1', ['a', 'b'], 30);
    const theirs = feud('f2', ['c', 'd'], 30, { promotionId: 'other' });
    const out = weeklyFeudDecay([ours, theirs], undefined, 3, 'p');
    expect(out.map((f) => f.heat)).toEqual([30 - FEUDS.weeklyDecay, 30]);
  });
});

describe('weeklyFeudDecay', () => {
  it('feuds missing from the show lose heat; featured ones do not', () => {
    const feuds = [feud('f1', ['a', 'b'], 30), feud('f2', ['c', 'd'], 30)];
    const out = weeklyFeudDecay(feuds, showOf([rated(makeMatch(['a', 'b'], 10), 60)]), 3);
    expect(out.map((f) => f.heat)).toEqual([30, 25]);
  });

  it('a skipped week cools every active feud', () => {
    const out = weeklyFeudDecay([feud('f1', ['a', 'b'], 30)], undefined, 3);
    expect(out[0]?.heat).toBe(30 - FEUDS.weeklyDecay);
  });

  it('a feud that reaches 0 heat ends that week', () => {
    const out = weeklyFeudDecay([feud('f1', ['a', 'b'], 4)], undefined, 7);
    expect(out[0]).toMatchObject({ heat: 0, endedWeek: 7 });
  });

  it('leaves ended feuds alone', () => {
    const ended = feud('f1', ['a', 'b'], 10, { endedWeek: 2 });
    expect(weeklyFeudDecay([ended], undefined, 7)).toEqual([ended]);
  });
});

describe('starting and ending feuds', () => {
  const feuds = [feud('f1', ['a', 'b'], 30)];

  it('a wrestler can only be in one active feud', () => {
    expect(validateNewFeud(['a', 'c'], feuds, roster)).toEqual(['Ace is already in a feud.']);
    expect(validateNewFeud(['c', 'd'], feuds, roster)).toEqual([]);
    expect(validateNewFeud(['c', 'c'], feuds, roster)).toEqual(['Pick two different wrestlers.']);
    expect(validateNewFeud(['c'], feuds, roster)).toEqual(['Pick two wrestlers.']);
  });

  it('createFeud starts at the base heat; endFeud frees the wrestlers', () => {
    expect(createFeud('n', 'p', ['c', 'd'], 4)).toEqual({
      id: 'n',
      promotionId: 'p',
      wrestlerIds: ['c', 'd'],
      heat: FEUDS.startHeat,
      startedWeek: 4,
    });
    const ended = feuds.map((f) => endFeud(f, 5));
    expect(ended[0]?.endedWeek).toBe(5);
    expect(activeFeudOf('a', ended)).toBeUndefined();
    expect(validateNewFeud(['a', 'c'], ended, roster)).toEqual([]);
  });
});

describe('parseFeud', () => {
  it('round-trips and rejects a feud with the same wrestler twice', () => {
    const f = feud('f1', ['a', 'b'], 30, { endedWeek: 4 });
    expect(parseFeud(structuredClone(f))).toEqual(f);
    expect(() => parseFeud({ ...f, wrestlerIds: ['a', 'a'] })).toThrow(/two different/);
  });
});
