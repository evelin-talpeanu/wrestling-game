import { describe, expect, it } from 'vitest';
import type { Segment, Show } from '@/types/game';
import { copyCard, playShow, previewCard } from '../showPipeline';
import { makePromotion, makeWrestler } from './fixtures';

const match = (id: string, ids: string[], extra: Partial<Segment> = {}): Segment => ({
  id,
  type: 'Match',
  participantIds: ids,
  winnerId: ids[0],
  durationMinutes: 10,
  roadAgentNotes: ['CleanFinish'],
  ...extra,
});

describe('previewCard (Faza 20)', () => {
  const wrestlers = ['a', 'b', 'c', 'd'].map((id) => makeWrestler(id));
  const promotion = makePromotion(0.5);
  const draft: Show = { id: 'd', name: 'D', week: 1, promotionId: promotion.id, segments: [match('m1', ['a', 'b']), match('m2', ['c', 'd'])] };
  const base = { wrestlers, promotion, chemistry: [], titles: [], feuds: [] };

  it('rates valid segments with no luck and changes nothing', () => {
    const all = previewCard({ ...base, draft }, new Set(['m1', 'm2']));
    expect(Object.keys(all.segments)).toEqual(['m1', 'm2']);
    expect(all.overall).toBeDefined();
    // Fără hazard: același rezultat de fiecare dată și identic cu un show rulat cu rng 0.5.
    expect(previewCard({ ...base, draft }, new Set(['m1', 'm2']))).toEqual(all);
    const played = playShow({ ...base, draft, contracts: [] }, () => 0.5);
    expect(played.show.segments.map((s) => s.rating)).toEqual([all.segments.m1, all.segments.m2]);

    const partial = previewCard({ ...base, draft }, new Set(['m2']));
    expect(Object.keys(partial.segments)).toEqual(['m2']);
    expect(partial.overall).toBeUndefined();
    expect(previewCard({ ...base, draft }, new Set())).toEqual({ segments: {} });
  });
});

describe('copyCard (Faza 20)', () => {
  it('copies segments with fresh ids and no results, dropping unavailable wrestlers, titles and run-ins', () => {
    let n = 0;
    const old: Segment[] = [
      match('x', ['a', 'b'], { rating: 70, notes: ['n'], crowdHeat: 60, titleId: 'gone', runInId: 'z' }),
      match('y', ['a', 'c'], { titleId: 't', runInId: 'b' }),
    ];
    const copied = copyCard(old, new Set(['a', 'b']), new Set(['t']), () => `new${++n}`);
    expect(copied).toEqual([{ id: 'new1', type: 'Match', participantIds: ['a', 'b'], winnerId: 'a', durationMinutes: 10, roadAgentNotes: ['CleanFinish'] }]);
    const kept = copyCard(old, new Set(['a', 'b', 'c']), new Set(['t']), () => 'id');
    expect(kept[1]).toMatchObject({ titleId: 't', runInId: 'b' });
  });
});