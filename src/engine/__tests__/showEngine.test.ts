import { describe, expect, it } from 'vitest';
import type { Show } from '@/types/game';
import { calculateShowRating, runShow, SHOW, softCap } from '../showEngine';
import { makeAngle, makeContext, makeMatch, makeWrestler, noVariance } from './fixtures';

describe('calculateShowRating', () => {
  it('empty show → 0', () => {
    expect(calculateShowRating([])).toBe(0);
  });

  it('1 segment → the main event rating', () => {
    expect(calculateShowRating([80])).toBe(80);
  });

  it('2 segments → main 70% + co-main 30%', () => {
    // 80 * 0.7 + 60 * 0.3 = 56 + 18 = 74
    expect(calculateShowRating([60, 80])).toBe(74);
  });

  it('3 segments → main 55% + co-main 20% + undercard 25%', () => {
    // 90 * 0.55 + 70 * 0.2 + 50 * 0.25 = 49.5 + 14 + 12.5 = 76
    expect(calculateShowRating([50, 70, 90])).toBe(76);
  });

  it('undercard is the average of everything before the co-main', () => {
    // undercard avg(20, 40, 60) = 40 → 100 * 0.55 + 80 * 0.2 + 40 * 0.25 = 55 + 16 + 10 = 81
    expect(calculateShowRating([20, 40, 60, 80, 100])).toBe(81);
  });

  it('order matters: the last segment is the main event', () => {
    expect(calculateShowRating([90, 50])).toBeLessThan(calculateShowRating([50, 90]));
  });
});

describe('runShow', () => {
  const a = makeWrestler('a');
  const b = makeWrestler('b', { alignment: 'Tweener' });
  const t = makeWrestler('t', { popularity: 60, entertainment: { mic: 80, charisma: 70, starQuality: 60 } });
  const ctx = makeContext([a, b, t]);

  const show: Show = {
    id: 's1',
    name: 'Test Show',
    week: 1,
    promotionId: 'p',
    segments: [makeAngle(['t']), makeMatch(['a', 'b'], 10, ['AllOut'])],
  };

  it('rates every segment and the show, using the right engine per type', () => {
    const result = runShow(show, ctx, noVariance);
    // Meciul: 55, plus crowd heat-ul lăsat de angle: 50 + (71 - 50) * 0.3 = 56.3 → +0.63 → 56.
    expect(result.segments.map((s) => s.rating)).toEqual([71, 56]);
    expect(result.segments.map((s) => s.crowdHeat)).toEqual([56, 56]);
    // 56 * 0.7 + 71 * 0.3 = 39.2 + 21.3 = 60.5 → 61
    expect(result.overallRating).toBe(61);
    expect(result.segments.every((s) => Array.isArray(s.notes))).toBe(true);
  });

  it('returns a new show and leaves the input untouched', () => {
    const before = structuredClone(show);
    const result = runShow(show, ctx, noVariance);
    expect(result).not.toBe(show);
    expect(show).toEqual(before);
    expect(show.segments[0]?.rating).toBeUndefined();
  });
});

describe('softCap', () => {
  it('leaves ratings up to 80 alone and halves every point above', () => {
    expect(softCap(70)).toBe(70);
    expect(softCap(SHOW.softCapFrom)).toBe(80);
    expect(softCap(90)).toBe(85);
    expect(softCap(100)).toBe(90);
  });
});
