import { describe, expect, it } from 'vitest';
import type { Chemistry, Wrestler } from '@/types/game';
import { chemistryFor, DEFAULT_FILTER, filterAndSortRoster, primaryStyle } from '../roster';

function makeWrestler(over: Partial<Wrestler> & Pick<Wrestler, 'id' | 'name'>): Wrestler {
  return {
    age: 30,
    alignment: 'Face',
    push: 'Midcard',
    inRing: { brawling: 50, technical: 50, aerial: 50, psychology: 50, selling: 50, stamina: 50 },
    entertainment: { mic: 50, charisma: 50, starQuality: 50 },
    popularity: 50,
    momentum: 50,
    fatigue: 0,
    morale: 50,
    ...over,
    wear: over.wear ?? 0,
    gimmick: over.gimmick ?? { name: 'Original', rating: 50, sinceWeek: 0 },
    personality: over.personality ?? 'Professional',
  };
}

const roster: Wrestler[] = [
  makeWrestler({ id: 'a', name: 'Alpha', alignment: 'Heel', push: 'Jobber', popularity: 20 }),
  makeWrestler({ id: 'b', name: 'Bravo', alignment: 'Face', push: 'Main Event', popularity: 90 }),
  makeWrestler({ id: 'c', name: 'Charlie', alignment: 'Face', push: 'Midcard', popularity: 55 }),
];

describe('primaryStyle', () => {
  it('picks the highest of brawling/technical/aerial', () => {
    const w = makeWrestler({ id: 'x', name: 'X', inRing: { brawling: 40, technical: 60, aerial: 80, psychology: 0, selling: 0, stamina: 0 } });
    expect(primaryStyle(w)).toEqual({ style: 'High-Flyer', value: 80 });
  });
});

describe('filterAndSortRoster', () => {
  it('sorts by popularity descending', () => {
    const result = filterAndSortRoster(roster, DEFAULT_FILTER, 'popularity', 'desc');
    expect(result.map((w) => w.id)).toEqual(['b', 'c', 'a']);
  });

  it('sorts push by card position (Main Event first ascending)', () => {
    const result = filterAndSortRoster(roster, DEFAULT_FILTER, 'push', 'asc');
    expect(result.map((w) => w.push)).toEqual(['Main Event', 'Midcard', 'Jobber']);
  });

  it('filters by alignment and search text', () => {
    const result = filterAndSortRoster(roster, { search: 'char', alignment: 'Face', push: 'All' }, 'name', 'asc');
    expect(result.map((w) => w.id)).toEqual(['c']);
  });

  it('does not mutate the input array', () => {
    const copy = [...roster];
    filterAndSortRoster(roster, DEFAULT_FILTER, 'popularity', 'asc');
    expect(roster).toEqual(copy);
  });
});

describe('chemistryFor', () => {
  it('finds pairs regardless of order', () => {
    const chem: Chemistry[] = [
      { wrestlerAId: 'a', wrestlerBId: 'b', type: 'Opponent', modifier: 5 },
      { wrestlerAId: 'c', wrestlerBId: 'a', type: 'TagTeam', modifier: -4 },
      { wrestlerAId: 'b', wrestlerBId: 'c', type: 'Opponent', modifier: 9 },
    ];
    expect(chemistryFor('a', chem)).toEqual([
      { partnerId: 'b', type: 'Opponent', modifier: 5 },
      { partnerId: 'c', type: 'TagTeam', modifier: -4 },
    ]);
  });
});
