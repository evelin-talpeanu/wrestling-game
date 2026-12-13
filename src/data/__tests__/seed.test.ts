import { describe, expect, it } from 'vitest';
import { PLAYER_PROMOTION_ID, seedChemistry, seedPromotions, seedTitles, seedWrestlers } from '../index';
import { parseChemistry, parsePromotion, parseWrestler } from '../parse';

describe('seed data', () => {
  it('has 15-20 wrestlers with unique ids', () => {
    expect(seedWrestlers.length).toBeGreaterThanOrEqual(15);
    expect(seedWrestlers.length).toBeLessThanOrEqual(20);
    expect(new Set(seedWrestlers.map((w) => w.id)).size).toBe(seedWrestlers.length);
  });

  it('contains the player promotion', () => {
    expect(seedPromotions.some((p) => p.id === PLAYER_PROMOTION_ID)).toBe(true);
  });

  it('titles belong to the player promotion and champions exist', () => {
    const ids = new Set(seedWrestlers.map((w) => w.id));
    expect(seedTitles.length).toBeGreaterThan(0);
    for (const t of seedTitles) {
      expect(t.promotionId).toBe(PLAYER_PROMOTION_ID);
      if (t.holderId) expect(ids.has(t.holderId)).toBe(true);
    }
  });

  it('chemistry references existing, distinct wrestlers', () => {
    const ids = new Set(seedWrestlers.map((w) => w.id));
    for (const c of seedChemistry) {
      expect(ids.has(c.wrestlerAId)).toBe(true);
      expect(ids.has(c.wrestlerBId)).toBe(true);
      expect(c.wrestlerAId).not.toBe(c.wrestlerBId);
    }
  });
});

describe('parsers', () => {
  const validWrestler = {
    id: 'w-x', name: 'X', age: 30, alignment: 'Face', push: 'Midcard',
    inRing: { brawling: 50, technical: 50, aerial: 50, psychology: 50, selling: 50, stamina: 50 },
    entertainment: { mic: 50, charisma: 50, starQuality: 50 },
    popularity: 50, momentum: 50, fatigue: 0, morale: 50,
  };

  it('accepts a valid wrestler', () => {
    expect(parseWrestler(validWrestler).name).toBe('X');
  });

  it('rejects out-of-range stats', () => {
    expect(() => parseWrestler({ ...validWrestler, popularity: 101 })).toThrow(/popularity/);
  });

  it('rejects unknown alignment', () => {
    expect(() => parseWrestler({ ...validWrestler, alignment: 'Villain' })).toThrow(/alignment/);
  });

  it('rejects product weights that do not sum to 1', () => {
    expect(() =>
      parsePromotion({ id: 'p', name: 'P', money: 0, prestige: 10, product: { inRingWeight: 0.5, popularityWeight: 0.6 } }),
    ).toThrow(/sum to 1/);
  });

  it('rejects chemistry modifier outside -10..10', () => {
    expect(() =>
      parseChemistry({ wrestlerAId: 'a', wrestlerBId: 'b', type: 'Opponent', modifier: 12 }),
    ).toThrow(/modifier/);
  });
});
