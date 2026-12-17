import type { Pitch } from '@/types/pitch';
import {
  parseChemistry,
  parseContract,
  parseList,
  parsePromotion,
  parseSegment,
  parseFeud,
  parseShow,
  parseLedgerEntry,
  defaultGimmick,
  parseStable,
  parseStaffMember,
  parseSchool,
  parseHistory,
  parseRelationship,
  parseTagTeam,
  parseTitle,
  parseWrestler,
} from '@/data/parse';
import { seedChemistry, seedContracts, seedRelationships, seedSchools, seedStaff, seedTagTeams, seedTitles, seedWrestlers } from '@/data';
import { freeOrphans } from '@/engine/staffEngine';
import { cleanSchools } from '@/engine/schoolEngine';
import { COMPANIES } from '@/engine/balance';
import { cleanRelationships } from '@/engine/relationshipEngine';
import { firstDayOfWeek, weekOfDay } from '@/engine/calendar';
import { isRngState, randomSeed } from '@/engine/rng';
import { DEV_FOCUSES, VENUE_IDS, type DevFocus, type DevGain, type Chemistry, type Contract, type Title, type TitleTier, type VenueId, type Wrestler } from '@/types/game';
import { clampPrice } from '@/engine/economyEngine';
import type { StatChanges } from '@/types/progression';
import type { GameData, SaveFile } from '@/types/save';
import type { RivalOffer } from '@/types/contract';
import { INCIDENT_TYPES, WORLD_EVENT_KINDS, type IncidentType, type WorldEvent, type WorldEventKind } from '@/types/world';

export const SAVE_VERSION = 15;

function parseRngState(raw: unknown): number {
  if (!isRngState(raw)) throw new Error('Invalid save: rngState');
  return raw;
}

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
      const holdersSigned =
        t.holderIds.length > 0 &&
        t.holderIds.every((id) => contracts.some((c) => c.wrestlerId === id && c.promotionId === t.promotionId));
      if (holdersSigned) return structuredClone(t);
      return { ...structuredClone(t), holderIds: [], history: [] };
    });
  return [...titles, ...added];
}

/**
 * Migrare la v15 (titluri II): holderId → holderIds, TitleReign.wrestlerId → holderIds, plus tier
 * dedus după prestigiu în cadrul promoției (World, Secondary, apoi Midcard). Titlurile deja în formatul nou rămân
 * neschimbate, deci funcția se poate rula pe orice versiune.
 */
export function upgradeTitles(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  const prestigeOf = (t: unknown) => (isObject(t) && typeof t.prestige === 'number' ? t.prestige : 0);
  const promotionOf = (t: unknown) => (isObject(t) ? t.promotionId : undefined);
  const ranked: TitleTier[] = ['World', 'Secondary'];
  return raw.map((t: unknown) => {
    if (!isObject(t)) return t;
    const { holderId, ...rest } = t;
    const holderIds = Array.isArray(t.holderIds) ? t.holderIds : typeof holderId === 'string' ? [holderId] : [];
    const history = Array.isArray(t.history)
      ? t.history.map((r: unknown) => {
          if (!isObject(r) || Array.isArray(r.holderIds)) return r;
          const { wrestlerId, ...reign } = r;
          return { ...reign, holderIds: typeof wrestlerId === 'string' ? [wrestlerId] : [] };
        })
      : t.history;
    const rank = raw.filter((o) => promotionOf(o) === t.promotionId && prestigeOf(o) > prestigeOf(t)).length;
    const tier = typeof t.tier === 'string' ? t.tier : (ranked[rank] ?? 'Midcard');
    return { ...rest, tier, holderIds, history };
  });
}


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
      (e.wagePerMonth !== undefined && typeof e.wagePerMonth !== 'number') ||
      (e.weeks !== undefined && typeof e.weeks !== 'number') ||
      (e.incident !== undefined && !INCIDENT_TYPES.includes(e.incident as IncidentType))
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
    if (e.incident !== undefined) event.incident = e.incident as IncidentType;
    if (typeof e.weeks === 'number') event.weeks = e.weeks;
    // Faza 19
    if (typeof e.showName === 'string') event.showName = e.showName;
    if (typeof e.rating === 'number') event.rating = e.rating;
    if (Array.isArray(e.opponentIds)) event.opponentIds = e.opponentIds.filter((x): x is string => typeof x === 'string');
    if (typeof e.titleId === 'string') event.titleId = e.titleId;
    if (typeof e.otherPromotionId === 'string') event.otherPromotionId = e.otherPromotionId;
    if (typeof e.schoolId === 'string') event.schoolId = e.schoolId;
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
  if (!isObject(raw.data)) throw new Error('Invalid save: missing data');
  // Migrările rulează pas cu pas (vN → vN+1) pe datele brute; validarea se face o singură dată, pe versiunea curentă.
  let d: RawData = raw.data;
  for (let v = version; v < SAVE_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`Missing save migration from v${v}`);
    d = step(d);
  }
  return validateGameData(d);
}

