import { describe, expect, it } from 'vitest';
import type { Feud, Segment, Show } from '@/types/game';
import { alignmentModifier, burnoutPenalty, crowdHeatModifier, nextCrowdHeat } from '../crowdEngine';
import { injuryChance } from '../injuryEngine';
import { simulateMatch } from '../matchEngine';
import { calculateSegmentChanges } from '../progressionEngine';
import { runShow } from '../showEngine';
import { validateSides } from '../sidesEngine';
import { makeAngle, makeContext, makeMatch, makeWrestler, noVariance } from './fixtures';

const face = makeWrestler('f', { alignment: 'Face' });
const face2 = makeWrestler('g', { alignment: 'Face' });
const heel = makeWrestler('h', { alignment: 'Heel' });
const heel2 = makeWrestler('i', { alignment: 'Heel' });
const tweener = makeWrestler('t', { alignment: 'Tweener' });
const all = [face, face2, heel, heel2, tweener];

describe('alignmentModifier', () => {
  it('face vs heel is +2, in matches and angles', () => {
    expect(alignmentModifier(makeMatch(['f', 'h'], 10), all).modifier).toBe(2);
    expect(alignmentModifier(makeAngle(['f', 'h']), all).modifier).toBe(2);
  });

  it('face vs face and heel vs heel are -2', () => {
    expect(alignmentModifier(makeMatch(['f', 'g'], 10), all)).toEqual({
      modifier: -2,
      note: "Face vs face: the crowd didn't know who to cheer for.",
    });
    expect(alignmentModifier(makeMatch(['h', 'i'], 10), all).modifier).toBe(-2);
  });

  it('a tweener in the match, or a face and heel on the same side only, is neutral', () => {
    expect(alignmentModifier(makeMatch(['f', 't'], 10), all).modifier).toBe(0);
    expect(alignmentModifier(makeAngle(['f', 'g']), all).modifier).toBe(0);
    // Tag: Face + Heel împreună contra unui Face + Heel → tot face vs heel între laturi.
    const tag: Segment = { ...makeMatch(['f', 'h', 'g', 'i'], 10), sides: [['f', 'h'], ['g', 'i']] };
    expect(alignmentModifier(tag, all).modifier).toBe(2);
    const faces: Segment = { ...makeMatch(['f', 'g', 't'], 10), sides: [['f', 'g'], ['t']] };
    expect(alignmentModifier(faces, all).modifier).toBe(0);
  });
});

describe('crowd heat', () => {
  it('gives (heat - 50) / 10, at most ±3', () => {
    expect(crowdHeatModifier(50)).toBe(0);
    expect(crowdHeatModifier(70)).toBe(2);
    expect(crowdHeatModifier(95)).toBe(3);
    expect(crowdHeatModifier(10)).toBe(-3);
  });

  it('moves 30% of the way toward the segment rating', () => {
    expect(nextCrowdHeat(50, 80)).toBeCloseTo(59);
    expect(nextCrowdHeat(50, 20)).toBeCloseTo(41);
  });

  it('starts from prestige and carries from segment to segment in runShow', () => {
    const ctx = makeContext([face, heel, tweener]);
    const hot = { ...ctx, promotion: { ...ctx.promotion, prestige: 80 } };
    const show: Show = { id: 's', name: 'S', week: 3, promotionId: 'p', segments: [makeMatch(['f', 't'], 10)] };
    const cold = runShow(show, ctx, noVariance).segments[0]?.rating ?? 0;
    expect(runShow(show, hot, noVariance).segments[0]?.rating).toBe(cold + 3);
    expect(runShow(show, hot, noVariance).segments[0]?.notes).toContain('The crowd was hot (+3).');
  });
});

