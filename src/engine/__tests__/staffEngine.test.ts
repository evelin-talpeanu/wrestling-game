import { describe, expect, it } from 'vitest';
import type { Promotion, Segment, StaffMember } from '@/types/game';
import { runShow } from '../showEngine';
import {
  aiHireStaff,
  applyCommentary,
  crewOf,
  crewSegmentModifier,
  fireStaff,
  freeOrphans,
  hireStaff,
  payStaff,
  roleScore,
  staffAskingWage,
} from '../staffEngine';
import { makeContext, makePromotion, makeWrestler } from './fixtures';

const member = (id: string, role: StaffMember['role'], skill: number, promotionId?: string, extra: Partial<StaffMember> = {}): StaffMember => ({
  id,
  name: id.toUpperCase(),
  age: 40,
  role,
  skill,
  respect: 50,
  ...(promotionId ? { promotionId, wagePerMonth: 2600 } : {}),
  ...extra,
});
const match: Segment = { id: 'm', type: 'Match', participantIds: ['a', 'b'], winnerId: 'a', durationMinutes: 10, roadAgentNotes: [] };
const angle: Segment = { id: 'g', type: 'Angle', participantIds: ['a'], durationMinutes: 5, roadAgentNotes: [] };

describe('staff', () => {
  it('the crew is the best of each role at the promotion; respect counts for road agents', () => {
    const staff = [
      member('r1', 'Referee', 60, 'p'),
      member('r2', 'Referee', 80, 'p'),
      member('r3', 'Referee', 99, 'other'),
      member('a1', 'RoadAgent', 70, 'p', { respect: 20 }),
      member('a2', 'RoadAgent', 66, 'p', { respect: 80 }),
    ];
    const crew = crewOf(staff, 'p');
    expect(crew.referee?.id).toBe('r2');
    expect(roleScore(staff[3]!)).toBe(64);
    expect(crew.roadAgent?.id).toBe('a2');
    expect(crew.playByPlay).toBeUndefined();
  });

  it('referee counts in matches, road agent everywhere, no referee hurts', () => {
    const crew = { referee: member('r', 'Referee', 100), roadAgent: member('a', 'RoadAgent', 75) };
    expect(crewSegmentModifier(match, crew).modifier).toBeCloseTo(2 + 1);
    expect(crewSegmentModifier(angle, crew).modifier).toBeCloseTo(1);
    expect(crewSegmentModifier(match, {}).modifier).toBe(-5);
    expect(crewSegmentModifier(match, undefined).modifier).toBe(0);
    expect(crewSegmentModifier(match, { referee: member('r', 'Referee', 20) }).notes[0]).toMatch(/botched/);
  });

  it('commentary moves the show rating; none costs 20%; house shows ignore it', () => {
    const pbp = member('p', 'PlayByPlay', 80);
    const colour = member('c', 'Colour', 60);
    expect(applyCommentary(60, { playByPlay: pbp, colour }, 'TV')).toMatchObject({ rating: 62, crew: { playByPlayId: 'p', colourId: 'c', commentary: 2 } });
    expect(applyCommentary(60, { playByPlay: pbp }, 'TV').rating).toBe(61); // 80 × 0.8 = 64 → +1.4
    expect(applyCommentary(60, {}, 'PPV').rating).toBe(48);
    expect(applyCommentary(60, {}, 'House').rating).toBe(60);
    expect(applyCommentary(60, undefined, 'TV')).toEqual({ rating: 60 });
  });

  it('runShow applies the crew', () => {
    const ctx = makeContext([makeWrestler('a'), makeWrestler('b')]);
    const show = { id: 's', name: 'S', week: 1, promotionId: 'p', segments: [match] };
    const bare = runShow(show, ctx, () => 0.5);
    const crewed = runShow(show, { ...ctx, crew: {} }, () => 0.5);
    expect(crewed.segments[0]?.notes).toContain('Nobody qualified was there to referee (-5).');
    expect(crewed.overallRating).toBeLessThan(bare.overallRating ?? 0);
    expect(crewed.crew?.commentary).toBeLessThan(0);
  });

  it('wages, hiring, firing and orphans', () => {
    expect(staffAskingWage({ skill: 70 })).toBe(2400);
    const staff = [member('x', 'Referee', 70), member('y', 'Colour', 50, 'p')];
    const hired = hireStaff(staff, 'x', 'p');
    expect(hired[0]).toMatchObject({ promotionId: 'p', wagePerMonth: 2400 });
    const paid = payStaff([{ ...makePromotion(0.5), id: 'p', money: 10_000 }], hired);
    expect(paid.paid.p).toBe(Math.round((2400 * 12) / 52) + Math.round((2600 * 12) / 52));
    const fired = fireStaff(hired, 'y');
    expect(fired.severance).toBe(Math.round((2600 * 12) / 52) * 4);
    expect(fired.staff[1]?.promotionId).toBeUndefined();
    expect(freeOrphans([member('z', 'Referee', 50, 'gone')], [{ id: 'p' }])[0]?.promotionId).toBeUndefined();
  });

  it('AI promotions fill missing roles with the best free member they can afford; the player family is left alone', () => {
    const ai: Promotion = { ...makePromotion(0.5), id: 'ai', money: 100_000 };
    const poorChild: Promotion = { ...makePromotion(0.5), id: 'kid', parentId: 'ai', money: 0 };
    const player: Promotion = { ...makePromotion(0.5), id: 'me', money: 100_000 };
    const staff = [member('r1', 'Referee', 60), member('r2', 'Referee', 90), member('r3', 'Referee', 40)];
    const out = aiHireStaff([ai, poorChild, player], staff, 'me');
    expect(out.find((s) => s.id === 'r2')?.promotionId).toBe('ai');
    expect(out.find((s) => s.id === 'r1')?.promotionId).toBe('kid'); // filiala folosește banii mamei
    expect(out.find((s) => s.id === 'r3')?.promotionId).toBeUndefined();
  });
});
