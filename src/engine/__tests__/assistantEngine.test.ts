import { describe, expect, it } from 'vitest';
import type { Segment, StaffMember, Title } from '@/types/game';
import { assistantBook, type AssistantInput, assistantReach } from '../assistantEngine';
import { makeWrestler } from './fixtures';

const booker = (skill: number): StaffMember => ({ id: 'b', name: 'B', age: 40, role: 'Booker', skill, respect: 50, promotionId: 'me' });
const roster = Array.from({ length: 8 }, (_, i) => makeWrestler(`w${i}`, { popularity: 80 - i * 5, fatigue: 0 }));
const title: Title = { id: 't', name: 'T', promotionId: 'me', prestige: 50, tier: 'World', holderIds: ['w0'], history: [] };
const base = (extra: Partial<AssistantInput> = {}): AssistantInput => ({
  mode: 'card',
  booker: booker(80),
  roster,
  existing: [],
  titles: [title],
  tagTeams: [],
  style: 'Workrate',
  type: 'TV',
  idPrefix: 'a',
  rng: () => 0.5,
  ...extra,
});

describe('assistant booker', () => {
  it('needs a booker', () => {
    expect(assistantBook(base({ booker: undefined }))).toMatchObject({ ok: false });
  });

  it('books a whole card with the title on the main event and the house style', () => {
    const out = assistantBook(base());
    if (!out.ok) throw new Error(out.error);
    const main = out.segments.at(-1);
    expect(main?.titleId).toBe('t');
    expect(main?.aim).toBe('StealTheShow');
    expect(out.segments.some((s) => s.type === 'Angle')).toBe(true);
    // Un booker slab nu folosește stilul.
    const weak = assistantBook(base({ booker: booker(30) }));
    expect(weak.ok && weak.segments.at(-1)?.aim).toBeFalsy();
    expect(assistantReach(30)).toEqual({ storylines: false, style: false });
  });

  it('fills around the player card, keeps it as main event, and never reuses its wrestlers or title', () => {
    const mine: Segment = { id: 'mine', type: 'Match', participantIds: ['w0', 'w1'], winnerId: 'w0', durationMinutes: 20, roadAgentNotes: [], titleId: 't' };
    const out = assistantBook(base({ mode: 'fill', existing: [mine] }));
    if (!out.ok) throw new Error(out.error);
    expect(out.segments.at(-1)?.id).toBe('mine');
    const others = out.segments.slice(0, -1);
    expect(others.length).toBe(out.added);
    expect(others.some((s) => s.participantIds.includes('w0') || s.participantIds.includes('w1') || s.titleId === 't')).toBe(false);
  });

  it('adds a single match or angle at the top of the card', () => {
    const match = assistantBook(base({ mode: 'match' }));
    const angle = assistantBook(base({ mode: 'angle' }));
    expect(match.ok && match.segments.map((s) => s.type)).toEqual(['Match']);
    expect(angle.ok && angle.segments.map((s) => s.type)).toEqual(['Angle']);
  });
});
