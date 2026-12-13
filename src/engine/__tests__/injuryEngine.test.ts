import { describe, expect, it } from 'vitest';
import type { Contract, Segment, Show, Title } from '@/types/game';
import { validateSegment } from '../bookingValidation';
import { applyShowInjuries, injuryChance, injuryNews, matchWear, returnNews, weeklyRecovery } from '../injuryEngine';
import { calculateInRingPerformance, simulateMatch } from '../matchEngine';
import { advanceWeek, calculateSegmentChanges } from '../progressionEngine';
import { validateSides } from '../sidesEngine';
import { makeContext, makeMatch, makePromotion, makeWrestler, noVariance } from './fixtures';

const seg = (extra: Partial<Segment> = {}): Segment => ({ ...makeMatch(['a', 'b'], 10), ...extra });
const show = (segments: Segment[]): Show => ({ id: 's', name: 'S', week: 5, promotionId: 'p', segments });

describe('injuryChance', () => {
  it('starts at 1% for a fresh, young wrestler in a normal match', () => {
    expect(injuryChance(makeWrestler('a'), seg())).toBeCloseTo(0.01);
  });

  it('adds stipulation, AllOut, fatigue above 60, wear and age past 35', () => {
    const w = makeWrestler('a', { fatigue: 80, wear: 50, age: 40 });
    const chance = injuryChance(w, seg({ stipulation: 'Ladder', roadAgentNotes: ['AllOut'] }));
    // 0.01 + 0.04 (ladder) + 0.02 (AllOut) + 20 * 0.001 + 0.5 * 0.04 + 5 * 0.002
    expect(chance).toBeCloseTo(0.01 + 0.04 + 0.02 + 0.02 + 0.02 + 0.01);
  });
});

describe('matchWear', () => {
  it('is 0.3 per minute plus AllOut and stipulation extras', () => {
    expect(matchWear(seg())).toBeCloseTo(3);
    expect(matchWear(seg({ roadAgentNotes: ['AllOut'], stipulation: 'Hardcore' }))).toBeCloseTo(3 + 2 + 5);
  });
});

describe('applyShowInjuries', () => {
  const wrestlers = [makeWrestler('a'), makeWrestler('b'), makeWrestler('c', { wear: 10 })];
  const angle: Segment = { id: 'g', type: 'Angle', participantIds: ['c'], durationMinutes: 5, roadAgentNotes: [] };

  it('adds wear to match participants only; nobody is hurt when the dice roll high', () => {
    const out = applyShowInjuries(show([seg(), angle]), wrestlers, wrestlers, [], () => 0.99);
    expect(out.injuries).toEqual([]);
    expect(out.wrestlers.map((w) => w.wear)).toEqual([3, 3, 10]);
    expect(out.wrestlers.every((w) => !w.injury)).toBe(true);
  });

  it('a low roll injures the wrestler for 1-8 weeks, with a note on the segment', () => {
    // Zaruri: a se accidentează (0), durata = 1 + floor(0.5 * 8) = 5; b scapă (0.99).
    const rolls = [0, 0.5, 0.99];
    const out = applyShowInjuries(show([seg()]), wrestlers, wrestlers, [], () => rolls.shift() ?? 0.99);
    expect(out.injuries).toEqual([{ wrestlerId: 'a', weeks: 5, segmentId: seg().id }]);
    expect(out.wrestlers[0]?.injury).toEqual({ weeksLeft: 5, weeks: 5, sinceWeek: 5 });
    expect(out.show.segments[0]?.notes).toContain('A was injured and will be out for 5 weeks.');
  });

  it('a champion out for 4+ weeks vacates the title; a short injury keeps it', () => {
    const title: Title = { id: 't', name: 'T', promotionId: 'p', prestige: 50, tier: 'World', holderIds: ['a'], history: [{ holderIds: ['a'], wonWeek: 0, defenses: 0 }] };
    const long = [0, 0.5, 0.99];
    const out = applyShowInjuries(show([seg()]), wrestlers, wrestlers, [title], () => long.shift() ?? 0.99);
    expect(out.titles[0]?.holderIds).toEqual([]);
    expect(out.titles[0]?.history[0]?.lostWeek).toBe(5);
    const short = [0, 0, 0.99];
    const kept = applyShowInjuries(show([seg()]), wrestlers, wrestlers, [title], () => short.shift() ?? 0.99);
    expect(kept.injuries[0]?.weeks).toBe(1);
    expect(kept.titles[0]?.holderIds).toEqual(['a']);
  });

  it('does not mutate its input', () => {
    applyShowInjuries(show([seg()]), wrestlers, wrestlers, [], () => 0);
    expect(wrestlers[0]?.injury).toBeUndefined();
    expect(wrestlers[0]?.wear).toBe(0);
  });
});

