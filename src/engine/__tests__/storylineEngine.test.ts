import { describe, expect, it } from 'vitest';
import type { Contract, Feud, Show, Stable, TagTeam } from '@/types/game';
import { activeFeudOf, endFeudsOf, feudForSegment, validateAlly } from '../feudEngine';
import {
  applyGimmickProgress,
  blowOffModifier,
  endBlownOffFeuds,
  evolveChemistry,
  feudStage,
  gainTeamExperience,
  gimmickModifier,
  pruneStables,
  stableModifier,
  teamExperienceModifier,
  validateNewStable,
} from '../storylineEngine';
import { makeAngle, makeMatch, makeWrestler } from './fixtures';

const feud = (over: Partial<Feud> = {}): Feud => ({
  id: 'f1', promotionId: 'p', wrestlerIds: ['a', 'b'], heat: 20, startedWeek: 1, ...over,
});
const show = (segments: Show['segments'], week = 10): Show => ({ id: 's', name: 'S', week, promotionId: 'p', segments });

describe('storylines', () => {
  it('stage follows heat', () => {
    expect(feudStage(feud({ heat: 39 }))).toBe('Build');
    expect(feudStage(feud({ heat: 40 }))).toBe('Rising');
    expect(feudStage(feud({ heat: 70 }))).toBe('Climax');
  });

  it('allies count toward the segment and the active feud', () => {
    const f = feud({ allies: [['c'], ['d']] });
    expect(feudForSegment(makeMatch(['c', 'd'], 10), [f])?.id).toBe('f1');
    expect(feudForSegment(makeMatch(['c', 'e'], 10), [f])).toBeUndefined();
    expect(activeFeudOf('d', [f])?.id).toBe('f1');
  });

  it('a departing ally leaves, a departing rival ends the feud', () => {
    const f = feud({ allies: [['c'], []] });
    expect(endFeudsOf([f], new Set(['c']), 5)[0]).toMatchObject({ allies: [[], []] });
    expect(endFeudsOf([f], new Set(['a']), 5)[0]?.endedWeek).toBe(5);
  });

  it('validates allies', () => {
    const f = feud({ allies: [['c', 'd'], []] });
    expect(validateAlly(f, 0, 'e', [f])).toHaveLength(1);
    expect(validateAlly(f, 1, 'c', [f])).toHaveLength(1);
    expect(validateAlly(f, 1, 'e', [f])).toEqual([]);
  });

  it('blow-off: +3 at Climax, -3 earlier, and ends the feud', () => {
    const m = { ...makeMatch(['a', 'b'], 10), blowOff: true };
    expect(blowOffModifier(m, [feud({ heat: 80 })]).modifier).toBe(3);
    expect(blowOffModifier(m, [feud({ heat: 30 })]).modifier).toBe(-3);
    expect(blowOffModifier(makeMatch(['a', 'b'], 10), [feud({ heat: 80 })]).modifier).toBe(0);
    const ended = endBlownOffFeuds(show([{ ...m, rating: 70 }], 12), [feud()]);
    expect(ended[0]?.endedWeek).toBe(12);
  });
});

describe('gimmicks', () => {
  it('modifier averages (rating - 50) / 10, clamped', () => {
    const g = (rating: number) => ({ name: 'G', rating, sinceWeek: 0 });
    expect(gimmickModifier([makeWrestler('a', { gimmick: g(70) }), makeWrestler('b', { gimmick: g(50) })])).toBe(1);
    expect(gimmickModifier([makeWrestler('a', { gimmick: g(0) })])).toBe(-3);
  });

  it('moves toward segment ratings and goes stale after a year', () => {
    const fresh = makeWrestler('a', { gimmick: { name: 'G', rating: 50, sinceWeek: 20 } });
    const old = makeWrestler('b', { gimmick: { name: 'G', rating: 50, sinceWeek: 0 } });
    const idle = makeWrestler('c');
    const s = show([{ ...makeMatch(['a', 'b'], 10), rating: 80 }], 60);
    const [a, b, c] = applyGimmickProgress(s, [fresh, old, idle]);
    expect(a?.gimmick.rating).toBe(53);
    expect(b?.gimmick.rating).toBe(52);
    expect(c).toBe(idle);
  });
});

describe('stables', () => {
  const st: Stable = { id: 's', name: 'Pack', promotionId: 'p', memberIds: ['a', 'b', 'c'] };

  it('bonus for members together, capped at +2', () => {
    const tag = { ...makeMatch(['a', 'b', 'x', 'y'], 10), sides: [['a', 'b'], ['x', 'y']] };
    expect(stableModifier(tag, [st]).bonus).toBe(1);
    expect(stableModifier(makeMatch(['a', 'b'], 10), [st]).bonus).toBe(0); // opponents
    expect(stableModifier(makeAngle(['a', 'b', 'c']), [st])).toEqual({ bonus: 2, names: ['Pack'] });
  });

  it('validates and prunes', () => {
    expect(validateNewStable('X', ['a', 'z'], [st])).toContain('A wrestler can be in only one stable.');
    expect(validateNewStable('', ['z'], [])).toHaveLength(2);
    const contracts = ['a', 'b'].map((id) => ({ wrestlerId: id, promotionId: 'p' }) as Contract);
    expect(pruneStables([st], contracts)[0]?.memberIds).toEqual(['a', 'b']);
    expect(pruneStables([st], contracts.slice(0, 1))).toEqual([]);
  });
});

describe('teamwork', () => {
  const team: TagTeam = { id: 't', name: 'Duo', promotionId: 'p', wrestlerIds: ['a', 'b'], experience: 50 };
  const tag = { ...makeMatch(['a', 'b', 'x', 'y'], 10), sides: [['a', 'b'], ['x', 'y']] };

  it('experience bonus and gain', () => {
    expect(teamExperienceModifier(tag, [team]).bonus).toBe(2);
    const s = show([{ ...tag, rating: 60 }]);
    expect(gainTeamExperience(s, [team])[0]?.experience).toBe(55);
    expect(gainTeamExperience(s, [{ ...team, experience: 98 }])[0]?.experience).toBe(100);
  });

  it('chemistry evolves with good and bad matches', () => {
    const good = evolveChemistry(show([{ ...tag, rating: 75 }]), [
      { wrestlerAId: 'b', wrestlerBId: 'a', type: 'TagTeam', modifier: 10 },
    ]);
    expect(good.find((c) => c.type === 'TagTeam' && c.wrestlerAId === 'b')?.modifier).toBe(10);
    expect(good.filter((c) => c.type === 'Opponent')).toHaveLength(4);
    const bad = evolveChemistry(show([{ ...makeMatch(['a', 'x'], 10), rating: 30 }]), []);
    expect(bad).toEqual([{ wrestlerAId: 'a', wrestlerBId: 'x', type: 'Opponent', modifier: -1 }]);
    expect(evolveChemistry(show([{ ...makeMatch(['a', 'x'], 10), rating: 55 }]), [])).toEqual([]);
  });
});
