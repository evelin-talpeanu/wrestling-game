import { describe, expect, it } from 'vitest';
import type { Contract, Relationship, Segment } from '@/types/game';
import {
  canMentor,
  cleanRelationships,
  evolveRelationships,
  mentorTraining,
  partnersModifier,
  relationshipLabel,
  relationshipMorale,
  setMentor,
} from '../relationshipEngine';
import { makeWrestler } from './fixtures';

const contract = (wrestlerId: string, promotionId = 'p'): Contract => ({
  id: `c-${wrestlerId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth: 1000,
  expiresWeek: 99,
});
const personal = (aId: string, bId: string, level: number): Relationship => ({ aId, bId, type: 'Personal', level });

describe('relationships', () => {
  it('labels', () => {
    expect(relationshipLabel(personal('a', 'b', -3), 'a')).toBe('Hatred');
    expect(relationshipLabel({ aId: 'm', bId: 'p', type: 'Mentor' }, 'm')).toBe('Mentor of');
    expect(relationshipLabel({ aId: 'm', bId: 'p', type: 'Mentor' }, 'p')).toBe('Trained by');
  });

  it('morale: only colleagues count, capped, isolation hurts', () => {
    const rels = [personal('a', 'b', 2), { aId: 'a', bId: 'c', type: 'Family' as const }, { aId: 'a', bId: 'd', type: 'Romance' as const }, personal('a', 'x', -3)];
    expect(relationshipMorale('a', new Set(['b', 'c', 'd']), rels)).toBe(2);
    expect(relationshipMorale('a', new Set(['b', 'x']), rels)).toBe(1 - 3);
    expect(relationshipMorale('a', new Set(['z']), rels)).toBe(0);
    const enemies = [personal('a', 'b', -1), personal('a', 'c', -1)];
    expect(relationshipMorale('a', new Set(['b', 'c']), enemies)).toBe(-2 - 2);
  });

  it('partners on the same side: friends +1, enemies -2; opponents do not count', () => {
    const tag: Segment = { id: 's', type: 'Match', participantIds: ['a', 'b', 'c', 'd'], sides: [['a', 'b'], ['c', 'd']], durationMinutes: 10, roadAgentNotes: [] };
    expect(partnersModifier(tag, [personal('a', 'b', 3)]).modifier).toBe(1);
    const bad = partnersModifier(tag, [personal('a', 'b', -1), personal('c', 'd', -2)]);
    expect(bad.modifier).toBe(-2);
    expect(bad.notes).toHaveLength(2);
    expect(partnersModifier(tag, [personal('a', 'c', -3)]).modifier).toBe(0);
    expect(partnersModifier(tag, undefined).modifier).toBe(0);
  });

  it('a mentor teaches the skill with the biggest gap, only in the same company', () => {
    const mentor = makeWrestler('m', { age: 38, inRing: { brawling: 50, technical: 90, aerial: 40, psychology: 80, selling: 60, stamina: 70 } });
    const kid = makeWrestler('k', { age: 20, potential: 90, inRing: { brawling: 50, technical: 40, aerial: 40, psychology: 60, selling: 60, stamina: 70 } });
    const rels: Relationship[] = [{ aId: 'm', bId: 'k', type: 'Mentor' }];
    const out = mentorTraining([mentor, kid], [contract('m'), contract('k')], rels, () => 0);
    expect(out.taught).toEqual([{ mentorId: 'm', protegeId: 'k', skill: 'technical' }]);
    expect(out.wrestlers[1]?.inRing.technical).toBe(41);
    expect(mentorTraining([mentor, kid], [contract('m'), contract('k', 'q')], rels, () => 0).taught).toEqual([]);
    expect(mentorTraining([mentor, kid], [contract('m'), contract('k')], rels, () => 0.99).taught).toEqual([]);
  });

  it('who can mentor whom', () => {
    const vet = makeWrestler('v', { age: 36, skills: { experience: 80 } });
    const kid = makeWrestler('k', { age: 21 });
    expect(canMentor(vet, kid, [])).toBeNull();
    expect(canMentor(kid, vet, [])).toMatch(/mentor needs/);
    expect(canMentor(vet, makeWrestler('o', { age: 30 }), [])).toMatch(/up to 25/);
    expect(canMentor(vet, kid, [{ aId: 'x', bId: 'k', type: 'Mentor' }])).toMatch(/already/);
    expect(canMentor(vet, kid, [personal('v', 'k', -1)])).toMatch(/get along/);
    expect(setMentor(setMentor([], 'v', 'k', true), 'v', 'k', false)).toEqual([]);
  });

  it('relationships drift with morale and new ones form between colleagues', () => {
    // Peste 45 de ani: prietenia nu devine cuplu (vezi testul de cupluri).
    const happy = [makeWrestler('a', { morale: 80, age: 50 }), makeWrestler('b', { morale: 80, age: 50 })];
    const contracts = [contract('a'), contract('b')];
    // rng 0: fiecare relație se schimbă, iar perechea nouă se formează (aici există deja).
    expect(evolveRelationships(happy, contracts, [personal('a', 'b', 1)], () => 0).relationships).toEqual([personal('a', 'b', 2)]);
    const sad = [makeWrestler('a', { morale: 20 }), makeWrestler('b', { morale: 80 })];
    const broken = evolveRelationships(sad, contracts, [personal('a', 'b', 1)], () => 0);
    // Prietenia s-a stins (nivelul 0); perechea poate porni din nou de la zero ca relație nouă.
    expect(broken.relationships).toEqual(broken.formed);
    const family: Relationship = { aId: 'a', bId: 'b', type: 'Family' };
    expect(evolveRelationships(sad, contracts, [family], () => 0).relationships).toEqual([family]);
    const fresh = evolveRelationships(happy, contracts, [], () => 0);
    expect(fresh.formed).toEqual([personal('a', 'b', 1)]);
    expect(evolveRelationships(happy, contracts, [], () => 0.99).formed).toEqual([]);
  });

  it('close friends of the right age can become a couple', () => {
    const pair = [makeWrestler('a', { morale: 50, age: 28 }), makeWrestler('b', { morale: 50, age: 30 })];
    const contracts = [contract('a'), contract('b')];
    const out = evolveRelationships(pair, contracts, [personal('a', 'b', 2)], () => 0);
    expect(out.relationships[0]).toEqual({ aId: 'a', bId: 'b', type: 'Romance' });
    expect(out.formed[0]?.type).toBe('Romance');
    // Unul are deja un cuplu: nu se formează altul.
    const taken: Relationship[] = [personal('a', 'b', 3), { aId: 'a', bId: 'z', type: 'Romance' }];
    expect(evolveRelationships(pair, contracts, taken, () => 0).relationships.some((r) => r.type === 'Romance' && r.bId === 'b')).toBe(false);
  });

  it('cleans relationships with missing wrestlers', () => {
    expect(cleanRelationships([personal('a', 'b', 1), personal('a', 'z', 1)], [{ id: 'a' }, { id: 'b' }])).toEqual([personal('a', 'b', 1)]);
  });
});
