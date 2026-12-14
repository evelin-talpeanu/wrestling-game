import { describe, expect, it } from 'vitest';
import type { Segment, Show } from '@/types/game';
import { injuryChance } from '../injuryEngine';
import { calculateInRingPerformance, simulateMatch } from '../matchEngine';
import { ageLearningFactor, learnFromShow, offNightChance, potentialOf, SKILLS, skillsOf, yearlyRespect } from '../skillEngine';
import { makeContext, makeWrestler } from './fixtures';

const match = (ids: string[], minutes = 12): Segment => ({
  id: 's1',
  type: 'Match',
  participantIds: ids,
  winnerId: ids[0],
  durationMinutes: minutes,
  roadAgentNotes: [],
});
const showOf = (segments: Segment[], type?: Show['type']): Show => ({ id: 'show', name: 'S', week: 1, promotionId: 'p', segments, ...(type ? { type } : {}) });

describe('extra skills', () => {
  it('derives missing skills stably and keeps saved ones', () => {
    const { skills: _s, ...bare } = makeWrestler('x', { age: 30 });
    const a = skillsOf(bare);
    expect(skillsOf(bare)).toEqual(a);
    expect(a.experience).toBeGreaterThanOrEqual(47);
    expect(a.experience).toBeLessThanOrEqual(57);
    expect(skillsOf({ ...bare, skills: { safety: 12 } }).safety).toBe(12);
    const young = skillsOf({ ...bare, age: 19 }).experience;
    expect(young).toBeLessThan(a.experience);
  });

  it('basics under 40 and experience change the in-ring performance', () => {
    const base = calculateInRingPerformance(makeWrestler('a'), 10).value;
    const sloppy = calculateInRingPerformance(makeWrestler('a', { skills: { basics: 30 } }), 10);
    expect(sloppy.value).toBeCloseTo(base - 10 * SKILLS.basicsPenaltyPerPoint);
    expect(sloppy.notes).toContain('A looked sloppy on the basics.');
    expect(calculateInRingPerformance(makeWrestler('a', { skills: { experience: 100 } }), 10).value).toBeCloseTo(base + 2);
  });

  it('low consistency can cause an off night', () => {
    expect(offNightChance(makeWrestler('a', { skills: { consistency: 50 } }))).toBeCloseTo(0.1);
    const a = makeWrestler('a', { skills: { consistency: 0 } });
    const b = makeWrestler('b');
    const bad = simulateMatch(match(['a', 'b']), makeContext([a, b]), () => 0.1);
    expect(bad.notes).toContain('A had an off night.');
  });

  it('unsafe opponents and toughness change the injury risk', () => {
    const w = makeWrestler('a');
    const safe = injuryChance(w, match(['a', 'b']), [makeWrestler('b')]);
    const reckless = injuryChance(w, match(['a', 'b']), [makeWrestler('b', { skills: { safety: 20 } })]);
    expect(reckless - safe).toBeCloseTo(30 * SKILLS.safetyChancePerPoint);
    const tough = injuryChance(makeWrestler('a', { skills: { toughness: 100 } }), match(['a', 'b']));
    expect(tough).toBeCloseTo(safe * 0.8);
  });

  it('potential leaves room for the young and never sits under the best skill', () => {
    const young = makeWrestler('y', { age: 20, inRing: { brawling: 60, technical: 40, aerial: 40, psychology: 40, selling: 40, stamina: 60 } });
    expect(potentialOf(young)).toBeGreaterThanOrEqual(75);
    expect(potentialOf({ ...young, potential: 50 })).toBe(60);
    expect(ageLearningFactor(22)).toBe(1.5);
    expect(ageLearningFactor(40)).toBe(0.2);
  });
});

describe('learnFromShow', () => {
  const rookie = makeWrestler('r', { age: 22, potential: 90, inRing: { brawling: 50, technical: 40, aerial: 50, psychology: 50, selling: 50, stamina: 80 } });
  const vet = makeWrestler('v', { age: 35, inRing: { brawling: 50, technical: 80, aerial: 50, psychology: 55, selling: 50, stamina: 80 } });

  it('gains experience and learns the biggest gap from a better opponent', () => {
    const out = learnFromShow(showOf([match(['r', 'v'])]), [rookie, vet], () => 0);
    const r = out.wrestlers[0];
    expect(r?.skills?.experience).toBe(51);
    expect(r?.inRing.technical).toBe(41);
    expect(out.learned).toContainEqual({ wrestlerId: 'r', skill: 'technical' });
    // Veteranul n-are de la cine învăța; primește doar experiență.
    expect(out.wrestlers[1]?.inRing).toEqual(vet.inRing);
  });

  it('nothing at house shows, in short matches, past potential or on bad rolls', () => {
    expect(learnFromShow(showOf([match(['r', 'v'])], 'House'), [rookie, vet], () => 0).learned).toEqual([]);
    expect(learnFromShow(showOf([match(['r', 'v'], 4)]), [rookie, vet], () => 0).learned).toEqual([]);
    const capped = { ...rookie, potential: 40, skills: { ...rookie.skills, basics: 40 }, inRing: { ...rookie.inRing, brawling: 40, aerial: 40, psychology: 40, selling: 40 } };
    expect(learnFromShow(showOf([match(['r', 'v'])]), [capped, vet], () => 0).learned.map((l) => l.skill)).not.toContain('technical');
    expect(learnFromShow(showOf([match(['r', 'v'])]), [rookie, vet], () => 0.99).learned).toEqual([]);
  });

  it('learns mic in an angle with a better talker', () => {
    const talker = makeWrestler('t', { entertainment: { mic: 90, charisma: 50, starQuality: 50 } });
    const angle: Segment = { id: 'a', type: 'Angle', participantIds: ['r', 't'], durationMinutes: 5, roadAgentNotes: [] };
    const out = learnFromShow(showOf([angle]), [rookie, talker], () => 0);
    expect(out.wrestlers[0]?.entertainment.mic).toBe(51);
  });

  it('respect drifts toward experience and popularity once a year', () => {
    const w = makeWrestler('a', { popularity: 90, skills: { experience: 90, respect: 40 } });
    expect(skillsOf(yearlyRespect(w)).respect).toBe(43);
  });
});
