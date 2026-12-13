import { describe, expect, it } from 'vitest';
import {
  PLAYER_PROMOTION_ID,
  seedChemistry,
  seedContracts,
  seedPromotions,
  seedTitles,
  seedWrestlers,
} from '@/data';
import type { GameData } from '@/types/save';
import { parseSaveGame, SAVE_VERSION, serializeGame } from '../saveGame';

function sampleData(): GameData {
  return {
    currentDay: 47, // Friday, Week 7
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: structuredClone(seedWrestlers),
    promotions: structuredClone(seedPromotions),
    chemistry: structuredClone(seedChemistry),
    contracts: structuredClone(seedContracts),
    titles: structuredClone(seedTitles),
    feuds: [
      {
        id: 'f1',
        promotionId: PLAYER_PROMOTION_ID,
        wrestlerIds: ['w-dante-moreau', 'w-silas-crowe'],
        heat: 45,
        startedWeek: 3,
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
    lastShowChanges: { 'w-dante-moreau': { popularity: 2, momentum: 5, fatigue: 12 } },
  };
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
            holderId: 'w-dante-moreau',
            history: [
              { wrestlerId: 'w-silas-crowe', wonWeek: 0, lostWeek: 6, defenses: 3 },
              { wrestlerId: 'w-dante-moreau', wonWeek: 6, defenses: 0 },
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
