import { describe, expect, it } from 'vitest';
import {
  PLAYER_PROMOTION_ID,
  seedChemistry,
  seedContracts,
  seedPromotions,
  seedTagTeams,
  seedTitles,
  seedWrestlers,
  seedStaff,
} from '@/data';
import type { GameData } from '@/types/save';
import { MIGRATIONS, parseSaveGame, SAVE_VERSION, serializeGame } from '../saveGame';

function sampleData(): GameData {
  return {
    rngState: 2026,
    startWeek: 6,
    staff: [],
    schools: [],
    relationships: [],
    companyRelations: {},
    loans: [],
    currentDay: 47, // Friday, Week 7
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: structuredClone(seedWrestlers),
    promotions: structuredClone(seedPromotions),
    chemistry: structuredClone(seedChemistry),
    contracts: structuredClone(seedContracts),
    titles: structuredClone(seedTitles),
    tagTeams: structuredClone(seedTagTeams),
    stables: [
      { id: 's1', name: 'The Syndicate', promotionId: PLAYER_PROMOTION_ID, memberIds: ['w-gideon-thorne', 'w-lazlo-grimm'] },
    ],
    feuds: [
      {
        id: 'f1',
        promotionId: PLAYER_PROMOTION_ID,
        wrestlerIds: ['w-dante-moreau', 'w-silas-crowe'],
        heat: 45,
        startedWeek: 3,
        allies: [['w-rook-halvorsen'], []],
      },
    ],
    negotiationLocks: { 'w-gideon-thorne': 9 },
    booking: {
      showName: 'Week 7 Show',
      segments: [
        { id: 'x', type: 'Match', participantIds: ['w-dante-moreau'], durationMinutes: 12, roadAgentNotes: ['AllOut'] },
      ],
    },
    showHistory: [
      {
        id: 's1',
        name: 'Week 6 Show',
        week: 6,
        promotionId: PLAYER_PROMOTION_ID,
        overallRating: 71,
        revenue: 8050,
        expenses: 7700,
        segments: [
          {
            id: 'seg',
            type: 'Match',
            participantIds: ['w-dante-moreau', 'w-silas-crowe'],
            winnerId: 'w-dante-moreau',
            durationMinutes: 15,
            roadAgentNotes: ['CleanFinish'],
            rating: 80,
            notes: ['Great chemistry!'],
          },
        ],
      },
    ],
    worldShows: [
      {
        id: 'p-undertow-pro-w6',
        name: 'UP Week 6',
        week: 6,
        promotionId: 'p-undertow-pro',
        overallRating: 66,
        revenue: 6700,
        expenses: 3000,
        segments: [
          {
            id: 'p-undertow-pro-w6-main',
            type: 'Match',
            participantIds: ['w-ansel-krieger', 'w-mara-quinlan'],
            winnerId: 'w-mara-quinlan',
            durationMinutes: 18,
            roadAgentNotes: ['CleanFinish'],
            rating: 70,
            notes: [],
          },
        ],
      },
    ],
    worldNews: [
      { week: 6, promotionId: 'p-undertow-pro', wrestlerId: 'w-silvio-brandt', kind: 'left' },
      { week: 7, promotionId: 'p-undertow-pro', wrestlerId: 'w-juno-hartley', kind: 'signed', wagePerMonth: 2300 },
    ],
    lastShowChanges: { 'w-dante-moreau': { popularity: 2, momentum: 5, fatigue: 12 } },
  };
}

/** O salvare dinainte de lumea AI: fără worldShows, fără wrestlerii și contractele AI. */
function preWorldData(): Record<string, unknown> {
  const data = sampleData();
  const aiIds = new Set(
    seedContracts.filter((c) => c.promotionId !== PLAYER_PROMOTION_ID).map((c) => c.wrestlerId),
  );
  const old: Record<string, unknown> = {
    ...data,
    wrestlers: data.wrestlers.filter((w) => !aiIds.has(w.id)),
    contracts: data.contracts.filter((c) => !aiIds.has(c.wrestlerId)),
  };
  delete old.worldShows;
  delete old.worldNews;
  return old;
}

