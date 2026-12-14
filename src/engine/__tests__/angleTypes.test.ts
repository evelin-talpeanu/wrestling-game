import { describe, expect, it } from 'vitest';
import type { Feud, Segment, Show } from '@/types/game';
import { applyAngleOutcomes, promoScore, simulateAngle, turnedAlignment } from '../angleEngine';
import { validateSegment } from '../bookingValidation';
import { managersAtRingside, simulateMatch } from '../matchEngine';
import { appearedIds, calculateSegmentChanges } from '../progressionEngine';
import { validateSides } from '../sidesEngine';
import { makeAngle, makeContext, makeMatch, makeWrestler, noVariance } from './fixtures';

const talker = makeWrestler('t', { entertainment: { mic: 90, charisma: 40 }, inRing: { brawling: 30 } });
const fighter = makeWrestler('f', { entertainment: { mic: 30, charisma: 60 }, inRing: { brawling: 90 }, alignment: 'Heel' });

describe('angle types', () => {
  it('Promo keeps the §6.2 formula; each type weighs its own skills', () => {
    // mic 90, charisma 40, starQuality 50, popularity 50
    expect(promoScore(talker)).toBeCloseTo(90 * 0.4 + 40 * 0.3 + 50 * 0.15 + 50 * 0.15);
    // Interview: charisma 0.25 + acting 0.15 (acting 50 în fixture).
    expect(promoScore(talker, 'Interview')).toBeCloseTo(90 * 0.3 + 40 * 0.25 + 50 * 0.15 + 50 * 0.15 + 50 * 0.15);
    expect(promoScore({ ...talker, skills: { ...talker.skills, acting: 90 } }, 'Interview')).toBeGreaterThan(promoScore(talker, 'Interview'));
    expect(promoScore(fighter, 'Brawl')).toBeCloseTo(90 * 0.4 + 60 * 0.3 + 50 * 0.15 + 50 * 0.15);
    expect(promoScore(fighter, 'Brawl')).toBeGreaterThan(promoScore(fighter, 'Promo'));
    expect(promoScore(talker, 'Brawl')).toBeLessThan(promoScore(talker, 'Promo'));
  });

  it('notes who came out on top and who turned', () => {
    const ctx = makeContext([talker, fighter]);
    const brawl = simulateAngle({ ...makeAngle(['t', 'f']), angleType: 'Brawl', angleWinnerId: 'f' }, ctx, noVariance);
    expect(brawl.notes).toContain('F came out on top.');
    const turn = simulateAngle({ ...makeAngle(['f']), angleType: 'Turn', turnId: 'f' }, ctx, noVariance);
    expect(turn.notes).toContain('F turned face!');
  });

  it('turnedAlignment: Face ↔ Heel, Tweener → Heel', () => {
    expect(turnedAlignment('Face')).toBe('Heel');
    expect(turnedAlignment('Heel')).toBe('Face');
    expect(turnedAlignment('Tweener')).toBe('Heel');
  });
});

describe('angle progression', () => {
  const pops = new Map([['t', 50], ['f', 50]]);

  it('the winner of a brawl, attack or challenge gains 3 momentum, the others lose 2', () => {
    const seg: Segment = { ...makeAngle(['t', 'f']), angleType: 'Attack', angleWinnerId: 't', rating: 50 };
    const changes = calculateSegmentChanges(seg, pops);
    expect(changes.t?.momentum).toBe(3);
    expect(changes.f?.momentum).toBe(-2);
  });

  it('a promo changes nothing', () => {
    expect(calculateSegmentChanges({ ...makeAngle(['t']), rating: 80 }, pops)).toEqual({});
  });

  it('a turn: popularity from charisma ((charisma - 60) / 10, ±4), momentum ±5 by rating', () => {
    const turn = (charisma: number, rating: number) =>
      calculateSegmentChanges({ ...makeAngle(['t']), angleType: 'Turn', turnId: 't', rating }, pops, new Map([['t', charisma]])).t;
    expect(turn(90, 70)).toEqual({ popularity: 3, momentum: 5, fatigue: 0 });
    expect(turn(20, 40)).toEqual({ popularity: -4, momentum: -5, fatigue: 0 });
  });
});

describe('applyAngleOutcomes', () => {
  const show = (segments: Segment[]): Show => ({ id: 's', name: 'S', week: 4, promotionId: 'p', segments });

  it('flips the alignment of the wrestler who turned', () => {
    const out = applyAngleOutcomes(show([{ ...makeAngle(['f']), angleType: 'Turn', turnId: 'f', rating: 60 }]), [talker, fighter], []);
    expect(out.wrestlers.find((w) => w.id === 'f')?.alignment).toBe('Face');
    expect(fighter.alignment).toBe('Heel');
  });

  it('a challenge starts a feud with heat 30, unless one of them is already feuding', () => {
    const challenge: Segment = { ...makeAngle(['t', 'f']), angleType: 'Challenge', rating: 60 };
    const out = applyAngleOutcomes(show([challenge]), [talker, fighter], []);
    expect(out.started).toHaveLength(1);
    expect(out.feuds[0]).toMatchObject({ promotionId: 'p', wrestlerIds: ['t', 'f'], heat: 30, startedWeek: 4 });
    const busy: Feud = { id: 'x', promotionId: 'p', wrestlerIds: ['f', 'z'], heat: 40, startedWeek: 1 };
    expect(applyAngleOutcomes(show([challenge]), [talker, fighter], [busy]).started).toEqual([]);
  });
});

