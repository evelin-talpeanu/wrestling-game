import { describe, expect, it } from 'vitest';
import { PLAYER_PROMOTION_ID, seedChemistry, seedContracts, seedPromotions, seedWrestlers } from '@/data';
import type { GameData } from '@/types/save';
import { parseSaveGame, SAVE_VERSION, serializeGame } from '../saveGame';

function sampleData(): GameData {
  return {
    currentWeek: 7,
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: structuredClone(seedWrestlers),
    promotions: structuredClone(seedPromotions),
    chemistry: structuredClone(seedChemistry),
    contracts: structuredClone(seedContracts),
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
