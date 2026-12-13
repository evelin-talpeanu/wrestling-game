import {
  parseChemistry,
  parseContract,
  parseList,
  parsePromotion,
  parseSegment,
  parseFeud,
  parseShow,
  parseTagTeam,
  parseTitle,
  parseWrestler,
} from '@/data/parse';
import { seedChemistry, seedContracts, seedTagTeams, seedTitles, seedWrestlers } from '@/data';
import { firstDayOfWeek, weekOfDay } from '@/engine/calendar';
import type { Chemistry, Contract, Title, Wrestler } from '@/types/game';
import type { StatChanges } from '@/types/progression';
import type { GameData, SaveFile } from '@/types/save';
import type { WorldEvent, WorldEventKind } from '@/types/world';

export const SAVE_VERSION = 10;

/** Migrare la v10 (tag team-uri): adaugă chimiile din seed care lipsesc (aceeași pereche și același tip). */
export function addMissingSeedChemistry(chemistry: Chemistry[]): Chemistry[] {
  const key = (c: Chemistry) => [c.wrestlerAId, c.wrestlerBId].toSorted().join('|') + `|${c.type}`;
  const known = new Set(chemistry.map(key));
  return [...chemistry, ...structuredClone(seedChemistry.filter((c) => !known.has(key(c))))];
}

/**
 * Migrare la v8 (titluri AI) și v9 (titluri secundare AI): adaugă titlurile din seed care lipsesc,
 * pentru promoțiile existente.
 * Campionul din seed se păstrează doar dacă are contract cu promoția titlului; altfel titlul e vacant.
 */
export function addMissingSeedTitles(titles: Title[], contracts: readonly Contract[], promotionIds: ReadonlySet<string>): Title[] {
  const known = new Set(titles.map((t) => t.id));
  const added = seedTitles
    .filter((t) => !known.has(t.id) && promotionIds.has(t.promotionId))
    .map((t): Title => {
      const holderSigned =
        t.holderId !== undefined && contracts.some((c) => c.wrestlerId === t.holderId && c.promotionId === t.promotionId);
      if (holderSigned) return structuredClone(t);
      const { holderId: _gone, ...rest } = structuredClone(t);
      return { ...rest, history: [] };
    });
  return [...titles, ...added];
}

const WORLD_EVENT_KINDS: readonly WorldEventKind[] = ['signed', 'renewed', 'left'];

function parseWorldNews(raw: unknown): WorldEvent[] {
  if (!Array.isArray(raw)) throw new Error('Invalid save: worldNews must be an array');
  return raw.map((e: unknown, i) => {
    if (
      !isObject(e) ||
      typeof e.week !== 'number' ||
      !Number.isInteger(e.week) ||
      typeof e.promotionId !== 'string' ||
      typeof e.wrestlerId !== 'string' ||
      !WORLD_EVENT_KINDS.includes(e.kind as WorldEventKind) ||
      (e.wagePerMonth !== undefined && typeof e.wagePerMonth !== 'number')
    ) {
      throw new Error(`Invalid save: worldNews[${i}]`);
    }
    const event: WorldEvent = {
      week: e.week,
      promotionId: e.promotionId,
      wrestlerId: e.wrestlerId,
      kind: e.kind as WorldEventKind,
    };
    if (typeof e.wagePerMonth === 'number') event.wagePerMonth = e.wagePerMonth;
    return event;
  });
}

/**
 * Migrare la v6 (lumea AI): adaugă wrestlerii din seed care lipsesc din salvare,
 * plus contractele lor la promoțiile AI existente, decalate ca să înceapă din săptămâna curentă.
 */
export function addMissingSeedWorld(
  wrestlers: Wrestler[],
  contracts: Contract[],
  promotionIds: ReadonlySet<string>,
  playerPromotionId: string,
  currentWeek: number,
): { wrestlers: Wrestler[]; contracts: Contract[] } {
  const known = new Set(wrestlers.map((w) => w.id));
  const added = seedWrestlers.filter((w) => !known.has(w.id));
  const addedIds = new Set(added.map((w) => w.id));
  const newContracts = seedContracts
    .filter((c) => addedIds.has(c.wrestlerId) && c.promotionId !== playerPromotionId && promotionIds.has(c.promotionId))
    .map((c) => ({ ...c, expiresWeek: c.expiresWeek + currentWeek - 1 }));
  return {
    wrestlers: [...wrestlers, ...structuredClone(added)],
    contracts: [...contracts, ...structuredClone(newContracts)],
  };
}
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