type RawData = Record<string, unknown>;
type Migration = (d: RawData) => RawData;

const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;

/** Contextul de care au nevoie migrările cu date din seed (validat pe loc). */
function worldContext(d: RawData) {
  const contracts = parseList(d.contracts, parseContract, 'contracts');
  const promotionIds = new Set(parseList(d.promotions, parsePromotion, 'promotions').map((p) => p.id));
  return { contracts, promotionIds };
}

/**
 * Registrul migrărilor: `MIGRATIONS[n]` aduce datele de la v`n` la v`n+1`.
 * O versiune nouă de salvare = un pas nou aici (și un test pentru el), fără să atingi pașii vechi.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  // v1 număra săptămâni (currentWeek); v2 numără zile: lunea săptămânii salvate.
  1: ({ currentWeek, ...d }) => {
    if (!isPositiveInt(currentWeek)) throw new Error('Invalid save: currentWeek');
    return { ...d, currentDay: firstDayOfWeek(currentWeek) };
  },
  // v3: titlurile inițiale.
  2: (d) => ({ ...d, titles: structuredClone(seedTitles) }),
  // v4: feud-uri.
  3: (d) => ({ ...d, feuds: [] }),
  // v5: negocieri.
  4: (d) => ({ ...d, negotiationLocks: {} }),
  // v6: lumea AI (wrestlerii și contractele AI din seed care lipsesc) și show-urile AI.
  5: (d) => {
    if (!isPositiveInt(d.currentDay)) throw new Error('Invalid save: currentDay');
    if (typeof d.playerPromotionId !== 'string') throw new Error('Invalid save: playerPromotionId');
    const { contracts, promotionIds } = worldContext(d);
    const world = addMissingSeedWorld(
      parseList(d.wrestlers, parseWrestler, 'wrestlers'),
      contracts,
      promotionIds,
      d.playerPromotionId,
      weekOfDay(d.currentDay),
    );
    return { ...d, ...world, worldShows: [] };
  },
  // v7: știri AI.
  6: (d) => ({ ...d, worldNews: [] }),
  // v8 (titlurile principale AI) și v9 (titlurile secundare AI): titlurile din seed care lipsesc.
  7: (d) => d,
  8: (d) => {
    const { contracts, promotionIds } = worldContext(d);
    return { ...d, titles: addMissingSeedTitles(parseList(upgradeTitles(d.titles), parseTitle, 'titles'), contracts, promotionIds) };
  },
  // v10: tag team-uri din seed și chimiile lor.
  9: (d) => {
    const { promotionIds } = worldContext(d);
    return {
      ...d,
      tagTeams: structuredClone(seedTagTeams.filter((t) => promotionIds.has(t.promotionId))),
      chemistry: addMissingSeedChemistry(parseList(d.chemistry, parseChemistry, 'chemistry')),
    };
  },
  // v11: generator aleatoriu cu seed.
  10: (d) => ({ ...d, rngState: randomSeed() }),
  // v12: meciurile tag își păstrează echipele în `sides` (laturi), nu în `teams`.
  11: (d) => {
    const renameTeams = (segments: unknown): unknown =>
      Array.isArray(segments)
        ? segments.map((s: unknown) => {
            if (!isObject(s) || s.teams === undefined) return s;
            const { teams, ...rest } = s;
            return { ...rest, sides: teams };
          })
        : segments;
    const renameShows = (shows: unknown): unknown =>
      Array.isArray(shows)
        ? shows.map((sh: unknown) => (isObject(sh) ? { ...sh, segments: renameTeams(sh.segments) } : sh))
        : shows;
    return {
      ...d,
      booking: isObject(d.booking) ? { ...d.booking, segments: renameTeams(d.booking.segments) } : d.booking,
      showHistory: renameShows(d.showHistory),
      worldShows: renameShows(d.worldShows),
    };
  },
  // v13: uzură pe termen lung (pornește de la 0) și accidentări (nimeni nu e accidentat).
  12: (d) => ({
    ...d,
    wrestlers: Array.isArray(d.wrestlers)
      ? d.wrestlers.map((w: unknown) => (isObject(w) ? { ...w, wear: 0 } : w))
      : d.wrestlers,
  }),
  // v14: facțiuni (nicio facțiune la început) și gimmick-ul implicit pentru toți wrestlerii.
  13: (d) => ({
    ...d,
    stables: [],
    wrestlers: Array.isArray(d.wrestlers)
      ? d.wrestlers.map((w: unknown) => (isObject(w) ? { ...w, gimmick: defaultGimmick() } : w))
      : d.wrestlers,
  }),
  // v15: titluri cu holderIds și tier, plus titlurile tag din seed.
  14: (d) => {
    const { contracts, promotionIds } = worldContext(d);
    return { ...d, titles: addMissingSeedTitles(parseList(upgradeTitles(d.titles), parseTitle, 'titles'), contracts, promotionIds) };
  },
};

/** Validează datele unei salvări aduse la versiunea curentă. */
function validateGameData(d: RawData): GameData {
  const currentDay = d.currentDay;
  if (!isPositiveInt(currentDay)) throw new Error('Invalid save: currentDay');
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
    titles: parseList(d.titles, parseTitle, 'titles'),
    tagTeams: parseList(d.tagTeams, parseTagTeam, 'tagTeams'),
    stables: parseList(d.stables, parseStable, 'stables'),
    feuds: parseList(d.feuds, parseFeud, 'feuds'),
    negotiationLocks: parseLocks(d.negotiationLocks),
    booking: {
      showName: booking.showName,
      segments: parseList(booking.segments, parseSegment, 'booking.segments'),
      ...(VENUE_IDS.some((v) => v === booking.venueId) ? { venueId: booking.venueId as VenueId } : {}),
      ...(typeof booking.ticketPrice === 'number' && Number.isFinite(booking.ticketPrice)
        ? { ticketPrice: clampPrice(booking.ticketPrice) }
        : {}),
    },
    showHistory: parseList(d.showHistory, parseShow, 'showHistory'),
    worldShows: parseList(d.worldShows, parseShow, 'worldShows'),
    worldNews: parseWorldNews(d.worldNews),
    lastShowChanges: parseChanges(d.lastShowChanges),
    rngState: parseRngState(d.rngState),
  };
  if (d.ledger !== undefined) data.ledger = parseList(d.ledger, parseLedgerEntry, 'ledger');
  if (d.rivalOffers !== undefined) data.rivalOffers = parseRivalOffers(d.rivalOffers);
  // Personalul: o salvare fără el primește personalul din seed (cel al promoțiilor care lipsesc devine liber).
  data.staff = freeOrphans(
    d.staff !== undefined ? parseList(d.staff, parseStaffMember, 'staff') : structuredClone(seedStaff),
    data.promotions,
  );
  // Relațiile: o salvare fără ele primește relațiile din seed (doar cele dintre wrestleri existenți).
  data.relationships = cleanRelationships(
    d.relationships !== undefined ? parseList(d.relationships, parseRelationship, 'relationships') : structuredClone(seedRelationships),
    data.wrestlers,
  );
  // Relațiile dintre companii: o salvare fără ele primește relațiile din seed.
  if (d.companyRelations !== undefined) {
    if (!isObject(d.companyRelations)) throw new Error('Invalid save: companyRelations');
    const rel: Record<string, number> = {};
    for (const [key, v] of Object.entries(d.companyRelations)) {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Invalid save: companyRelations.${key}`);
      rel[key] = Math.max(-100, Math.min(100, v));
    }
    data.companyRelations = rel;
  } else {
    data.companyRelations = { ...COMPANIES.seed };
  }
  if (d.history !== undefined) data.history = parseHistory(d.history);
  if (typeof d.creativeEnergy === 'number' && Number.isFinite(d.creativeEnergy)) data.creativeEnergy = Math.max(0, Math.min(100, d.creativeEnergy));
  // Faza W5: încrederea și propunerile.
  if (isObject(d.trust)) {
    const trust: Record<string, number> = {};
    for (const [id, v] of Object.entries(d.trust)) if (typeof v === 'number' && Number.isFinite(v)) trust[id] = Math.max(0, Math.min(100, v));
    data.trust = trust;
  }
  if (Array.isArray(d.pitches)) data.pitches = d.pitches.filter(isPitch);
  // Faza W6: scouting.
  if (isObject(d.scouting)) {
    const scouting: Record<string, number> = {};
    for (const [id, v] of Object.entries(d.scouting)) if (typeof v === 'number' && Number.isFinite(v)) scouting[id] = Math.max(0, Math.min(100, v));
    data.scouting = scouting;
  }
  // Faza W7: dezvoltarea ghidată.
  if (isObject(d.devFocus)) {
    const focus: Record<string, DevFocus> = {};
    for (const [id, v] of Object.entries(d.devFocus)) {
      const f = DEV_FOCUSES.find((x) => x === v);
      if (f) focus[id] = f;
    }
    data.devFocus = focus;
  }
  if (isObject(d.devGains)) {
    const gains: Record<string, DevGain[]> = {};
    for (const [id, list] of Object.entries(d.devGains)) {
      if (!Array.isArray(list)) continue;
      gains[id] = list.flatMap((g: unknown) => {
        if (!isObject(g) || typeof g.week !== 'number') return [];
        const attr = DEV_FOCUSES.find((x) => x === g.attr);
        return attr ? [{ week: g.week, attr }] : [];
      });
    }
    data.devGains = gains;
  }
  if (Array.isArray(d.scoutTargets)) data.scoutTargets = d.scoutTargets.filter((x): x is string => typeof x === 'string');
  if (isObject(d.releaseRequests)) {
    const requests: Record<string, number> = {};
    for (const [id, w] of Object.entries(d.releaseRequests)) if (typeof w === 'number' && Number.isFinite(w)) requests[id] = w;
    data.releaseRequests = requests;
  }
  if (isObject(d.hiddenSuggestions)) {
    const hidden: Record<string, number> = {};
    for (const [id, w] of Object.entries(d.hiddenSuggestions)) if (typeof w === 'number' && Number.isFinite(w)) hidden[id] = w;
    data.hiddenSuggestions = hidden;
  }
  // Săptămâna de start: din salvare sau, la una veche, cel mai vechi show cunoscut (altfel săptămâna curentă).
  if (typeof d.startWeek === 'number' && Number.isFinite(d.startWeek)) data.startWeek = d.startWeek;
  else {
    const weeks = [...data.showHistory, ...data.worldShows].map((x) => x.week);
    data.startWeek = weeks.length > 0 ? Math.min(...weeks) : weekOfDay(data.currentDay);
  }
  if (d.loans !== undefined) {
    if (!Array.isArray(d.loans)) throw new Error('Invalid save: loans');
    data.loans = d.loans.map((l, i) => {
      if (!isObject(l) || typeof l.wrestlerId !== 'string' || typeof l.fromPromotionId !== 'string' || typeof l.week !== 'number' || typeof l.fee !== 'number')
        throw new Error(`Invalid save: loans[${i}]`);
      return { wrestlerId: l.wrestlerId, fromPromotionId: l.fromPromotionId, week: l.week, fee: l.fee, ...(typeof l.borrowerId === 'string' ? { borrowerId: l.borrowerId } : {}) };
    });
  }
  // Școlile: o salvare fără ele primește școlile din seed.
  data.schools = cleanSchools(
    d.schools !== undefined ? parseList(d.schools, parseSchool, 'schools') : structuredClone(seedSchools),
    data.promotions,
  );
  if (d.firstRefusal !== undefined) {
    if (!isObject(d.firstRefusal)) throw new Error('Invalid save: firstRefusal');
    const refusal: Record<string, { promotionId: string; untilWeek: number }> = {};
    for (const [id, r] of Object.entries(d.firstRefusal)) {
      if (!isObject(r) || typeof r.promotionId !== 'string' || typeof r.untilWeek !== 'number') throw new Error(`Invalid save: firstRefusal.${id}`);
      refusal[id] = { promotionId: r.promotionId, untilWeek: r.untilWeek };
    }
    data.firstRefusal = refusal;
  }

  if (!data.promotions.some((p) => p.id === data.playerPromotionId)) {
    throw new Error('Invalid save: player promotion not found');
  }
  return data;
}

/** Ofertele AI în curs (Faza 18). */
function parseRivalOffers(raw: unknown): RivalOffer[] {
  if (!Array.isArray(raw)) throw new Error('Invalid save: rivalOffers must be an array');
  return raw.map((o, i) => {
    if (
      !isObject(o) ||
      typeof o.wrestlerId !== 'string' ||
      typeof o.promotionId !== 'string' ||
      typeof o.wagePerMonth !== 'number' ||
      typeof o.sinceWeek !== 'number'
    ) {
      throw new Error(`Invalid save: rivalOffers[${i}]`);
    }
    return { wrestlerId: o.wrestlerId, promotionId: o.promotionId, wagePerMonth: o.wagePerMonth, sinceWeek: o.sinceWeek };
  });
}

const PITCH_KINDS: readonly string[] = ['Feud', 'TitleShot', 'Turn', 'Stipulation'];
const PITCH_STATUSES: readonly string[] = ['Open', 'Accepted', 'Done', 'Flopped', 'Declined', 'Expired', 'Broken'];

/** O propunere salvată validă (cele stricate se omit, nu strică încărcarea). */
function isPitch(x: unknown): x is Pitch {
  if (!isObject(x)) return false;
  return (
    typeof x.id === 'string' &&
    typeof x.wrestlerId === 'string' &&
    typeof x.kind === 'string' &&
    PITCH_KINDS.includes(x.kind) &&
    typeof x.status === 'string' &&
    PITCH_STATUSES.includes(x.status) &&
    typeof x.week === 'number' &&
    typeof x.expiresWeek === 'number'
  );
}
