import {
  parseChemistry,
  parseContract,
  parseList,
  parsePromotion,
  parseSegment,
  parseShow,
  parseWrestler,
} from '@/data/parse';
import type { StatChanges } from '@/types/progression';
import type { GameData, SaveFile } from '@/types/save';

export const SAVE_VERSION = 1;
export const SAVE_STORAGE_KEY = 'wrestling-game-save';

export function serializeGame(data: GameData, now: Date = new Date()): string {
  const file: SaveFile = { version: SAVE_VERSION, savedAt: now.toISOString(), data };
  return JSON.stringify(file);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseChanges(raw: unknown): StatChanges {
  if (raw === undefined) return {};
  if (!isObject(raw)) throw new Error('Invalid save: lastShowChanges must be an object');
  const result: StatChanges = {};
  for (const [id, value] of Object.entries(raw)) {
    if (
      !isObject(value) ||
      typeof value.popularity !== 'number' ||
      typeof value.momentum !== 'number' ||
      typeof value.fatigue !== 'number'
    ) {
      throw new Error(`Invalid save: lastShowChanges.${id}`);
    }
    result[id] = { popularity: value.popularity, momentum: value.momentum, fatigue: value.fatigue };
  }
  return result;
}

/**
 * Citește și validează un fișier de salvare (JSON).
 * Aruncă o eroare descriptivă dacă fișierul nu e valid sau versiunea nu e suportată.
 */
export function parseSaveGame(json: string): GameData {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('Invalid save: not a JSON file');
  }
  if (!isObject(raw)) throw new Error('Invalid save: expected an object');
  if (raw.version !== SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${String(raw.version)} (expected ${SAVE_VERSION})`);
  }
  const d = raw.data;
  if (!isObject(d)) throw new Error('Invalid save: missing data');

  const currentWeek = d.currentWeek;
  if (typeof currentWeek !== 'number' || !Number.isInteger(currentWeek) || currentWeek < 1) {
    throw new Error('Invalid save: currentWeek');
  }
  const playerPromotionId = d.playerPromotionId;
  if (typeof playerPromotionId !== 'string') throw new Error('Invalid save: playerPromotionId');

  const booking = d.booking;
  if (!isObject(booking) || typeof booking.showName !== 'string') throw new Error('Invalid save: booking');

  const data: GameData = {
    currentWeek,
    playerPromotionId,
    wrestlers: parseList(d.wrestlers, parseWrestler, 'wrestlers'),
    promotions: parseList(d.promotions, parsePromotion, 'promotions'),
    chemistry: parseList(d.chemistry, parseChemistry, 'chemistry'),
    contracts: parseList(d.contracts, parseContract, 'contracts'),
    booking: { showName: booking.showName, segments: parseList(booking.segments, parseSegment, 'booking.segments') },
    showHistory: parseList(d.showHistory, parseShow, 'showHistory'),
    lastShowChanges: parseChanges(d.lastShowChanges),
  };

  if (!data.promotions.some((p) => p.id === data.playerPromotionId)) {
    throw new Error('Invalid save: player promotion not found');
  }
  return data;
}
