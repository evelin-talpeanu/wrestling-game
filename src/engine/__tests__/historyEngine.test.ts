import { describe, expect, it } from 'vitest';
import { parseHistory } from '@/data/parse';
import type { Contract, Feud, Segment, Show, Title } from '@/types/game';
import { archiveFeuds, archiveShows, crownLegends, emptyHistory, feudScore, HISTORY, legendScore, trackPeakHeat } from '../historyEngine';
import { makeWrestler } from './fixtures';

const match = (id: string, ids: string[], rating: number, extra: Partial<Segment> = {}): Segment => ({
  id,
  type: 'Match',
  participantIds: ids,
  winnerId: ids[0],
  durationMinutes: 10,
  roadAgentNotes: [],
  rating,
  ...extra,
});
const show = (id: string, week: number, rating: number, segments: Segment[], extra: Partial<Show> = {}): Show => ({
  id,
  name: `Show ${id}`,
  week,
  promotionId: 'p',
  segments,
  overallRating: rating,
  revenue: 1000,
  ...extra,
});

describe('history archive', () => {
  it('keeps the best shows and matches per promotion, skips house shows and duplicates', () => {
    const shows = Array.from({ length: 25 }, (_, i) => show(`s${i}`, i, i * 4, [match(`m${i}`, ['a', 'b'], i * 4)]));
    let h = archiveShows(emptyHistory(), [...shows, show('house', 1, 99, [], { type: 'House' })]);
    h = archiveShows(h, [shows[24] as Show]);
    expect(h.shows.length).toBeLessThanOrEqual(HISTORY.showsKept + HISTORY.crowdsKept);
    expect(h.shows.some((s) => s.id === 'house')).toBe(false);
    expect(h.shows.filter((s) => s.id === 's24')).toHaveLength(1);
    expect(h.matches[0]?.rating).toBe(96);
    expect(h.matches).toHaveLength(25);
  });

  it('archives a storyline when it ends, with its segments, peak heat and score', () => {
    const feud: Feud = { id: 'f', promotionId: 'p', wrestlerIds: ['a', 'b'], heat: 80, startedWeek: 1 };
    const peaked = trackPeakHeat([feud])[0] as Feud;
    expect(peaked.peakHeat).toBe(80);
    const ended: Feud = { ...peaked, heat: 0, endedWeek: 3 };
    const shows = [
      show('s1', 2, 60, [match('m1', ['a', 'b'], 70, { titleId: 't' }), match('m2', ['c', 'd'], 40)]),
      show('s2', 3, 60, [match('m3', ['a', 'b'], 80, { blowOff: true })]),
      show('late', 9, 60, [match('m4', ['a', 'b'], 10)]),
    ];
    const h = archiveFeuds(emptyHistory(), [peaked], [ended], shows);
    expect(h.feuds[0]).toMatchObject({ id: 'f', peakHeat: 80, segments: 2, avgRating: 75, blowOff: true, titleIds: ['t'] });
    expect(h.feuds[0]?.score).toBe(feudScore(80, 75, 2, true, 1));
    // O a doua trecere nu-l arhivează din nou.
    expect(archiveFeuds(h, [peaked], [ended], shows).feuds).toHaveLength(1);
  });

  it('crowns legends with enough merit and popularity, once', () => {
    const title: Title = {
      id: 't',
      name: 'T',
      promotionId: 'p',
      prestige: 60,
      tier: 'World',
      holderIds: [],
      history: [
        { holderIds: ['a'], wonWeek: 1, lostWeek: 200, defenses: 10 },
        { holderIds: ['a'], wonWeek: 210, lostWeek: 220, defenses: 1 },
      ],
    };
    expect(legendScore('a', 'p', [title], emptyHistory(), 250)).toBe(Math.round(2 * 10 + 209 * 0.5));
    const contracts: Contract[] = [
      { id: 'c', wrestlerId: 'a', promotionId: 'p', type: 'Exclusive', wagePerMonth: 1000, expiresWeek: 300 },
      { id: 'd', wrestlerId: 'b', promotionId: 'p', type: 'Exclusive', wagePerMonth: 1000, expiresWeek: 300 },
    ];
    const wrestlers = [makeWrestler('a', { popularity: 70 }), makeWrestler('b', { popularity: 90 })];
    const out = crownLegends(emptyHistory(), wrestlers, contracts, [title], 250);
    expect(out.crowned.map((l) => l.wrestlerId)).toEqual(['a']);
    expect(out.wrestlers[0]?.skills?.respect).toBe((wrestlers[0]?.skills?.respect ?? 50) + HISTORY.legendRespect);
    expect(crownLegends(out.history, out.wrestlers, contracts, [title], 260).crowned).toEqual([]);
    expect(parseHistory(JSON.parse(JSON.stringify(out.history)))).toEqual(out.history);
  });
});