describe('save game', () => {
  it('round-trips through JSON', () => {
    const data = sampleData();
    expect(parseSaveGame(serializeGame(data))).toEqual(data);
  });

  it('keeps an empty duration (NaN) in the booking card', () => {
    const data = sampleData();
    const seg = data.booking.segments[0];
    if (!seg) throw new Error('missing segment');
    seg.durationMinutes = Number.NaN;
    const loaded = parseSaveGame(serializeGame(data));
    expect(loaded.booking.segments[0]?.durationMinutes).toBeNaN();
  });

  it('rejects invalid JSON', () => {
    expect(() => parseSaveGame('not json')).toThrow(/not a JSON/);
  });

  it('rejects other versions', () => {
    const file = JSON.parse(serializeGame(sampleData())) as { version: number };
    file.version = SAVE_VERSION + 1;
    expect(() => parseSaveGame(JSON.stringify(file))).toThrow(/Unsupported save version/);
  });

  it('migrates a v1 save (weeks) to the Monday of that week', () => {
    const data: Record<string, unknown> = { ...sampleData(), currentWeek: 7 };
    delete data.currentDay;
    const v1 = JSON.stringify({ version: 1, savedAt: '2026-12-10T00:00:00.000Z', data });
    expect(parseSaveGame(v1).currentDay).toBe(43);
  });

  it('gives a v2 save (no titles) the starting titles', () => {
    const data: Record<string, unknown> = { ...sampleData() };
    delete data.titles;
    delete data.feuds;
    delete data.negotiationLocks;
    const v2 = JSON.stringify({ version: 2, savedAt: '2026-12-10T00:00:00.000Z', data });
    expect(parseSaveGame(v2).titles).toEqual(seedTitles);
  });

  it('has a migration step for every older version', () => {
    for (let v = 1; v < SAVE_VERSION; v++) expect(MIGRATIONS[v], `v${v}`).toBeTypeOf('function');
  });

  it('each migration step only adds what its version introduced', () => {
    const base = { playerPromotionId: 'p', promotions: [], contracts: [], wrestlers: [], chemistry: [] };
    expect(MIGRATIONS[1]?.({ ...base, currentWeek: 3 })).toEqual({ ...base, currentDay: 15 });
    expect(() => MIGRATIONS[1]?.({ ...base, currentWeek: 0 })).toThrow(/currentWeek/);
    expect(MIGRATIONS[3]?.(base)).toEqual({ ...base, feuds: [] });
    expect(MIGRATIONS[4]?.(base)).toEqual({ ...base, negotiationLocks: {} });
    expect(MIGRATIONS[6]?.(base)).toEqual({ ...base, worldNews: [] });
    expect(MIGRATIONS[7]?.(base)).toEqual(base);
    const v11 = MIGRATIONS[10]?.(base);
    expect(Number.isInteger(v11?.rngState)).toBe(true);
    // Pașii cu date din seed adaugă doar pentru promoțiile existente (aici: niciuna).
    expect(MIGRATIONS[9]?.(base)?.tagTeams).toEqual([]);
    // v12: `teams` devine `sides` în card, istoric și show-urile AI; segmentele fără echipe rămân la fel.
    const tagSeg = { id: 't', teams: [['a', 'b'], ['c', 'd']] };
    const single = { id: 's' };
    const v12 = MIGRATIONS[11]?.({
      ...base,
      booking: { showName: 'X', segments: [tagSeg, single] },
      showHistory: [{ id: 'h', segments: [tagSeg] }],
      worldShows: [{ id: 'w', segments: [tagSeg] }],
    });
    const renamed = { id: 't', sides: [['a', 'b'], ['c', 'd']] };
    expect(v12?.booking).toEqual({ showName: 'X', segments: [renamed, single] });
    expect(v12?.showHistory).toEqual([{ id: 'h', segments: [renamed] }]);
    expect(v12?.worldShows).toEqual([{ id: 'w', segments: [renamed] }]);
    // v13: toți wrestlerii pornesc fără uzură.
    expect(MIGRATIONS[12]?.({ ...base, wrestlers: [{ id: 'a' }, { id: 'b', wear: 9 }] })?.wrestlers).toEqual([
      { id: 'a', wear: 0 },
      { id: 'b', wear: 0 },
    ]);
    // v14: facțiuni goale și gimmick-ul implicit.
    const v14 = MIGRATIONS[13]?.({ ...base, wrestlers: [{ id: 'a' }] });
    expect(v14?.stables).toEqual([]);
    expect(v14?.wrestlers).toEqual([{ id: 'a', gimmick: { name: 'Original', rating: 50, sinceWeek: 0 } }]);
  });

  it('a v14 save gets holderIds, tiers and the seed tag titles', () => {
    const data = sampleData();
    const old = data.titles
      .filter((t) => t.tier !== 'Tag')
      .map(({ tier: _tier, holderIds, history, ...t }) => ({
        ...t,
        ...(holderIds[0] ? { holderId: holderIds[0] } : {}),
        history: history.map(({ holderIds: ids, ...r }) => ({ ...r, wrestlerId: ids[0] })),
      }));
    const loaded = parseSaveGame(JSON.stringify({ version: 14, savedAt: '2026-12-14T00:00:00.000Z', data: { ...data, titles: old } }));
    const world = loaded.titles.find((t) => t.id === 't-chw-world');
    expect(world).toMatchObject({ tier: 'World', holderIds: ['w-silas-crowe'] });
    expect(world?.history[0]?.holderIds).toEqual(['w-silas-crowe']);
    expect(loaded.titles.find((t) => t.id === 't-chw-harbor')?.tier).toBe('Secondary');
    expect(loaded.titles.find((t) => t.id === 't-chw-tag')).toMatchObject({ tier: 'Tag', holderIds: ['w-lazlo-grimm', 'w-hank-dorsey'] });
  });

  it('keeps the RNG state; a v10 save gets a valid random one; a bad state is rejected', () => {
    expect(parseSaveGame(serializeGame(sampleData())).rngState).toBe(2026);
    const { rngState: _gone, ...old } = sampleData();
    const loaded = parseSaveGame(JSON.stringify({ version: 10, savedAt: '2026-12-10T00:00:00.000Z', data: old }));
    expect(Number.isInteger(loaded.rngState)).toBe(true);
    expect(loaded.rngState).toBeGreaterThanOrEqual(0);
    const bad = JSON.stringify({ version: SAVE_VERSION, savedAt: '2026-12-10T00:00:00.000Z', data: { ...sampleData(), rngState: -5 } });
    expect(() => parseSaveGame(bad)).toThrow(/rngState/);
  });

  it('keeps tag match teams through save/load', () => {
    const data = sampleData();
    data.booking.segments = [
      {
        id: 'tag',
        type: 'Match',
        participantIds: ['w-nova-sinclair', 'w-felix-duarte', 'w-lazlo-grimm', 'w-hank-dorsey'],
        sides: [
          ['w-nova-sinclair', 'w-felix-duarte'],
          ['w-lazlo-grimm', 'w-hank-dorsey'],
        ],
        winnerId: 'w-felix-duarte',
        durationMinutes: 10,
        roadAgentNotes: [],
      },
    ];
    const loaded = parseSaveGame(serializeGame(data));
    expect(loaded.booking.segments[0]?.sides).toEqual(data.booking.segments[0]?.sides);
    expect(loaded.tagTeams).toEqual(seedTagTeams);
  });

  it('gives a v9 save the seed tag teams and their missing chemistry, keeping existing chemistry', () => {
    const data = sampleData();
    const oldChemistry = data.chemistry.filter((c) => c.wrestlerAId !== 'w-big-otto');
    const first = oldChemistry[0];
    if (!first) throw new Error('missing chemistry');
    first.modifier = 2; // schimbat: nu trebuie dublat sau suprascris
    const { tagTeams: _none, ...old } = { ...data, chemistry: oldChemistry };
    const loaded = parseSaveGame(JSON.stringify({ version: 9, savedAt: '2026-12-10T00:00:00.000Z', data: old }));
    expect(loaded.tagTeams).toEqual(seedTagTeams);
    expect(loaded.chemistry).toHaveLength(seedChemistry.length);
    expect(loaded.chemistry[0]?.modifier).toBe(2);
    expect(loaded.chemistry.some((c) => c.wrestlerAId === 'w-big-otto' && c.type === 'TagTeam')).toBe(true);
  });

  it('gives a v8 save the secondary AI titles and keeps the titles it already has', () => {
    const data = sampleData();
    const apex = data.titles.find((t) => t.id === 't-ase-universal');
    if (!apex) throw new Error('missing title');
    apex.prestige = 90; // schimbat în joc: nu trebuie suprascris
    const old = { ...data, titles: data.titles.filter((t) => t.id !== 't-ase-crown' && t.id !== 't-up-tide') };
    const loaded = parseSaveGame(JSON.stringify({ version: 8, savedAt: '2026-12-10T00:00:00.000Z', data: old }));
    expect(loaded.titles.find((t) => t.id === 't-ase-crown')?.holderIds).toEqual(['w-dex-monroe']);
    expect(loaded.titles.find((t) => t.id === 't-up-tide')?.holderIds).toEqual(['w-ren-takeda']);
    expect(loaded.titles.find((t) => t.id === 't-ase-universal')?.prestige).toBe(90);
    expect(loaded.titles).toHaveLength(seedTitles.length);
  });

  it('gives a v7 save the AI titles; a champion who is no longer there leaves it vacant', () => {
    const data = sampleData();
    const old = {
      ...data,
      titles: data.titles.filter((t) => t.promotionId === PLAYER_PROMOTION_ID),
      // Titan Cross nu mai are contract la Apex.
      contracts: data.contracts.filter((c) => c.wrestlerId !== 'w-titan-cross'),
    };
    const loaded = parseSaveGame(JSON.stringify({ version: 7, savedAt: '2026-12-10T00:00:00.000Z', data: old }));
    expect(loaded.titles.map((t) => t.id).toSorted()).toEqual(seedTitles.map((t) => t.id).toSorted());
    const apex = loaded.titles.find((t) => t.id === 't-ase-universal');
    expect(apex?.holderIds).toEqual([]);
    expect(apex?.history).toEqual([]);
    expect(loaded.titles.find((t) => t.id === 't-up-championship')?.holderIds).toEqual(['w-ansel-krieger']);
  });

  it('gives a v6 save (no AI news) an empty news list, and rejects a bad news entry', () => {
    const file = JSON.parse(serializeGame(sampleData())) as { version: number; data: Record<string, unknown> };
    delete file.data.worldNews;
    expect(parseSaveGame(JSON.stringify({ ...file, version: 6 })).worldNews).toEqual([]);

    const bad = JSON.parse(serializeGame(sampleData())) as { data: Record<string, unknown> };
    bad.data.worldNews = [{ week: 3, promotionId: 'p', wrestlerId: 'w', kind: 'fired' }];
    expect(() => parseSaveGame(JSON.stringify(bad))).toThrow(/worldNews\[0\]/);
  });

  it('gives a v5 save the AI world: missing seed wrestlers, AI contracts from the current week', () => {
    const v5 = JSON.stringify({ version: 5, savedAt: '2026-12-10T00:00:00.000Z', data: preWorldData() });
    const loaded = parseSaveGame(v5);
    expect(loaded.worldShows).toEqual([]);
    expect(loaded.wrestlers.map((w) => w.id).toSorted()).toEqual(seedWrestlers.map((w) => w.id).toSorted());
    // Saved on Friday, Week 7: a seed contract that ended in week 26 now ends in week 32.
    const otto = loaded.contracts.find((c) => c.wrestlerId === 'w-big-otto');
    expect(otto).toMatchObject({ promotionId: 'p-apex-spectacle', expiresWeek: 32 });
    expect(loaded.contracts.filter((c) => c.promotionId !== PLAYER_PROMOTION_ID)).toHaveLength(
      seedContracts.filter((c) => c.promotionId !== PLAYER_PROMOTION_ID).length,
    );
  });

  it('does not give the player new contracts, and keeps wrestlers that are already in the save', () => {
    const old = preWorldData();
    const v5 = JSON.stringify({ version: 5, savedAt: '2026-12-10T00:00:00.000Z', data: old });
    const loaded = parseSaveGame(v5);
    expect(loaded.contracts.filter((c) => c.promotionId === PLAYER_PROMOTION_ID)).toEqual(
      (old.contracts as GameData['contracts']).filter((c) => c.promotionId === PLAYER_PROMOTION_ID),
    );
    expect(loaded.wrestlers.slice(0, (old.wrestlers as unknown[]).length)).toEqual(old.wrestlers);
  });

  it('gives a v4 save (no negotiations) an empty lock list', () => {
    const data: Record<string, unknown> = { ...sampleData() };
    delete data.negotiationLocks;
    const v4 = JSON.stringify({ version: 4, savedAt: '2026-12-10T00:00:00.000Z', data });
    expect(parseSaveGame(v4).negotiationLocks).toEqual({});
  });

  it('gives a v3 save (no feuds) an empty feud list', () => {
    const data: Record<string, unknown> = { ...sampleData() };
    delete data.feuds;
    delete data.negotiationLocks;
    const v3 = JSON.stringify({ version: 3, savedAt: '2026-12-10T00:00:00.000Z', data });
    expect(parseSaveGame(v3).feuds).toEqual([]);
  });

  it('keeps a title change and the segment titleId through save/load', () => {
    const data = sampleData();
    const seg = data.booking.segments[0];
    if (!seg) throw new Error('missing segment');
    seg.titleId = 't-chw-world';
    data.titles = data.titles.map((t) =>
      t.id === 't-chw-world'
        ? {
            ...t,
            holderIds: ['w-dante-moreau'],
            history: [
              { holderIds: ['w-silas-crowe'], wonWeek: 0, lostWeek: 6, defenses: 3 },
              { holderIds: ['w-dante-moreau'], wonWeek: 6, defenses: 0 },
            ],
          }
        : t,
    );
    expect(parseSaveGame(serializeGame(data))).toEqual(data);
  });

  it('rejects a v2 save without currentDay', () => {
    const file = JSON.parse(serializeGame(sampleData())) as { data: Record<string, unknown> };
    delete file.data.currentDay;
    expect(() => parseSaveGame(JSON.stringify(file))).toThrow(/currentDay/);
  });

  it('rejects corrupted wrestler data', () => {
    const data = sampleData();
    const w = data.wrestlers[0];
    if (!w) throw new Error('missing wrestler');
    w.popularity = 500;
    expect(() => parseSaveGame(serializeGame(data))).toThrow(/popularity/);
  });

  it('rejects a save whose player promotion is missing', () => {
    expect(() => parseSaveGame(serializeGame({ ...sampleData(), playerPromotionId: 'nope' }))).toThrow(/player promotion/);
  });
});

