import { describe, expect, it } from 'vitest';
import type { Chemistry, Contract, Segment, TagTeam } from '@/types/game';
import { simulateMatch } from '../matchEngine';
import { calculateSegmentChanges } from '../progressionEngine';
import {
  activeTagTeams,
  tagChemistryModifier,
  tagTeamOf,
  teamLabel,
} from '../tagTeamEngine';
import { makeContext, makeWrestler, noVariance } from './fixtures';

function tag(teams: [string[], string[]], winnerId?: string, extra: Partial<Segment> = {}): Segment {
  const segment: Segment = {
    id: 'tag',
    type: 'Match',
    participantIds: teams.flat(),
    sides: teams,
    durationMinutes: 10,
    roadAgentNotes: [],
    ...extra,
  };
  if (winnerId !== undefined) segment.winnerId = winnerId;
  return segment;
}

const chem = (a: string, b: string, type: Chemistry['type'], modifier: number): Chemistry => ({
  wrestlerAId: a,
  wrestlerBId: b,
  type,
  modifier,
});

const team = (id: string, promotionId: string, a: string, b: string): TagTeam => ({
  id,
  name: id.toUpperCase(),
  promotionId,
  wrestlerIds: [a, b],
});

describe('tagChemistryModifier', () => {
  const chemistry = [
    chem('a', 'b', 'TagTeam', 6), // parteneri → contează
    chem('c', 'd', 'Opponent', 9), // parteneri, dar chimie de adversari → nu contează
    chem('a', 'c', 'Opponent', 3), // adversari → contează
    chem('b', 'd', 'TagTeam', 8), // adversari, dar chimie de echipă → nu contează
  ];

  it('counts tag team chemistry between partners and opponent chemistry across teams', () => {
    expect(tagChemistryModifier([['a', 'b'], ['c', 'd']], chemistry)).toBe(9);
  });

  it('is clamped to [-10, +10]', () => {
    expect(tagChemistryModifier([['a', 'b'], ['c', 'd']], [chem('a', 'b', 'TagTeam', 8), chem('d', 'c', 'TagTeam', 7)])).toBe(10);
    expect(tagChemistryModifier([['a', 'b'], ['c', 'd']], [chem('a', 'b', 'TagTeam', -8), chem('b', 'c', 'Opponent', -7)])).toBe(-10);
  });

  it('is used by simulateMatch for tag matches', () => {
    const wrestlers = ['a', 'b', 'c', 'd'].map((id) => makeWrestler(id));
    const plain = simulateMatch(tag([['a', 'b'], ['c', 'd']], 'a'), makeContext(wrestlers), noVariance);
    const withChem = simulateMatch(tag([['a', 'b'], ['c', 'd']], 'a'), makeContext(wrestlers, { chemistry }), noVariance);
    expect(withChem.rating - plain.rating).toBe(9);
    expect(withChem.notes).toContain('Great chemistry!');
  });
});

describe('tag match progression', () => {
  it('the whole winning team wins; upsets compare to the winning team average', () => {
    const segment = { ...tag([['a', 'b'], ['c', 'd']], 'a'), rating: 80 };
    const pops = new Map([
      ['a', 50],
      ['b', 40],
      ['c', 70],
      ['d', 55],
    ]);
    const changes = calculateSegmentChanges(segment, pops);
    // Media câștigătorilor = 45. c (70) pierde la 25 de puncte → -2; d (55) la 10 → nu.
    expect(changes.a).toEqual({ popularity: 2, momentum: 5, fatigue: 8 });
    expect(changes.b).toEqual({ popularity: 2, momentum: 5, fatigue: 8 });
    expect(changes.c).toEqual({ popularity: -1, momentum: -5, fatigue: 8 });
    expect(changes.d).toEqual({ popularity: 1, momentum: -5, fatigue: 8 });
  });
});

describe('tag teams', () => {
  const teams = [team('tt1', 'p', 'a', 'b'), team('tt2', 'p', 'c', 'd'), team('tt3', 'q', 'e', 'f')];
  const contracts: Contract[] = ['a', 'b', 'c'].map((id) => ({
    id: `c-${id}`,
    wrestlerId: id,
    promotionId: 'p',
    type: 'Exclusive',
    wagePerMonth: 1000,
    expiresWeek: 100,
  }));

  it('a team is active only while both members are signed with its promotion', () => {
    expect(activeTagTeams(teams, contracts, 'p').map((t) => t.id)).toEqual(['tt1']);
    expect(activeTagTeams(teams, contracts, 'q')).toEqual([]);
  });

  it('finds a team by its members in any order and labels it', () => {
    expect(tagTeamOf(['b', 'a'], teams)?.id).toBe('tt1');
    expect(tagTeamOf(['a', 'c'], teams)).toBeUndefined();
    const nameOf = (id: string) => id.toUpperCase();
    expect(teamLabel(['b', 'a'], teams, nameOf)).toBe('TT1');
    expect(teamLabel(['a', 'c'], teams, nameOf)).toBe('A & C');
  });
});