describe('burnout', () => {
  const past = (week: number, ids: string[], promotionId = 'p'): Show => ({
    id: `s${week}`,
    name: 'S',
    week,
    promotionId,
    segments: [makeMatch(ids, 10)],
  });
  const now = { week: 10, promotionId: 'p' };

  it('-3 for every time the pair met in the last 4 weeks, at most -9', () => {
    const m = makeMatch(['f', 'h'], 10);
    expect(burnoutPenalty(m, now, [past(9, ['h', 'f']), past(8, ['f', 'h'])])).toEqual({ penalty: 6, repeats: 2 });
    const many = [5, 6, 7, 8, 9].map((w) => past(w, ['f', 'h']));
    expect(burnoutPenalty(m, now, many)).toEqual({ penalty: 9, repeats: 4 });
  });

  it('ignores older shows, other promotions, angles and partners on the same side', () => {
    const m = makeMatch(['f', 'h'], 10);
    expect(burnoutPenalty(m, now, [past(5, ['f', 'h']), past(9, ['f', 'h'], 'q')]).penalty).toBe(0);
    expect(burnoutPenalty(makeAngle(['f', 'h']), now, [past(9, ['f', 'h'])]).penalty).toBe(0);
    const partners: Show = { ...past(9, []), segments: [{ ...makeMatch(['f', 'h', 'g', 'i'], 10), sides: [['f', 'h'], ['g', 'i']] }] };
    expect(burnoutPenalty(m, now, [partners]).penalty).toBe(0);
  });

  it('feud rivals are exempt', () => {
    const feud: Feud = { id: 'x', promotionId: 'p', wrestlerIds: ['h', 'f'], heat: 30, startedWeek: 1 };
    expect(burnoutPenalty(makeMatch(['f', 'h'], 10), now, [past(9, ['f', 'h'])], [feud]).penalty).toBe(0);
  });

  it('is applied by runShow with a note', () => {
    const show: Show = { id: 's', name: 'S', week: 10, promotionId: 'p', segments: [makeMatch(['f', 'h'], 10)] };
    const ctx = makeContext(all);
    const fresh = runShow(show, ctx, noVariance).segments[0];
    const repeated = runShow(show, { ...ctx, recentShows: [past(9, ['f', 'h'])] }, noVariance).segments[0];
    expect(repeated?.rating).toBe((fresh?.rating ?? 0) - 3);
    expect(repeated?.notes).toContain('The crowd has seen this match 1 time recently (-3).');
  });
});

describe('match aims', () => {
  const ctx = makeContext([face, tweener]);
  const base = (extra: Partial<Segment> = {}): Segment => ({ ...makeMatch(['f', 't'], 10), winnerId: 'f', ...extra });
  const plain = simulateMatch(base(), ctx, noVariance).rating;

  it('change the rating: Steal the Show +4, Protect -3, Short and Sweet +2', () => {
    expect(simulateMatch(base({ aim: 'StealTheShow' }), ctx, noVariance).rating).toBe(plain + 4);
    expect(simulateMatch(base({ aim: 'Protect' }), ctx, noVariance).rating).toBe(plain - 3);
    expect(simulateMatch(base({ aim: 'ShortAndSweet' }), ctx, noVariance).rating).toBe(plain + 2);
  });

  it('Story needs 12+ minutes and a 65+ psychology to pay off', () => {
    const thinkers = makeContext([makeWrestler('f', { inRing: { psychology: 70 } }), tweener]);
    const long = simulateMatch(base({ aim: 'Story', durationMinutes: 14 }), thinkers, noVariance);
    const longPlain = simulateMatch(base({ durationMinutes: 14 }), thinkers, noVariance);
    expect(long.rating).toBe(longPlain.rating + 2);
    expect(long.notes).toContain('They told a compelling story.');
    expect(simulateMatch(base({ aim: 'Story' }), ctx, noVariance).rating).toBe(plain - 2);
  });

  it('change fatigue and momentum', () => {
    const pops = new Map([['f', 50], ['t', 50]]);
    const changes = (aim?: Segment['aim']) => calculateSegmentChanges({ ...base(aim ? { aim } : {}), rating: 50 }, pops);
    expect(changes().t?.fatigue).toBe(8);
    expect(changes('StealTheShow').t?.fatigue).toBe(18);
    expect(changes('Protect').t?.fatigue).toBe(4);
    expect(changes('ShortAndSweet').f?.fatigue).toBe(4);
    expect(changes().t?.momentum).toBe(-5);
    expect(changes('Protect').t?.momentum).toBe(0);
    expect(changes('Story').t?.momentum).toBe(-3);
    expect(changes('Protect').f?.momentum).toBe(5);
  });

  it('Steal the Show raises the injury risk by 1%', () => {
    expect(injuryChance(face, base({ aim: 'StealTheShow' })) - injuryChance(face, base())).toBeCloseTo(0.01);
  });

  it('validation: Short and Sweet is at most 8 minutes, angles have no aim', () => {
    expect(validateSides(base({ aim: 'ShortAndSweet' }))).toEqual(['Short and Sweet lasts at most 8 minutes.']);
    expect(validateSides(base({ aim: 'ShortAndSweet', durationMinutes: 8 }))).toEqual([]);
    expect(validateSides({ ...makeAngle(['f']), aim: 'Story' })).toEqual(['Only matches have an aim.']);
  });
});
