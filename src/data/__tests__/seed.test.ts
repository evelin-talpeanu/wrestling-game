import { describe, expect, it } from 'vitest';
import {
  PLAYER_PROMOTION_ID,
  seedChemistry,
  seedContracts,
  seedPromotions,
  seedTagTeams,
  seedTitles,
  seedWrestlers,
} from '../index';
import { parseChemistry, parsePromotion, parseWrestler } from '../parse';

describe('seed data', () => {
  it('wrestlers have unique ids; the player roster has 15-20 wrestlers', () => {
    expect(new Set(seedWrestlers.map((w) => w.id)).size).toBe(seedWrestlers.length);
    const player = seedContracts.filter((c) => c.promotionId === PLAYER_PROMOTION_ID);
    expect(player.length).toBeGreaterThanOrEqual(15);
    expect(player.length).toBeLessThanOrEqual(20);
  });

  it('every AI promotion has a roster big enough for a 4-segment card', () => {
    // Filialele (developmental) au rostere mai mici, de tineri.
    for (const p of seedPromotions.filter((x) => x.id !== PLAYER_PROMOTION_ID)) {
      expect(seedContracts.filter((c) => c.promotionId === p.id).length).toBeGreaterThanOrEqual(p.parentId ? 4 : 7);
    }
  });

  it('contracts reference existing wrestlers and promotions, one contract per wrestler', () => {
    const ids = new Set(seedWrestlers.map((w) => w.id));
    const promos = new Set(seedPromotions.map((p) => p.id));
    for (const c of seedContracts) {
      expect(ids.has(c.wrestlerId)).toBe(true);
      expect(promos.has(c.promotionId)).toBe(true);
    }
    expect(new Set(seedContracts.map((c) => c.wrestlerId)).size).toBe(seedContracts.length);
  });

  it('contains the player promotion', () => {
    expect(seedPromotions.some((p) => p.id === PLAYER_PROMOTION_ID)).toBe(true);
  });

  it('every promotion has a title; champions are under contract with that promotion', () => {
    for (const p of seedPromotions) {
      expect(seedTitles.some((t) => t.promotionId === p.id)).toBe(true);
    }
    for (const t of seedTitles) {
      for (const id of t.holderIds) {
        expect(seedContracts.some((c) => c.wrestlerId === id && c.promotionId === t.promotionId)).toBe(true);
      }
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

  it('every promotion has a tag team whose members are both under contract with it', () => {
    expect(new Set(seedTagTeams.map((t) => t.id)).size).toBe(seedTagTeams.length);
    for (const p of seedPromotions.filter((x) => x.parentId === undefined)) {
      expect(seedTagTeams.some((t) => t.promotionId === p.id)).toBe(true);
    }
    for (const t of seedTagTeams) {
      for (const id of t.wrestlerIds) {
        expect(seedContracts.some((c) => c.wrestlerId === id && c.promotionId === t.promotionId)).toBe(true);
      }
    }
    // Nimeni nu e în două echipe.
    const members = seedTagTeams.flatMap((t) => t.wrestlerIds);
    expect(new Set(members).size).toBe(members.length);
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
