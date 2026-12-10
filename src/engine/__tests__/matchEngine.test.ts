import { describe, expect, it } from 'vitest';
import type { Chemistry } from '@/types/game';
import { calculateInRingPerformance, chemistryModifier, simulateMatch } from '../matchEngine';
import {
  makeContext,
  makeMatch,
  makeWrestler,
  maxVariance,
  minVariance,
  noVariance,
} from './fixtures';

const a = makeWrestler('a');
const b = makeWrestler('b');

describe('calculateInRingPerformance', () => {
  it('applies the 0.45 / 0.35 / 0.20 formula with the best of brawling/technical/aerial', () => {
    const w = makeWrestler('w', {
      inRing: { brawling: 80, technical: 60, aerial: 40, psychology: 70, selling: 50 },
    });
    // 80*0.45 + 70*0.35 + 50*0.20 = 36 + 24.5 + 10 = 70.5
    expect(calculateInRingPerformance(w, 10).value).toBeCloseTo(70.5);
  });

  it('penalises fatigue above 60 by (fatigue - 60) * 0.3 and adds a note', () => {
    const tired = makeWrestler('t', { name: 'Tired Guy', fatigue: 80 });
    const perf = calculateInRingPerformance(tired, 10);
    expect(perf.value).toBeCloseTo(50 - 6);
    expect(perf.notes).toEqual(['Tired Guy looked tired.']);
  });

  it('does not penalise fatigue of exactly 60', () => {
    const perf = calculateInRingPerformance(makeWrestler('t', { fatigue: 60 }), 10);
    expect(perf.value).toBeCloseTo(50);
    expect(perf.notes).toEqual([]);
  });

  it('long match with low stamina: penalty of (duration - stamina/4) * 1.5', () => {
    const w = makeWrestler('w', { name: 'Gasser', inRing: { stamina: 40 } }); // confort = 10 min
    const perf = calculateInRingPerformance(w, 20);
    expect(perf.value).toBeCloseTo(50 - 15);
    expect(perf.notes).toEqual(['Gasser was exhausted by the end of the match.']);
  });

  it('no stamina penalty exactly at the comfort limit', () => {
    const w = makeWrestler('w', { inRing: { stamina: 40 } });
    expect(calculateInRingPerformance(w, 10).notes).toEqual([]);
  });

  it('stacks fatigue and stamina penalties', () => {
    const w = makeWrestler('w', { fatigue: 70, inRing: { stamina: 40 } });
    const perf = calculateInRingPerformance(w, 12);
    // 50 - (10 * 0.3) - (2 * 1.5) = 44
    expect(perf.value).toBeCloseTo(44);
    expect(perf.notes).toHaveLength(2);
  });
});

describe('simulateMatch — base rating', () => {
  it('baseline: two average wrestlers, no modifiers → 50', () => {
    const result = simulateMatch(makeMatch(['a', 'b'], 10), makeContext([a, b]), noVariance);
    expect(result).toEqual({ rating: 50, notes: [] });
  });

  it('weights in-ring and popularity by the promotion product', () => {
    const star = makeWrestler('s', { popularity: 90 });
    const rookie = makeWrestler('r', { popularity: 10 });
    const match = makeMatch(['s', 'r'], 10);
    // matchInRing 50, matchPop 50 → aceeași notă indiferent de ponderi
    expect(simulateMatch(match, makeContext([star, rookie], { inRingWeight: 0.3 }), noVariance).rating).toBe(50);

    const popular = makeWrestler('p', { popularity: 90 });
    const popular2 = makeWrestler('q', { popularity: 90 });
    const ctx = makeContext([popular, popular2], { inRingWeight: 0.3 });
    // 50 * 0.3 + 90 * 0.7 = 15 + 63 = 78
    expect(simulateMatch(makeMatch(['p', 'q'], 10), ctx, noVariance).rating).toBe(78);
  });

  it('long match with low stamina drags the rating down and explains why', () => {
    const w1 = makeWrestler('w1', { name: 'One', inRing: { stamina: 40, psychology: 64 } });
    const w2 = makeWrestler('w2', { name: 'Two', inRing: { stamina: 40, psychology: 64 } });
    const ctx = makeContext([w1, w2], { inRingWeight: 1 });
    // perf = 22.5 + 22.4 + 10 = 54.9; durată 20 vs confort 10 → -15 → 39.9 → 40 (psychology 64 = fără plafon)
    const result = simulateMatch(makeMatch(['w1', 'w2'], 20), ctx, noVariance);
    expect(result.rating).toBe(40);
    expect(result.notes).toEqual([
      'One was exhausted by the end of the match.',
      'Two was exhausted by the end of the match.',
    ]);
  });
});

