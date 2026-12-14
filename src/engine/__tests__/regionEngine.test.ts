import { describe, expect, it } from 'vitest';
import type { Wrestler } from '@/types/game';
import { seedWrestlers } from '@/data';
import {
  globalize,
  homeRegion,
  localize,
  overallPopularity,
  popularityIn,
  seedRegionalPopularity,
  spreadPopularity,
} from '../regionEngine';

const base: Wrestler = { ...(seedWrestlers[0] as Wrestler), popularity: 50, regionalPopularity: undefined };

describe('regionEngine', () => {
  it('falls back to global popularity when a region has no value', () => {
    expect(popularityIn(base, 'Asia')).toBe(50);
    expect(overallPopularity(base)).toBe(50);
    expect(homeRegion({})).toBe('NorthAmerica');
  });

  it('seeds home higher, far regions lower', () => {
    const w = seedRegionalPopularity(base, 'Europe');
    expect(popularityIn(w, 'Europe')).toBe(58);
    expect(popularityIn(w, 'NorthAmerica')).toBe(50);
    expect(popularityIn(w, 'Oceania')).toBe(38);
    expect(w.popularity).toBe(overallPopularity(w));
  });

  it('localize uses the show region, globalize applies the change only there', () => {
    const w = seedRegionalPopularity(base, 'Europe');
    const local = localize([w], 'Asia');
    expect(local[0]?.popularity).toBe(50);
    const after = [{ ...(local[0] as Wrestler), popularity: 53, fatigue: 20 }];
    const [result] = globalize([w], after, 'Asia');
    expect(popularityIn(result as Wrestler, 'Asia')).toBe(53);
    expect(popularityIn(result as Wrestler, 'Europe')).toBe(58);
    expect(result?.fatigue).toBe(20);
    expect(result?.popularity).toBe(overallPopularity(result as Wrestler));
  });

  it('globalize keeps values untouched when nothing changed', () => {
    const [result] = globalize([base], localize([base], 'Asia'), 'Asia');
    expect(result?.regionalPopularity).toBeUndefined();
    expect(result?.popularity).toBe(50);
  });

  it('spreads slowly toward more popular neighbours', () => {
    const w: Wrestler = {
      ...base,
      regionalPopularity: { NorthAmerica: 80, LatinAmerica: 40, Europe: 40, Asia: 40, Oceania: 40 },
    };
    const [spread] = spreadPopularity([w]);
    expect(popularityIn(spread as Wrestler, 'LatinAmerica')).toBe(44);
    expect(popularityIn(spread as Wrestler, 'Asia')).toBe(40); // Asia nu e vecină cu America de Nord
    expect(popularityIn(spread as Wrestler, 'NorthAmerica')).toBe(80);
    expect(spreadPopularity([base])[0]).toBe(base);
  });
});
