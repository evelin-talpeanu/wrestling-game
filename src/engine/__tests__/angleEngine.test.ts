import { describe, expect, it } from 'vitest';
import { promoScore, simulateAngle } from '../angleEngine';
import { makeAngle, makeContext, makeWrestler, maxVariance, minVariance, noVariance } from './fixtures';

// mic 80, charisma 70, starQuality 60, popularity 60 → 32 + 21 + 9 + 9 = 71
const talker = makeWrestler('t', {
  name: 'Talker',
  popularity: 60,
  entertainment: { mic: 80, charisma: 70, starQuality: 60 },
});
// toate 50 → 20 + 15 + 7.5 + 7.5 = 50
const average = makeWrestler('avg');

describe('promoScore', () => {
  it('applies 0.40 / 0.30 / 0.15 / 0.15', () => {
    expect(promoScore(talker)).toBeCloseTo(71);
    expect(promoScore(average)).toBeCloseTo(50);
  });
});

describe('simulateAngle', () => {
  it('solo promo uses the speaker score', () => {
    expect(simulateAngle(makeAngle(['t']), makeContext([talker]), noVariance)).toEqual({ rating: 71, notes: [] });
  });

  it('multi-person: best speaker 70%, others 30%, regardless of order', () => {
    // 71 * 0.7 + 50 * 0.3 = 49.7 + 15 = 64.7 → 65
    const result = simulateAngle(makeAngle(['avg', 't']), makeContext([talker, average]), noVariance);
    expect(result.rating).toBe(65);
    expect(result.notes).toEqual(['Talker led the segment.']);
  });

  it('averages the non-leading speakers', () => {
    const weak = makeWrestler('w', { popularity: 10, entertainment: { mic: 10, charisma: 10, starQuality: 10 } }); // 10
    // 71 * 0.7 + avg(50, 10) * 0.3 = 49.7 + 9 = 58.7 → 59
    const result = simulateAngle(makeAngle(['w', 't', 'avg']), makeContext([talker, average, weak]), noVariance);
    expect(result.rating).toBe(59);
  });

  it('variance stays within [-3, +3]', () => {
    const ctx = makeContext([average]);
    expect(simulateAngle(makeAngle(['avg']), ctx, minVariance).rating).toBe(47);
    expect(simulateAngle(makeAngle(['avg']), ctx, maxVariance).rating).toBe(53);
  });

  it('clamps to 0 - 100', () => {
    const legend = makeWrestler('l', { popularity: 100, entertainment: { mic: 100, charisma: 100, starQuality: 100 } });
    const mute = makeWrestler('m', { popularity: 0, entertainment: { mic: 0, charisma: 0, starQuality: 0 } });
    expect(simulateAngle(makeAngle(['l']), makeContext([legend]), maxVariance).rating).toBe(100);
    expect(simulateAngle(makeAngle(['m']), makeContext([mute]), minVariance).rating).toBe(0);
  });

  it('ignores fatigue and Road Agent Notes (not part of the promo formula)', () => {
    const tired = makeWrestler('x', { fatigue: 100 });
    const seg = { ...makeAngle(['x']), roadAgentNotes: ['AllOut' as const] };
    expect(simulateAngle(seg, makeContext([tired]), noVariance).rating).toBe(50);
  });

  it('does not mutate its inputs', () => {
    const ctx = makeContext([talker, average]);
    const seg = makeAngle(['avg', 't']);
    const before = structuredClone({ ctx, seg });
    simulateAngle(seg, ctx, noVariance);
    expect({ ctx, seg }).toEqual(before);
  });
});