describe('managers', () => {
  const client = makeWrestler('c', { managerId: 'm' });
  const manager = makeWrestler('m', { entertainment: { mic: 80 } });

  it('a manager at ringside adds (mic - 50) / 10, at most +3', () => {
    expect(managersAtRingside([client], [client, manager])).toEqual({ bonus: 3, notes: ['M was at ringside for C.'] });
    const mild = makeWrestler('m', { entertainment: { mic: 70 } });
    expect(managersAtRingside([client], [client, mild]).bonus).toBeCloseTo(2);
  });

  it('not when the manager is injured, wrestling in the match, or a poor talker', () => {
    const hurt = makeWrestler('m', { entertainment: { mic: 80 }, injury: { weeksLeft: 2, weeks: 2, sinceWeek: 1 } });
    expect(managersAtRingside([client], [client, hurt]).bonus).toBe(0);
    expect(managersAtRingside([client, manager], [client, manager]).bonus).toBe(0);
    expect(managersAtRingside([client], [client, makeWrestler('m', { entertainment: { mic: 40 } })]).bonus).toBe(0);
  });

  it('raises the match rating', () => {
    const opponent = makeWrestler('o', { alignment: 'Tweener' });
    const plain = simulateMatch(makeMatch(['c', 'o'], 10), makeContext([makeWrestler('c'), opponent, manager]), noVariance);
    const managed = simulateMatch(makeMatch(['c', 'o'], 10), makeContext([client, opponent, manager]), noVariance);
    expect(managed.rating).toBe(plain.rating + 3);
  });
});

describe('run-ins', () => {
  const a = makeWrestler('a');
  const b = makeWrestler('b', { alignment: 'Heel' });
  const r = makeWrestler('r', { alignment: 'Heel' });
  const match = (extra: Partial<Segment> = {}): Segment => ({ ...makeMatch(['a', 'b'], 10), winnerId: 'b', ...extra });

  it('cost the dirty-finish penalty plus 1, without stacking with DirtyFinish', () => {
    const ctx = makeContext([a, b, r]);
    const plain = simulateMatch(match(), ctx, noVariance).rating;
    const ranIn = simulateMatch(match({ runInId: 'r' }), ctx, noVariance);
    expect(ranIn.rating).toBe(plain - 4);
    expect(ranIn.notes).toContain('R ran in and changed the outcome.');
    expect(simulateMatch(match({ runInId: 'r', roadAgentNotes: ['DirtyFinish'] }), ctx, noVariance).rating).toBe(plain - 4);
  });

  it('protect the loser like a dirty finish and give the runner momentum', () => {
    const changes = calculateSegmentChanges({ ...match({ runInId: 'r' }), rating: 50 }, new Map([['a', 50], ['b', 50]]));
    expect(changes.a?.momentum).toBe(-1);
    expect(changes.b?.momentum).toBe(2);
    expect(changes.r).toEqual({ popularity: 0, momentum: 2, fatigue: 0 });
  });

  it('count as an appearance and are validated like participants', () => {
    const show: Show = { id: 's', name: 'S', week: 1, promotionId: 'p', segments: [match({ runInId: 'r' })] };
    expect(appearedIds(show).has('r')).toBe(true);
    expect(validateSides(match({ runInId: 'a' }))).toContain('The run-in must come from outside the match.');
    const hurt = makeWrestler('r', { injury: { weeksLeft: 1, weeks: 1, sinceWeek: 1 } });
    expect(validateSegment(match({ runInId: 'r' }), [a, b, hurt])).toContain('R is injured (1 wk left).');
  });
});

describe('angle validation', () => {
  it('checks winners, turns and challenges', () => {
    expect(validateSides({ ...makeAngle(['t']), angleWinnerId: 't' })).toEqual(['Only a brawl, attack or challenge has a winner.']);
    expect(validateSides({ ...makeAngle(['t', 'f']), angleType: 'Brawl', angleWinnerId: 'x' })).toEqual([
      'The winner must be in the segment.',
    ]);
    expect(validateSides({ ...makeAngle(['t']), angleType: 'Turn' })).toEqual(['Pick who turns.']);
    expect(validateSides({ ...makeAngle(['t']), angleType: 'Challenge' })).toEqual([
      'A challenge is between exactly 2 wrestlers.',
    ]);
    expect(validateSides({ ...makeMatch(['t', 'f'], 10), angleType: 'Brawl' })).toEqual(['Only angles have an angle type.']);
    expect(validateSides({ ...makeAngle(['t']), runInId: 'f' })).toEqual(['Only matches have a run-in.']);
  });
});
