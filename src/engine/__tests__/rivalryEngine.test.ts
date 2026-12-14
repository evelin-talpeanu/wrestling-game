import { describe, expect, it } from 'vitest';
import type { Feud, Segment, Show } from '@/types/game';
import type { ArchivedFeud, Rivalry } from '@/types/history';
import { applyShowHeat } from '../feudEngine';
import { expectationHeat, reviveFeuds, rivalRespect, rivalryNews, rivalryOf, RIVALRY, updateRivalries } from '../rivalryEngine';
import { makeWrestler } from './fixtures';

const match = (ids: string[], rating: number, extra: Partial<Segment> = {}): Segment => ({
  id: `m-${ids.join('')}-${rating}`,
  type: 'Match',
  participantIds: ids,
  winnerId: ids[0],
  durationMinutes: 12,
  roadAgentNotes: [],
  rating,
  ...extra,
});
const show = (week: number, segments: Segment[]): Show => ({ id: `s${week}`, name: 'S', week, promotionId: 'p', segments, overallRating: 60 });
const recognized: Rivalry = {
  aId: 'a',
  bId: 'b',
  points: 40,
  matches: 6,
  ratingSum: 6 * 80,
  bestRating: 90,
  titleMatches: 2,
  firstWeek: 1,
  lastWeek: 20,
  recognizedWeek: 10,
};
const feud = (id: string, extra: Partial<Feud> = {}): Feud => ({ id, promotionId: 'p', wrestlerIds: ['a', 'b'], heat: 20, startedWeek: 100, ...extra });

describe('rivalries', () => {
  it('grow from good matches, titles and feuds, and get recognised', () => {
    const shows = [1, 2, 3, 4].map((w) => show(w, [match(['b', 'a'], 80, { titleId: 't' }), match(['c', 'd'], 40)]));
    const out = updateRivalries([], shows, [], 4);
    const r = rivalryOf(out.rivalries, 'a', 'b');
    expect(r).toMatchObject({ matches: 4, bestRating: 80, titleMatches: 4, points: 4 * (3 + 2) });
    expect(out.recognized).toHaveLength(1);
    // Un meci slab nu creează o rivalitate.
    expect(rivalryOf(out.rivalries, 'c', 'd')).toBeUndefined();
    // Într-un feud, punctele cresc ×1.5.
    const inFeud = updateRivalries([], [show(1, [match(['a', 'b'], 70)])], [feud('f', { startedWeek: 1 })], 1);
    expect(rivalryOf(inFeud.rivalries, 'a', 'b')?.points).toBe(3);
  });

  it('a revived rivalry starts hotter, fades with every revival and sets an expectation', () => {
    const fresh = feud('new');
    const out = reviveFeuds([], [fresh], [recognized], [], [], 100);
    expect(out.feuds[0]).toMatchObject({ heat: 40, expectation: 80 });
    expect(out.revivals[0]?.heatBonus).toBe(20);
    const again = reviveFeuds([], [feud('newer')], out.rivalries, [], [], 200);
    expect(again.revivals[0]?.heatBonus).toBe(10);
    // Prea devreme după ultimul feud: nicio reluare.
    const archived = [{ wrestlerIds: ['a', 'b'], endedWeek: 90 } as ArchivedFeud];
    expect(reviveFeuds([], [fresh], [recognized], archived, [], 100).revivals).toEqual([]);
    // Se urăsc acum: fără nostalgie.
    const hate = reviveFeuds([], [fresh], [recognized], [], [{ aId: 'b', bId: 'a', type: 'Personal', level: -2 }], 100);
    expect(hate.revivals[0]).toMatchObject({ refused: true, heatBonus: 0 });
    expect(rivalryNews([], out.revivals, 'p', 100)[0]).toMatchObject({ kind: 'revival', rating: 20, opponentIds: ['b'] });
  });

  it('expectations move heat both ways', () => {
    const revived = feud('f', { expectation: 80 });
    expect(expectationHeat(revived, match(['a', 'b'], 85)).change).toBe(RIVALRY.metBonus);
    expect(expectationHeat(revived, match(['a', 'b'], 65)).change).toBe(-RIVALRY.missedPenalty);
    expect(expectationHeat(revived, match(['a', 'b'], 75)).change).toBe(0);
    const heated = applyShowHeat(show(100, [match(['a', 'b'], 85)]), [revived], [makeWrestler('a'), makeWrestler('b')]);
    const plain = applyShowHeat(show(100, [match(['a', 'b'], 85)]), [feud('f')], [makeWrestler('a'), makeWrestler('b')]);
    expect((heated.feuds[0]?.heat ?? 0) - (plain.feuds[0]?.heat ?? 0)).toBe(RIVALRY.metBonus);
  });

  it('recognised rivals with good morale earn each other’s respect', () => {
    const wrestlers = [makeWrestler('a', { morale: 60 }), makeWrestler('b', { morale: 60 })];
    expect(rivalRespect([], [recognized], wrestlers)).toEqual([{ aId: 'a', bId: 'b', type: 'Personal', level: 1 }]);
    expect(rivalRespect([{ aId: 'a', bId: 'b', type: 'Personal', level: -1 }], [recognized], wrestlers)).toHaveLength(1);
  });
});