function parseLocks(raw: unknown): Record<string, number> {
  if (raw === undefined) return {};
  if (!isObject(raw)) throw new Error('Invalid save: negotiationLocks must be an object');
  const result: Record<string, number> = {};
  for (const [id, week] of Object.entries(raw)) {
    if (typeof week !== 'number' || !Number.isInteger(week)) throw new Error(`Invalid save: negotiationLocks.${id}`);
    result[id] = week;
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
  const version = raw.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${String(raw.version)} (expected ${SAVE_VERSION})`);
  }
  const d = raw.data;
  if (!isObject(d)) throw new Error('Invalid save: missing data');

  // v1 număra săptămâni (currentWeek); v2 numără zile. Migrare: lunea săptămânii salvate.
  const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;
  let currentDay: number;
  if (version === 1) {
    if (!isPositiveInt(d.currentWeek)) throw new Error('Invalid save: currentWeek');
    currentDay = firstDayOfWeek(d.currentWeek);
  } else {
    if (!isPositiveInt(d.currentDay)) throw new Error('Invalid save: currentDay');
    currentDay = d.currentDay;
  }
  const playerPromotionId = d.playerPromotionId;
  if (typeof playerPromotionId !== 'string') throw new Error('Invalid save: playerPromotionId');

  const booking = d.booking;
  if (!isObject(booking) || typeof booking.showName !== 'string') throw new Error('Invalid save: booking');

  const data: GameData = {
    currentDay,
    playerPromotionId,
    wrestlers: parseList(d.wrestlers, parseWrestler, 'wrestlers'),
    promotions: parseList(d.promotions, parsePromotion, 'promotions'),
    chemistry: parseList(d.chemistry, parseChemistry, 'chemistry'),
    contracts: parseList(d.contracts, parseContract, 'contracts'),
    // v1/v2 nu aveau titluri: pornesc cu titlurile inițiale.
    titles: version < 3 ? structuredClone(seedTitles) : parseList(d.titles, parseTitle, 'titles'),
    // v1-v9 nu aveau tag team-uri (se adaugă la migrare).
    tagTeams: version < 10 ? [] : parseList(d.tagTeams, parseTagTeam, 'tagTeams'),
    // v1-v3 nu aveau feud-uri.
    feuds: version < 4 ? [] : parseList(d.feuds, parseFeud, 'feuds'),
    // v1-v4 nu aveau negocieri.
    negotiationLocks: version < 5 ? {} : parseLocks(d.negotiationLocks),
    booking: { showName: booking.showName, segments: parseList(booking.segments, parseSegment, 'booking.segments') },
    showHistory: parseList(d.showHistory, parseShow, 'showHistory'),
    // v1-v5 nu aveau lumea AI.
    worldShows: version < 6 ? [] : parseList(d.worldShows, parseShow, 'worldShows'),
    // v1-v6 nu aveau știri AI.
    worldNews: version < 7 ? [] : parseWorldNews(d.worldNews),
    lastShowChanges: parseChanges(d.lastShowChanges),
  };

  if (!data.promotions.some((p) => p.id === data.playerPromotionId)) {
    throw new Error('Invalid save: player promotion not found');
  }
  let migrated = data;
  const promotionIds = new Set(data.promotions.map((p) => p.id));
  if (version < 6) {
    const world = addMissingSeedWorld(
      data.wrestlers,
      data.contracts,
      promotionIds,
      data.playerPromotionId,
      weekOfDay(data.currentDay),
    );
    migrated = { ...migrated, ...world };
  }
  if (version < 9) {
    migrated = { ...migrated, titles: addMissingSeedTitles(migrated.titles, migrated.contracts, promotionIds) };
  }
  if (version < 10) {
    migrated = {
      ...migrated,
      tagTeams: structuredClone(seedTagTeams.filter((t) => promotionIds.has(t.promotionId))),
      chemistry: addMissingSeedChemistry(migrated.chemistry),
    };
  }
  return migrated;
}
