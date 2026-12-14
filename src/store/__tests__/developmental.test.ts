import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialGameData, useGameStore } from '../gameStore';

const CHILD = 'p-chw-proving-ground';

describe('developmental in the store', () => {
  beforeEach(() => useGameStore.setState(createInitialGameData(7)));

  it('sends a champion down (title vacated) and calls up the developmental champion (title vacated)', () => {
    const s = useGameStore.getState();
    const title = s.titles.find((t) => t.promotionId === s.playerPromotionId && t.holderIds.length === 1);
    const champ = title?.holderIds[0];
    if (!title || champ === undefined) throw new Error('seed');

    expect(useGameStore.getState().moveDevelopmental(champ, CHILD)).toBeNull();
    let now = useGameStore.getState();
    expect(now.contracts.find((c) => c.wrestlerId === champ)?.promotionId).toBe(CHILD);
    expect(now.titles.find((t) => t.id === title.id)?.holderIds).toEqual([]);
    expect(now.worldNews.at(-1)).toMatchObject({ kind: 'sentDown', wrestlerId: champ });

    const devTitle = now.titles.find((t) => t.promotionId === CHILD);
    const devChamp = devTitle?.holderIds[0];
    if (!devTitle || devChamp === undefined) throw new Error('seed');
    expect(useGameStore.getState().moveDevelopmental(devChamp, now.playerPromotionId)).toBeNull();
    now = useGameStore.getState();
    expect(now.contracts.find((c) => c.wrestlerId === devChamp)?.promotionId).toBe(now.playerPromotionId);
    expect(now.titles.find((t) => t.id === devTitle.id)?.holderIds).toEqual([]);

    // Un wrestler al altei promoții nu se poate muta.
    const other = now.contracts.find((c) => c.promotionId === 'p-apex-spectacle');
    expect(useGameStore.getState().moveDevelopmental(other?.wrestlerId ?? '', CHILD)).not.toBeNull();
  });

  it('a week later the child has run a show and its money went to the parent', () => {
    for (let i = 0; i < 7; i++) useGameStore.getState().advanceDay();
    const s = useGameStore.getState();
    expect(s.worldShows.some((x) => x.promotionId === CHILD)).toBe(true);
    expect(s.promotions.find((p) => p.id === CHILD)?.money).toBe(0);
    expect(s.ledger?.some((e) => e.category === 'Developmental')).toBe(true);
  });
});