describe('staff in saves', () => {
  it('gives a save without staff the seed staff, freeing those of missing promotions', () => {
    const file = JSON.parse(serializeGame(sampleData())) as { version: number; data: Record<string, unknown> };
    delete file.data.staff;
    file.data.promotions = (file.data.promotions as { id: string }[]).filter((p) => p.id !== 'p-apex-next');
    const loaded = parseSaveGame(JSON.stringify(file));
    expect(loaded.staff).toHaveLength(seedStaff.length);
    expect(loaded.staff?.find((s) => s.id === 's-rico-vance')?.promotionId).toBeUndefined();
    expect(loaded.staff?.find((s) => s.id === 's-ruth-calder')?.promotionId).toBe(PLAYER_PROMOTION_ID);
  });
});

describe('schools in saves', () => {
  it('keeps the school of a graduation news item and the first refusal', () => {
    const data = { ...sampleData(), firstRefusal: { 'w-x': { promotionId: PLAYER_PROMOTION_ID, untilWeek: 9 } } };
    data.worldNews = [{ week: 3, promotionId: '', wrestlerId: 'w-x', kind: 'graduated', schoolId: 'sch-harborline' }];
    const loaded = parseSaveGame(serializeGame(data));
    expect(loaded.worldNews[0]?.schoolId).toBe('sch-harborline');
    expect(loaded.firstRefusal).toEqual({ 'w-x': { promotionId: PLAYER_PROMOTION_ID, untilWeek: 9 } });
  });
});