describe('simulateMatch — psychology cap', () => {
  const ctx = makeContext([a, b], { inRingWeight: 1 });

  it('applies -8 when max psychology < 60 and duration > 15', () => {
    const result = simulateMatch(makeMatch(['a', 'b'], 16), ctx, noVariance);
    expect(result.rating).toBe(42);
    expect(result.notes).toContain('The match lacked direction and psychology.');
  });

  it('does not apply at exactly 15 minutes', () => {
    expect(simulateMatch(makeMatch(['a', 'b'], 15), ctx, noVariance).rating).toBe(50);
  });

  it('does not apply if at least one wrestler has psychology >= 60', () => {
    const general = makeWrestler('g', { inRing: { psychology: 60 } });
    const result = simulateMatch(makeMatch(['a', 'g'], 20), makeContext([a, general], { inRingWeight: 1 }), noVariance);
    expect(result.notes).not.toContain('The match lacked direction and psychology.');
  });
});

describe('simulateMatch — chemistry', () => {
  const chem = (modifier: number, x = 'a', y = 'b'): Chemistry => ({
    wrestlerAId: x,
    wrestlerBId: y,
    type: 'Opponent',
    modifier,
  });

  it('positive chemistry adds the modifier and "Great chemistry!" at >= 5', () => {
    const result = simulateMatch(makeMatch(['a', 'b'], 10), makeContext([a, b], { chemistry: [chem(8)] }), noVariance);
    expect(result.rating).toBe(58);
    expect(result.notes).toContain('Great chemistry!');
  });

  it('negative chemistry subtracts and adds "Awkward chemistry." at <= -5', () => {
    const result = simulateMatch(makeMatch(['a', 'b'], 10), makeContext([a, b], { chemistry: [chem(-6)] }), noVariance);
    expect(result.rating).toBe(44);
    expect(result.notes).toContain('Awkward chemistry.');
  });

  it('small chemistry changes the rating without a note', () => {
    const result = simulateMatch(makeMatch(['a', 'b'], 10), makeContext([a, b], { chemistry: [chem(4)] }), noVariance);
    expect(result.rating).toBe(54);
    expect(result.notes).toEqual([]);
  });

  it('finds the pair regardless of order', () => {
    expect(chemistryModifier(['b', 'a'], [chem(7, 'a', 'b')])).toBe(7);
  });

  it('ignores chemistry between wrestlers not in the match', () => {
    expect(chemistryModifier(['a', 'b'], [chem(9, 'a', 'z')])).toBe(0);
  });

  it('multi-person matches sum all pairs, clamped to [-10, 10]', () => {
    expect(chemistryModifier(['a', 'b', 'c'], [chem(8, 'a', 'b'), chem(7, 'c', 'b')])).toBe(10);
    expect(chemistryModifier(['a', 'b', 'c'], [chem(-8, 'a', 'b'), chem(-9, 'a', 'c')])).toBe(-10);
  });
});

