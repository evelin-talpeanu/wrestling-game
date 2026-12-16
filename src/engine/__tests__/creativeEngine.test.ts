import { describe, expect, it } from 'vitest';
import type { Segment, Show, StaffMember } from '@/types/game';
import {
  creativeAngleModifier,
  creativeHeatFactor,
  creativeMood,
  showCreativeCost,
  weeklyCreativeRegen,
  writersQuality,
} from '../creativeEngine';

const match = (ids: string[], extra: Partial<Segment> = {}): Segment => ({
  id: `m-${ids.join('')}`,
  type: 'Match',
  participantIds: ids,
  winnerId: ids[0],
  durationMinutes: 10,
  roadAgentNotes: [],
  ...extra,
});
const angle = (id: string, angleType?: Segment['angleType']): Segment => ({
  id,
  type: 'Angle',
  participantIds: ['a'],
  durationMinutes: 5,
  roadAgentNotes: [],
  ...(angleType ? { angleType } : {}),
});
const show = (id: string, week: number, segments: Segment[]): Show => ({ id, name: id, week, promotionId: 'p', segments });

describe('creative energy', () => {
  it('only angles feel the energy', () => {
    expect(creativeAngleModifier(angle('x'), 90).modifier).toBe(1);
    expect(creativeAngleModifier(angle('x'), 60).modifier).toBe(0);
    expect(creativeAngleModifier(angle('x'), 20).modifier).toBe(-2);
    expect(creativeAngleModifier(angle('x'), 0).modifier).toBe(-4);
    expect(creativeAngleModifier(match(['a', 'b']), 0).modifier).toBe(0);
    expect(creativeAngleModifier(angle('x'), undefined).modifier).toBe(0);
    expect(creativeMood(10)).toBe('Burnt out');
  });

  it('tired writers slow heat down', () => {
    expect(creativeHeatFactor(80)).toBe(1);
    expect(creativeHeatFactor(20)).toBe(0.75);
  });

  it('repeats cost more energy', () => {
    const fresh = show('now', 10, [match(['a', 'b']), angle('x')]);
    expect(showCreativeCost(fresh, []).cost).toBe(8);
    const recent = [show('old', 8, [match(['b', 'a'], { stipulation: 'Cage' })]), show('ancient', 2, [match(['c', 'd'])])];
    const stale = show('now', 10, [match(['a', 'b'], { stipulation: 'Cage' }), match(['c', 'd']), angle('x'), angle('y')]);
    // pereche repetată +3, stipulație repetată +2, angle Promo repetat +2; c-d e prea veche
    expect(showCreativeCost(stale, recent)).toEqual({ cost: 15, repeats: 3 });
  });

  it('writers bring energy back', () => {
    const writer = (id: string, skill: number, promotionId?: string): StaffMember =>
      ({ id, name: id, age: 40, role: 'Writer', skill, respect: 50, ...(promotionId ? { promotionId } : {}) }) as StaffMember;
    const staff = [writer('w1', 80, 'p'), writer('w2', 60, 'p'), writer('w3', 40, 'p'), writer('w4', 99)];
    expect(writersQuality(staff, 'p')).toBe(70);
    expect(weeklyCreativeRegen(70)).toBe(15);
    expect(weeklyCreativeRegen(writersQuality(staff, 'q'))).toBe(4);
  });
});
