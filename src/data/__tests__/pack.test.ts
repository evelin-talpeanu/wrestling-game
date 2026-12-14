import { describe, expect, it } from 'vitest';
import { createInitialGameData } from '@/store/gameStore';
import { packErrors, packFromGame, parsePack, seedPack } from '../pack';
import { blankTitle, blankWrestler, nextId, removePromotion, removeWrestler, setContract, setHolders } from '../packEdit';

describe('data packs (Faza 21)', () => {
  it('the default pack is valid and round-trips through JSON', () => {
    const pack = seedPack();
    expect(packErrors(pack)).toEqual([]);
    expect(parsePack(JSON.parse(JSON.stringify(pack)))).toEqual(pack);
  });

  it('rejects files that are not packs', () => {
    expect(() => parsePack({ format: 'something-else' })).toThrow(/Not a data pack/);
    expect(() => parsePack({ ...seedPack(), version: 99 })).toThrow(/version/);
    expect(() => parsePack({ ...seedPack(), wrestlers: [{ id: 'x' }] })).toThrow(/wrestlers/);
  });

  it('finds broken links, duplicates and bad values', () => {
    const pack = seedPack();
    const w = pack.wrestlers[0];
    const title = pack.titles.find((t) => t.tier !== 'Tag');
    if (!w || !title) throw new Error('seed');
    const broken = {
      ...pack,
      startDate: '1980-01-01',
      playerPromotionId: 'nope',
      wrestlers: [...pack.wrestlers, { ...w }],
      contracts: [...pack.contracts, { id: 'c-x', wrestlerId: 'ghost', promotionId: 'p-x', type: 'Exclusive' as const, wagePerMonth: 1, expiresWeek: 0 }],
      titles: [...pack.titles, { ...blankTitle('t-x', pack.playerPromotionId), holderIds: ['ghost'] }],
    };
    const errors = packErrors(broken);
    expect(errors).toContain('Start date must be a date YYYY-MM-DD from 1990-01-01 on.');
    expect(errors).toContain('The player promotion must be one of the promotions.');
    expect(errors).toContain(`Duplicate wrestler id "${w.id}".`);
    expect(errors.some((e) => e.includes('wrestler who is not in the pack'))).toBe(true);
    expect(errors.some((e) => e.includes('no contract with the title'))).toBe(true);
    expect(packErrors({ ...pack, promotions: pack.promotions.map((p) => ({ ...p, product: { inRingWeight: 0.9, popularityWeight: 0.9 } })) }).length).toBeGreaterThan(0);
  });

  it('editing keeps the pack consistent', () => {
    const pack = seedPack();
    const champion = pack.titles.find((t) => t.tier !== 'Tag' && t.holderIds.length === 1);
    const holder = champion?.holderIds[0];
    if (!champion || holder === undefined) throw new Error('seed');
    // Un campion trimis la altă promoție lasă titlul vacant.
    const other = pack.promotions.find((p) => p.id !== champion.promotionId);
    if (!other) throw new Error('seed');
    const moved = setContract(pack, holder, { promotionId: other.id, type: 'Exclusive', wagePerMonth: 1000, expiresWeek: 10 });
    expect(moved.titles.find((t) => t.id === champion.id)?.holderIds).toEqual([]);
    expect(moved.contracts.filter((c) => c.wrestlerId === holder)).toHaveLength(1);
    expect(packErrors(moved)).toEqual([]);

    const removed = removeWrestler(pack, holder);
    expect(removed.wrestlers.some((w) => w.id === holder)).toBe(false);
    expect(removed.contracts.some((c) => c.wrestlerId === holder)).toBe(false);
    expect(packErrors(removed)).toEqual([]);

    const noAi = removePromotion(pack, other.id);
    expect(noAi.promotions.some((p) => p.id === other.id)).toBe(false);
    expect(packErrors(noAi)).toEqual([]);
    expect(removePromotion(pack, pack.playerPromotionId)).toBe(pack);

    const id = nextId('w-custom', ['w-custom-1']);
    expect(id).toBe('w-custom-2');
    const added = { ...pack, wrestlers: [...pack.wrestlers, blankWrestler(id)] };
    expect(packErrors(added)).toEqual([]);
    expect(setHolders(champion, ['a']).history).toEqual([{ holderIds: ['a'], wonWeek: 0, defenses: 0 }]);
  });

  it('a new game starts from a pack, and the current game can become a pack', () => {
    const pack = { ...seedPack(), id: 'mine', name: 'Mine', startDate: '2030-03-04' };
    const w = pack.wrestlers[0];
    if (!w) throw new Error('seed');
    pack.wrestlers = pack.wrestlers.map((x) => (x.id === w.id ? { ...x, name: 'Renamed' } : x));
    const game = createInitialGameData(1, undefined, pack);
    expect(game.wrestlers.find((x) => x.id === w.id)?.name).toBe('Renamed');
    expect(game.playerPromotionId).toBe(pack.playerPromotionId);

    const back = packFromGame(game, 'again', 'Again');
    expect(back.startDate).toBe('2030-03-04');
    expect(packErrors(back)).toEqual([]);
    // Contractele revin relative la start.
    expect(back.contracts.map((c) => c.expiresWeek).toSorted()).toEqual(pack.contracts.map((c) => c.expiresWeek).toSorted());
  });
});
