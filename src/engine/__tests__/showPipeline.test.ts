import { describe, expect, it } from 'vitest';
import type { Contract, Feud, Show, Title } from '@/types/game';
import { playShow } from '../showPipeline';
import { makeAngle, makePromotion, makeWrestler, noVariance } from './fixtures';

describe('playShow', () => {
  const wrestlers = [makeWrestler('a', { popularity: 60 }), makeWrestler('b', { popularity: 40 }), makeWrestler('c')];
  const promotion = makePromotion(0.5);
  const contracts: Contract[] = ['a', 'b', 'c'].map((id) => ({
    id: `c-${id}`,
    wrestlerId: id,
    promotionId: promotion.id,
    type: 'Exclusive',
    wagePerMonth: 1300,
    expiresWeek: 100,
  }));
  const title: Title = {
    id: 't',
    name: 'T',
    promotionId: promotion.id,
    prestige: 50,
    tier: 'World',
    holderIds: ['a'],
    history: [{ holderIds: ['a'], wonWeek: 0, defenses: 0 }],
  };
  const feud: Feud = { id: 'f', promotionId: promotion.id, wrestlerIds: ['a', 'b'], heat: 20, startedWeek: 1 };
  const draft: Show = {
    id: 's',
    name: 'Show',
    week: 3,
    promotionId: promotion.id,
    segments: [
      makeAngle(['c']),
      { id: 'm', type: 'Match', participantIds: ['a', 'b'], winnerId: 'b', titleId: 't', durationMinutes: 10, roadAgentNotes: [] },
    ],
  };

  const out = playShow(
    { draft, wrestlers, promotion, contracts, chemistry: [], titles: [title], feuds: [feud] },
    noVariance,
  );

  it('rates the show and applies every step: titles, feud heat, progression, money', () => {
    expect(out.show.overallRating).toBeGreaterThan(0);
    expect(out.show.segments.every((s) => s.rating !== undefined)).toBe(true);
    // Titlu: b îl câștigă de la a.
    expect(out.titles[0]?.holderIds).toEqual(['b']);
    // Feud: meciul între rivali schimbă heat-ul doar dacă nota e >= 60 sau < 40; feud-ul e în rezultat.
    expect(out.feuds).toHaveLength(1);
    // Progresie: câștigătorul primește momentum.
    expect(out.changes.b?.momentum).toBe(5);
    expect(out.wrestlers.find((w) => w.id === 'b')?.momentum).toBe(55);
    // Bani: venitul intră, salariile sunt trecute ca expenses.
    expect(out.show.revenue).toBeGreaterThan(0);
    expect(out.show.expenses).toBe(Math.round((1300 * 12) / 52) * 3);
    const f = out.show.finance;
    expect(out.promotion.money).toBe(promotion.money + (out.show.revenue ?? 0) - (f?.production ?? 0) - (f?.venueRent ?? 0));
  });

  it('does not mutate its input', () => {
    expect(title.holderIds).toEqual(['a']);
    expect(wrestlers.find((w) => w.id === 'b')?.momentum).toBe(50);
    expect(draft.segments[1]?.rating).toBeUndefined();
  });
});
