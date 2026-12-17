import { describe, expect, it } from 'vitest';
import type { Contract, Promotion, StaffMember } from '@/types/game';
import { estimate, estimateText, knowledgeOf, scoutGain, weeklyScouting } from '../scoutingEngine';
import { makeWrestler } from './fixtures';

const scout = (extra: Partial<StaffMember> = {}): StaffMember =>
  ({ id: 'sc', name: 'Scout', age: 40, role: 'Scout', skill: 64, respect: 50, promotionId: 'me', ...extra }) as StaffMember;
const promotions = [{ id: 'me', region: 'NorthAmerica' } as Promotion, { id: 'eu', region: 'Europe' } as Promotion];

describe('scouting', () => {
  it('own wrestlers are known; others as famous as they are', () => {
    const w = makeWrestler('a', { popularity: 50 });
    expect(knowledgeOf(w, undefined, true)).toBe(100);
    expect(knowledgeOf(w, undefined, false)).toBe(40);
    expect(knowledgeOf(w, { a: 70 }, false)).toBe(70);
  });

  it('estimates always contain the truth and narrow with knowledge', () => {
    const w = makeWrestler('a', { inRing: { ...makeWrestler('x').inRing, technical: 72 } });
    expect(estimate(w, 'technical', 95)).toEqual({ kind: 'exact', value: 72 });
    expect(estimate(w, 'technical', 10).kind).toBe('unknown');
    expect(estimate(w, 'potential', 50).kind).toBe('unknown');
    for (const k of [20, 40, 60, 80]) {
      const e = estimate(w, 'technical', k);
      if (e.kind !== 'range') throw new Error('range expected');
      expect(e.low).toBeLessThanOrEqual(72);
      expect(e.high).toBeGreaterThanOrEqual(72);
      expect(e.high - e.low).toBe(Math.round((100 - k) * 0.4));
    }
    expect(estimateText({ kind: 'unknown' })).toBe('?');
    // Abilitățile din Career se ascund la fel.
    const basics = makeWrestler('b', { skills: { basics: 64 } });
    expect(estimate(basics, 'basics', 95)).toEqual({ kind: 'exact', value: 64 });
    expect(estimate(basics, 'basics', 10).kind).toBe('unknown');
  });

  it('scouts learn faster at home, follow targets and find hidden gems', () => {
    expect(scoutGain(scout(), 'NorthAmerica', 'NorthAmerica')).toBe(21);
    expect(scoutGain(scout(), 'NorthAmerica', 'Europe')).toBe(14);
    const gem = makeWrestler('gem', { age: 20, popularity: 10, potential: 85 });
    const vet = makeWrestler('vet', { age: 35, popularity: 10 });
    const contracts = [{ wrestlerId: 'gem', promotionId: 'eu' } as Contract, { wrestlerId: 'vet', promotionId: 'eu' } as Contract];
    const base = { wrestlers: [gem, vet], contracts, promotions, playerPromotionId: 'me', ownIds: new Set<string>(), week: 5 };
    // Fără scouti, nimic nu se schimbă.
    expect(weeklyScouting({ ...base, staff: [], scouting: undefined, targets: ['gem'] }).scouting).toEqual({});
    const week = weeklyScouting({ ...base, staff: [scout()], scouting: { gem: 50 }, targets: ['gem'] }, () => 0.99);
    expect(week.scouting.gem).toBe(64);
    expect(week.events).toEqual([{ week: 5, promotionId: 'me', wrestlerId: 'gem', kind: 'scouted' }]);
    // Ținte cel mult 3 pe scout; cei din roster ies din listă.
    const capped = weeklyScouting({ ...base, ownIds: new Set(['vet']), staff: [scout()], scouting: {}, targets: ['vet', 'gem', 'x', 'y', 'z'] });
    expect(capped.targets).toEqual(['gem']);
  });
});