describe('simulateMatch — Road Agent Notes', () => {
  const ctx = makeContext([a, b]);

  it('AllOut gives +5', () => {
    expect(simulateMatch(makeMatch(['a', 'b'], 10, ['AllOut']), ctx, noVariance).rating).toBe(55);
  });

  it('DirtyFinish gives -3', () => {
    expect(simulateMatch(makeMatch(['a', 'b'], 10, ['DirtyFinish']), ctx, noVariance).rating).toBe(47);
  });

  it('CleanFinish, CallInRing and Scripted do not change the rating', () => {
    const notes = ['CleanFinish', 'CallInRing', 'Scripted'] as const;
    expect(simulateMatch(makeMatch(['a', 'b'], 10, [...notes]), ctx, noVariance).rating).toBe(50);
  });

  describe('SlowBuild', () => {
    const p1 = makeWrestler('p1', { inRing: { psychology: 70 } });
    const p2 = makeWrestler('p2', { inRing: { psychology: 70 } });
    const weak = makeWrestler('w', { inRing: { psychology: 69 } });
    const psychCtx = makeContext([p1, p2, weak], { inRingWeight: 1 });
    // perf cu psychology 70 = 22.5 + 24.5 + 10 = 57

    it('+4 when duration > 15 and everyone has psychology >= 70', () => {
      expect(simulateMatch(makeMatch(['p1', 'p2'], 20), psychCtx, noVariance).rating).toBe(57);
      expect(simulateMatch(makeMatch(['p1', 'p2'], 20, ['SlowBuild']), psychCtx, noVariance).rating).toBe(61);
    });

    it('-4 when the match is too short', () => {
      expect(simulateMatch(makeMatch(['p1', 'p2'], 15, ['SlowBuild']), psychCtx, noVariance).rating).toBe(53);
    });

    it('-4 when one participant has psychology below 70', () => {
      // perf: (57 + 56.65) / 2 = 56.825 → -4 → 52.825 → 53
      expect(simulateMatch(makeMatch(['p1', 'w'], 20, ['SlowBuild']), psychCtx, noVariance).rating).toBe(53);
    });
  });

  it('modifiers stack: AllOut + DirtyFinish + chemistry', () => {
    const chemistry: Chemistry[] = [{ wrestlerAId: 'a', wrestlerBId: 'b', type: 'Opponent', modifier: 5 }];
    const result = simulateMatch(
      makeMatch(['a', 'b'], 10, ['AllOut', 'DirtyFinish']),
      makeContext([a, b], { chemistry }),
      noVariance,
    );
    expect(result.rating).toBe(50 + 5 + 5 - 3);
  });
});

describe('simulateMatch — variance & clamp', () => {
  const ctx = makeContext([a, b]);

  it('variance stays within [-3, +3]', () => {
    expect(simulateMatch(makeMatch(['a', 'b'], 10), ctx, minVariance).rating).toBe(47);
    expect(simulateMatch(makeMatch(['a', 'b'], 10), ctx, maxVariance).rating).toBe(53);
  });

  it('clamps at 100', () => {
    const god = (id: string) =>
      makeWrestler(id, {
        popularity: 100,
        inRing: { brawling: 100, technical: 100, aerial: 100, psychology: 100, selling: 100 },
      });
    const chemistry: Chemistry[] = [{ wrestlerAId: 'x', wrestlerBId: 'y', type: 'Opponent', modifier: 10 }];
    const result = simulateMatch(
      makeMatch(['x', 'y'], 10, ['AllOut']),
      makeContext([god('x'), god('y')], { chemistry }),
      maxVariance,
    );
    expect(result.rating).toBe(100);
  });

  it('clamps at 0', () => {
    const wreck = (id: string) =>
      makeWrestler(id, {
        popularity: 0,
        fatigue: 100,
        inRing: { brawling: 5, technical: 5, aerial: 5, psychology: 5, selling: 5, stamina: 4 },
      });
    const result = simulateMatch(makeMatch(['x', 'y'], 60, ['DirtyFinish']), makeContext([wreck('x'), wreck('y')]), minVariance);
    expect(result.rating).toBe(0);
  });
});

describe('simulateMatch — purity', () => {
  it('does not mutate its inputs', () => {
    const ctx = makeContext([makeWrestler('a', { fatigue: 90 }), makeWrestler('b')]);
    const segment = makeMatch(['a', 'b'], 30, ['AllOut']);
    const before = structuredClone({ ctx, segment });
    simulateMatch(segment, ctx, noVariance);
    expect({ ctx, segment }).toEqual(before);
  });

  it('is deterministic with an injected rng', () => {
    const ctx = makeContext([a, b]);
    const seg = makeMatch(['a', 'b'], 12);
    expect(simulateMatch(seg, ctx, () => 0.123)).toEqual(simulateMatch(seg, ctx, () => 0.123));
  });

  it('throws on an unknown wrestler id', () => {
    expect(() => simulateMatch(makeMatch(['a', 'ghost'], 10), makeContext([a]), noVariance)).toThrow(/ghost/);
  });
});
