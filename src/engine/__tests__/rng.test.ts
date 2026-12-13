import { describe, expect, it } from 'vitest';
import { isRngState, randomSeed, seededRng } from '../rng';

describe('seededRng', () => {
  it('gives the same sequence for the same state', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    const seqA = Array.from({ length: 5 }, a.next);
    expect(Array.from({ length: 5 }, b.next)).toEqual(seqA);
    expect(seededRng(43).next()).not.toBe(seqA[0]);
  });

  it('stays in [0, 1)', () => {
    const r = seededRng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('continues from a saved state exactly where it left off', () => {
    const r = seededRng(123);
    r.next();
    r.next();
    const resumed = seededRng(r.state());
    expect(resumed.next()).toBe(r.next());
  });

  it('randomSeed and isRngState agree on valid states', () => {
    expect(isRngState(randomSeed())).toBe(true);
    expect(isRngState(0)).toBe(true);
    expect(isRngState(0xffffffff)).toBe(true);
    expect(isRngState(-1)).toBe(false);
    expect(isRngState(1.5)).toBe(false);
    expect(isRngState('1')).toBe(false);
  });
});