describe('weeklyRecovery', () => {
  it('counts injuries down, heals at the last week, and lowers wear for those who did not wrestle', () => {
    const ws = [
      makeWrestler('a', { injury: { weeksLeft: 2, weeks: 3, sinceWeek: 1 }, wear: 10 }),
      makeWrestler('b', { injury: { weeksLeft: 1, weeks: 1, sinceWeek: 4 }, wear: 2 }),
      makeWrestler('c', { wear: 5 }),
      makeWrestler('d', { wear: 5 }),
    ];
    const out = weeklyRecovery(ws, new Set(['d']));
    expect(out.wrestlers[0]?.injury?.weeksLeft).toBe(1);
    expect(out.wrestlers[0]?.wear).toBe(7);
    expect(out.wrestlers[1]?.injury).toBeUndefined();
    expect(out.wrestlers[1]?.wear).toBe(0);
    expect(out.wrestlers[2]?.wear).toBe(4);
    expect(out.wrestlers[3]?.wear).toBe(5);
    expect(out.healedIds).toEqual(['b']);
  });

  it('is part of advanceWeek', () => {
    const ws = [makeWrestler('a', { injury: { weeksLeft: 1, weeks: 2, sinceWeek: 1 } })];
    const out = advanceWeek({ currentWeek: 3, wrestlers: ws, promotion: makePromotion(0.5), contracts: [], weekShow: undefined });
    expect(out.healedIds).toEqual(['a']);
    expect(out.wrestlers[0]?.injury).toBeUndefined();
  });
});

describe('news', () => {
  it('reports injuries and returns (returns only for wrestlers under contract)', () => {
    expect(injuryNews([{ wrestlerId: 'a', weeks: 3, segmentId: 'm' }], 'p', 7)).toEqual([
      { week: 7, promotionId: 'p', wrestlerId: 'a', kind: 'injured', weeks: 3 },
    ]);
    const contracts: Contract[] = [{ id: 'c', wrestlerId: 'a', promotionId: 'q', type: 'Exclusive', wagePerMonth: 1, expiresWeek: 9 }];
    expect(returnNews(['a', 'z'], contracts, 8)).toEqual([{ week: 8, promotionId: 'q', wrestlerId: 'a', kind: 'returned' }]);
  });
});

describe('booking an injured wrestler', () => {
  it('is an error, in matches and angles', () => {
    const ws = [makeWrestler('a', { injury: { weeksLeft: 3, weeks: 3, sinceWeek: 1 } }), makeWrestler('b')];
    expect(validateSegment(seg(), ws)).toContain('A is injured (3 wk left).');
    const angle: Segment = { id: 'g', type: 'Angle', participantIds: ['a'], durationMinutes: 5, roadAgentNotes: [] };
    expect(validateSegment(angle, ws)).toContain('A is injured (3 wk left).');
  });
});

describe('stipulations', () => {
  it('half of the primary skill comes from the featured skill', () => {
    const flyer = makeWrestler('f', { inRing: { brawling: 40, technical: 40, aerial: 90 } });
    const brawler = makeWrestler('b', { inRing: { brawling: 90, technical: 40, aerial: 40 } });
    // Fără stipulație: primary 90 pentru amândoi. Cu Ladder (aerial): flyer 90, brawler 65.
    const base = calculateInRingPerformance(brawler, 10).value;
    expect(calculateInRingPerformance(flyer, 10, 'Ladder').value).toBeCloseTo(base);
    expect(calculateInRingPerformance(brawler, 10, 'Ladder').value).toBeCloseTo(base - 25 * 0.45);
  });

  it('adds the spectacle bonus to the rating', () => {
    const ws = [makeWrestler('a'), makeWrestler('b')];
    const plain = simulateMatch(seg(), makeContext(ws), noVariance).rating;
    expect(simulateMatch(seg({ stipulation: 'Ladder' }), makeContext(ws), noVariance).rating).toBe(plain + 4);
    expect(simulateMatch(seg({ stipulation: 'Cage' }), makeContext(ws), noVariance).rating).toBe(plain + 3);
    expect(simulateMatch(seg({ stipulation: 'SubmissionMatch', finish: 'Submission' }), makeContext(ws), noVariance).rating).toBe(plain);
  });

  it('adds fatigue in progression', () => {
    const pops = new Map([['a', 50], ['b', 50]]);
    expect(calculateSegmentChanges({ ...seg({ stipulation: 'Hardcore' }), rating: 50 }, pops).a?.fatigue).toBe(8 + 8);
  });

  it('wear lowers effective stamina', () => {
    const fresh = makeWrestler('a', { inRing: { stamina: 60 } });
    const worn = makeWrestler('a', { inRing: { stamina: 60 }, wear: 100 });
    // Stamina 60 → 15 min confortabile; cu uzură 100 → 40 → 10 min. La 14 min doar cel uzat e penalizat.
    expect(calculateInRingPerformance(fresh, 14).notes).toEqual([]);
    expect(calculateInRingPerformance(worn, 14).notes).toContain('A was exhausted by the end of the match.');
  });

  it('validation: no DQ / count-out with a stipulation; a Submission Match ends by submission; angles have none', () => {
    expect(validateSides(seg({ stipulation: 'Cage', finish: 'DQ' }))).toContain('A Steel Cage match has no DQ or count-out.');
    expect(validateSides(seg({ stipulation: 'SubmissionMatch' }))).toContain('A Submission Match ends by submission.');
    expect(validateSides(seg({ stipulation: 'SubmissionMatch', finish: 'Submission' }))).toEqual([]);
    const angle: Segment = { id: 'g', type: 'Angle', participantIds: ['a'], durationMinutes: 5, roadAgentNotes: [], stipulation: 'Cage' };
    expect(validateSides(angle)).toEqual(['Only matches have a stipulation.']);
  });
});
