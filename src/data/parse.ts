import type { ArchivedFeud, ArchivedMatch, ArchivedShow, HistoryArchive, Legend, Rivalry } from '@/types/history';
import { MAX_TV_DAYS, parseIsoDate, WEEKDAYS } from '@/engine/calendar';
import type { Weekday } from '@/types/progression';
import {
  ALIGNMENTS,
  PUSH_LEVELS,
  ROAD_AGENT_NOTES,
  MATCH_FINISHES,
  STIPULATIONS,
  MATCH_AIMS,
  ANGLE_TYPES,
  type Alignment,
  type Chemistry,
  type Contract,
  type Feud,
  type Gimmick,
  type Personality,
  PERSONALITIES,
  STAFF_ROLES,
  type StaffMember,
  type ContractClauses,
  RELATIONSHIP_TYPES,
  type Relationship,
  type RelationshipType,
  type TrainingSchool,
  type SchoolKind,
  type ShowCrew,
  type StaffRole,
  EXTRA_SKILLS,
  type ExtraSkills,
  TITLE_TIERS,
  SHOW_TYPES,
  REGION_IDS,
  BOOKING_STYLES,
  type BookingStyle,
  type RegionId,
  VENUE_IDS,
  type VenueId,
  LEDGER_CATEGORIES,
  type LedgerCategory,
  type LedgerEntry,
  type ShowFinance,
  MEDIA_PARTNER_IDS,
  type MediaPartnerId,
  DEAL_MONTHS,
  type DealMonths,
  type MediaDeal,
  SPONSOR_IDS,
  type SponsorId,
  type Sponsorship,
  type BroadcastSource,
  type PpvEvent,
  type Promotion,
  type Stable,
  type PushLevel,
  type RoadAgentNote,
  type Segment,
  type Show,
  type TagTeam,
  type Title,
  type TitleReign,
  type Wrestler,
} from '@/types/game';

/**
 * Validare la runtime pentru datele seed (JSON → tipuri stricte).
 * Aruncă o eroare descriptivă la primul câmp invalid.
 */

type Obj = Record<string, unknown>;

function fail(path: string, msg: string): never {
  throw new Error(`Invalid seed data at ${path}: ${msg}`);
}

function obj(v: unknown, path: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, 'expected object');
  return v as Obj;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail(path, 'expected array');
  return v;
}

function str(o: Obj, key: string, path: string): string {
  const v = o[key];
  if (typeof v !== 'string' || v.length === 0) fail(`${path}.${key}`, 'expected non-empty string');
  return v;
}

function num(o: Obj, key: string, path: string, min: number, max: number): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${path}.${key}`, 'expected number');
  if (v < min || v > max) fail(`${path}.${key}`, `expected ${min}..${max}, got ${v}`);
  return v;
}

function stat(o: Obj, key: string, path: string): number {
  return num(o, key, path, 0, 100);
}

function oneOf<T extends string>(o: Obj, key: string, allowed: readonly T[], path: string): T {
  const v = o[key];
  const match = allowed.find((a) => a === v);
  if (match === undefined) fail(`${path}.${key}`, `expected one of ${allowed.join(', ')}`);
  return match;
}

export function parseWrestler(raw: unknown, path = 'wrestler'): Wrestler {
  const o = obj(raw, path);
  const ir = obj(o.inRing, `${path}.inRing`);
  const ent = obj(o.entertainment, `${path}.entertainment`);
  const irPath = `${path}.inRing`;
  const entPath = `${path}.entertainment`;
  const wrestler: Wrestler = {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    age: num(o, 'age', path, 16, 70),
    alignment: oneOf<Alignment>(o, 'alignment', ALIGNMENTS, path),
    push: oneOf<PushLevel>(o, 'push', PUSH_LEVELS, path),
    inRing: {
      brawling: stat(ir, 'brawling', irPath),
      technical: stat(ir, 'technical', irPath),
      aerial: stat(ir, 'aerial', irPath),
      psychology: stat(ir, 'psychology', irPath),
      selling: stat(ir, 'selling', irPath),
      stamina: stat(ir, 'stamina', irPath),
    },
    entertainment: {
      mic: stat(ent, 'mic', entPath),
      charisma: stat(ent, 'charisma', entPath),
      starQuality: stat(ent, 'starQuality', entPath),
    },
    popularity: stat(o, 'popularity', path),
    momentum: stat(o, 'momentum', path),
    fatigue: stat(o, 'fatigue', path),
    morale: stat(o, 'morale', path),
    // Datele seed nu au uzură: toți pornesc de la 0.
    wear: o.wear === undefined ? 0 : stat(o, 'wear', path),
    gimmick: o.gimmick === undefined ? defaultGimmick() : parseGimmick(o.gimmick, `${path}.gimmick`),
  };
  if (o.managerId !== undefined) wrestler.managerId = str(o, 'managerId', path);
  if (o.retired === true) wrestler.retired = true;
  if (o.benchedWeeks !== undefined) wrestler.benchedWeeks = num(o, 'benchedWeeks', path, 0, 10_000);
  if (o.timeOffUntil !== undefined) wrestler.timeOffUntil = num(o, 'timeOffUntil', path, 0, 1_000_000);
  if (o.freeWeeks !== undefined) wrestler.freeWeeks = num(o, 'freeWeeks', path, 0, 10_000);
  if (o.lastPerkWeek !== undefined) wrestler.lastPerkWeek = num(o, 'lastPerkWeek', path, 0, 1_000_000);
  if (o.potential !== undefined) wrestler.potential = stat(o, 'potential', path);
  if (o.trainedAt !== undefined) wrestler.trainedAt = str(o, 'trainedAt', path);
  if (o.skills !== undefined) {
    const skPath = `${path}.skills`;
    const sk = obj(o.skills, skPath);
    const skills: Partial<ExtraSkills> = {};
    for (const key of EXTRA_SKILLS) if (sk[key] !== undefined) skills[key] = stat(sk, key, skPath);
    wrestler.skills = skills;
  }
  if (o.personality !== undefined) {
    const p = str(o, 'personality', path);
    if (!PERSONALITIES.includes(p as Personality)) fail(`.personality`, 'unknown personality');
    wrestler.personality = p as Personality;
  }
  if (o.regionalPopularity !== undefined) {
    const rpPath = `${path}.regionalPopularity`;
    const rp = obj(o.regionalPopularity, rpPath);
    const map: Partial<Record<RegionId, number>> = {};
    for (const key of Object.keys(rp)) {
      const region = REGION_IDS.find((r) => r === key);
      if (!region) fail(rpPath, `unknown region ${key}`);
      map[region] = stat(rp, key, rpPath);
    }
    wrestler.regionalPopularity = map;
  }
  if (o.injury !== undefined) {
    const inj = obj(o.injury, `${path}.injury`);
    const injPath = `${path}.injury`;
    wrestler.injury = {
      weeksLeft: num(inj, 'weeksLeft', injPath, 1, 520),
      weeks: num(inj, 'weeks', injPath, 1, 520),
      sinceWeek: num(inj, 'sinceWeek', injPath, 0, 100_000),
    };
  }
  return wrestler;
}

export function parsePromotion(raw: unknown, path = 'promotion'): Promotion {
  const o = obj(raw, path);
  const product = obj(o.product, `${path}.product`);
  const inRingWeight = num(product, 'inRingWeight', `${path}.product`, 0, 1);
  const popularityWeight = num(product, 'popularityWeight', `${path}.product`, 0, 1);
  if (Math.abs(inRingWeight + popularityWeight - 1) > 1e-9) {
    fail(`${path}.product`, 'weights must sum to 1.0');
  }
  const promotion: Promotion = {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    money: num(o, 'money', path, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    prestige: stat(o, 'prestige', path),
    product: { inRingWeight, popularityWeight },
  };
  if (o.schedule !== undefined) {
    const s = obj(o.schedule, `${path}.schedule`);
    const sp = `${path}.schedule`;
    if (typeof s.houseShows !== 'boolean') fail(`${sp}.houseShows`, 'expected true or false');
    promotion.schedule = {
      tvDays: parseTvDays(s.tvDays, sp),
      houseShows: s.houseShows,
    };
    if (s.ppvs !== undefined) promotion.schedule.ppvs = parseList(s.ppvs, parsePpvEvent, `${sp}.ppvs`);
  }
  if (o.region !== undefined) promotion.region = oneOf<RegionId>(o, 'region', REGION_IDS, path);
  if (o.parentId !== undefined) promotion.parentId = str(o, 'parentId', path);
  if (o.merchLevel !== undefined) promotion.merchLevel = num(o, 'merchLevel', path, 0, 4);
  if (o.lastPrestigeGain !== undefined) promotion.lastPrestigeGain = num(o, 'lastPrestigeGain', path, 0, 1_000_000);
  if (o.bookingStyle !== undefined) promotion.bookingStyle = oneOf<BookingStyle>(o, 'bookingStyle', BOOKING_STYLES, path);
  if (o.mediaDeals !== undefined) promotion.mediaDeals = parseList(o.mediaDeals, parseMediaDeal, path + '.mediaDeals');
  if (o.sponsors !== undefined) promotion.sponsors = parseList(o.sponsors, parseSponsorship, path + '.sponsors');
  return promotion;
}

export function parseChemistry(raw: unknown, path = 'chemistry'): Chemistry {
  const o = obj(raw, path);
  return {
    wrestlerAId: str(o, 'wrestlerAId', path),
    wrestlerBId: str(o, 'wrestlerBId', path),
    type: oneOf(o, 'type', ['Opponent', 'TagTeam'] as const, path),
    modifier: num(o, 'modifier', path, -10, 10),
  };
}

const MAX_MONEY = Number.MAX_SAFE_INTEGER;

function optionalNum(o: Obj, key: string, path: string, min: number, max: number): number | undefined {
  return o[key] === undefined ? undefined : num(o, key, path, min, max);
}

function strList(v: unknown, path: string): string[] {
  return arr(v, path).map((item, i) => {
    if (typeof item !== 'string' || item.length === 0) fail(`${path}[${i}]`, 'expected non-empty string');
    return item;
  });
}

export function parseContract(raw: unknown, path = 'contract'): Contract {
  const o = obj(raw, path);
  const contract: Contract = {
    id: str(o, 'id', path),
    wrestlerId: str(o, 'wrestlerId', path),
    promotionId: str(o, 'promotionId', path),
    type: oneOf(o, 'type', ['Exclusive', 'PayPerAppearance'] as const, path),
    wagePerMonth: num(o, 'wagePerMonth', path, 0, MAX_MONEY),
    expiresWeek: num(o, 'expiresWeek', path, 0, 100_000),
  };
  if (o.clauses !== undefined) {
    const cPath = path + '.clauses';
    const c = obj(o.clauses, cPath);
    const clauses: ContractClauses = {};
    if (c.creativeControl === true) clauses.creativeControl = true;
    if (c.ironClad === true) clauses.ironClad = true;
    if (c.signingBonus !== undefined) clauses.signingBonus = num(c, 'signingBonus', cPath, 0, MAX_MONEY);
    if (c.winBonus !== undefined) clauses.winBonus = num(c, 'winBonus', cPath, 0, MAX_MONEY);
    if (c.travel === true) clauses.travel = true;
    contract.clauses = clauses;
  }
  return contract;
}

export function parseSegment(raw: unknown, path = 'segment'): Segment {
  const o = obj(raw, path);
  const winnerId = o.winnerId === undefined ? undefined : str(o, 'winnerId', path);
  const roadAgentNotes = arr(o.roadAgentNotes, `${path}.roadAgentNotes`).map((n, i) => {
    const match = ROAD_AGENT_NOTES.find((r): r is RoadAgentNote => r === n);
    if (match === undefined) fail(`${path}.roadAgentNotes[${i}]`, 'unknown road agent note');
    return match;
  });
  const segment: Segment = {
    id: str(o, 'id', path),
    type: oneOf(o, 'type', ['Match', 'Angle'] as const, path),
    participantIds: strList(o.participantIds, `${path}.participantIds`),
    // Durata poate fi NaN într-un card în lucru (input gol) — se salvează ca null în JSON.
    durationMinutes: o.durationMinutes === null ? Number.NaN : num(o, 'durationMinutes', path, -1000, 1000),
    roadAgentNotes,
  };
  if (o.sides !== undefined) {
    segment.sides = arr(o.sides, `${path}.sides`).map((side, i) => strList(side, `${path}.sides[${i}]`));
  }
  if (o.finish !== undefined) segment.finish = oneOf(o, 'finish', MATCH_FINISHES, path);
  if (o.stipulation !== undefined) segment.stipulation = oneOf(o, 'stipulation', STIPULATIONS, path);
  if (o.aim !== undefined) segment.aim = oneOf(o, 'aim', MATCH_AIMS, path);
  if (o.runInId !== undefined) segment.runInId = str(o, 'runInId', path);
  if (o.angleType !== undefined) segment.angleType = oneOf(o, 'angleType', ANGLE_TYPES, path);
  if (o.angleWinnerId !== undefined) segment.angleWinnerId = str(o, 'angleWinnerId', path);
  if (o.turnId !== undefined) segment.turnId = str(o, 'turnId', path);
  if (o.blowOff === true) segment.blowOff = true;
  const crowdHeat = optionalNum(o, 'crowdHeat', path, 0, 100);
  if (crowdHeat !== undefined) segment.crowdHeat = crowdHeat;
  if (winnerId !== undefined) segment.winnerId = winnerId;
  if (o.titleId !== undefined) segment.titleId = str(o, 'titleId', path);
  const rating = optionalNum(o, 'rating', path, 0, 100);
  if (rating !== undefined) segment.rating = rating;
  if (o.notes !== undefined) segment.notes = arr(o.notes, `${path}.notes`).map(String);
  return segment;
}

export function parseShow(raw: unknown, path = 'show'): Show {
  const o = obj(raw, path);
  const show: Show = {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    week: num(o, 'week', path, 1, 100_000),
    promotionId: str(o, 'promotionId', path),
    segments: parseList(o.segments, parseSegment, `${path}.segments`),
  };
  const overallRating = optionalNum(o, 'overallRating', path, 0, 100);
  if (overallRating !== undefined) show.overallRating = overallRating;
  const revenue = optionalNum(o, 'revenue', path, -MAX_MONEY, MAX_MONEY);
  if (revenue !== undefined) show.revenue = revenue;
  const expenses = optionalNum(o, 'expenses', path, -MAX_MONEY, MAX_MONEY);
  if (expenses !== undefined) show.expenses = expenses;
  if (o.type !== undefined) show.type = oneOf(o, 'type', SHOW_TYPES, path);
  const day = optionalNum(o, 'day', path, 1, 1_000_000);
  if (day !== undefined) show.day = day;
  if (o.region !== undefined) show.region = oneOf<RegionId>(o, 'region', REGION_IDS, path);
  if (o.venueId !== undefined) show.venueId = oneOf<VenueId>(o, 'venueId', VENUE_IDS, path);
  const ticketPrice = optionalNum(o, 'ticketPrice', path, 0, 100_000);
  if (ticketPrice !== undefined) show.ticketPrice = ticketPrice;
  if (o.finance !== undefined) show.finance = parseShowFinance(o.finance, path + '.finance');
  if (o.rival !== undefined) {
    const r = obj(o.rival, path + '.rival');
    // Prestigiul efectiv: în război e ×1.5 (`warRival`), deci poate trece de 100.
    show.rival = { promotionId: str(r, 'promotionId', path + '.rival'), prestige: num(r, 'prestige', path + '.rival', 0, 150) };
  }
  if (o.crew !== undefined) {
    const cPath = path + '.crew';
    const c = obj(o.crew, cPath);
    const crew: ShowCrew = { commentary: num(c, 'commentary', cPath, -100, 100) };
    if (c.refereeId !== undefined) crew.refereeId = str(c, 'refereeId', cPath);
    if (c.roadAgentId !== undefined) crew.roadAgentId = str(c, 'roadAgentId', cPath);
    if (c.playByPlayId !== undefined) crew.playByPlayId = str(c, 'playByPlayId', cPath);
    if (c.colourId !== undefined) crew.colourId = str(c, 'colourId', cPath);
    show.crew = crew;
  }
  return show;
}

function parseReign(raw: unknown, path: string): TitleReign {
  const o = obj(raw, path);
  const reign: TitleReign = {
    holderIds: idList(o.holderIds, `.holderIds`),
    wonWeek: num(o, 'wonWeek', path, 0, 100_000),
    defenses: num(o, 'defenses', path, 0, 100_000),
  };
  const lostWeek = optionalNum(o, 'lostWeek', path, 0, 100_000);
  if (lostWeek !== undefined) reign.lostWeek = lostWeek;
  return reign;
}

export function parseTitle(raw: unknown, path = 'title'): Title {
  const o = obj(raw, path);
  const title: Title = {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    promotionId: str(o, 'promotionId', path),
    tier: oneOf(o, 'tier', TITLE_TIERS, path),
    prestige: stat(o, 'prestige', path),
    holderIds: idList(o.holderIds, `${path}.holderIds`),
    history: parseList(o.history, parseReign, `${path}.history`),
  };
  const lastDefendedWeek = optionalNum(o, 'lastDefendedWeek', path, 0, 100_000);
  if (lastDefendedWeek !== undefined) title.lastDefendedWeek = lastDefendedWeek;
  const current = title.history.at(-1);
  const currentHolders = current && current.lostWeek === undefined ? current.holderIds : [];
  if (currentHolders.join() !== title.holderIds.join()) fail(path, 'holderIds must match the open reign in history');
  const size = title.tier === 'Tag' ? 2 : 1;
  if ([title.holderIds, ...title.history.map((r) => r.holderIds)].some((ids) => ids.length !== 0 && ids.length !== size)) {
    fail(path, `a ${title.tier} title is held by ${size} wrestler${size === 1 ? '' : 's'}`);
  }
  return title;
}

function idList(raw: unknown, path: string): string[] {
  return arr(raw, path).map((id, i) => {
    if (typeof id !== 'string') fail(`${path}[${i}]`, 'expected a wrestler id');
    return id;
  });
}

export function parseFeud(raw: unknown, path = 'feud'): Feud {
  const o = obj(raw, path);
  const ids = arr(o.wrestlerIds, `${path}.wrestlerIds`);
  const [a, b] = ids;
  if (ids.length !== 2 || typeof a !== 'string' || typeof b !== 'string' || a === b) {
    fail(`${path}.wrestlerIds`, 'expected two different wrestler ids');
  }
  const feud: Feud = {
    id: str(o, 'id', path),
    promotionId: str(o, 'promotionId', path),
    wrestlerIds: [a, b],
    heat: stat(o, 'heat', path),
    startedWeek: num(o, 'startedWeek', path, 0, 100_000),
  };
  const endedWeek = optionalNum(o, 'endedWeek', path, 0, 100_000);
  if (endedWeek !== undefined) feud.endedWeek = endedWeek;
  const peakHeat = optionalNum(o, 'peakHeat', path, 0, 100);
  if (peakHeat !== undefined) feud.peakHeat = peakHeat;
  const expectation = optionalNum(o, 'expectation', path, 0, 100);
  if (expectation !== undefined) feud.expectation = expectation;
  if (o.allies !== undefined) {
    const sides = arr(o.allies, `${path}.allies`);
    const ids = (side: unknown, i: number) =>
      arr(side, `${path}.allies[${i}]`).map((id, j) => {
        if (typeof id !== 'string') fail(`${path}.allies[${i}][${j}]`, 'expected a wrestler id');
        return id;
      });
    if (sides.length !== 2) fail(`${path}.allies`, 'expected two lists of allies');
    feud.allies = [ids(sides[0], 0), ids(sides[1], 1)];
  }
  return feud;
}

/** Gimmick-ul implicit: personajul de la început, neutru. */
export function defaultGimmick(): Gimmick {
  return { name: 'Original', rating: 50, sinceWeek: 0 };
}

function parseGimmick(raw: unknown, path: string): Gimmick {
  const o = obj(raw, path);
  return { name: str(o, 'name', path), rating: num(o, 'rating', path, 0, 100), sinceWeek: num(o, 'sinceWeek', path, 0, 100_000) };
}

export function parseStable(raw: unknown, path = 'stable'): Stable {
  const o = obj(raw, path);
  const memberIds = arr(o.memberIds, `${path}.memberIds`).map((id, i) => {
    if (typeof id !== 'string') fail(`${path}.memberIds[${i}]`, 'expected a wrestler id');
    return id;
  });
  return { id: str(o, 'id', path), name: str(o, 'name', path), promotionId: str(o, 'promotionId', path), memberIds };
}

export function parseTagTeam(raw: unknown, path = 'tagTeam'): TagTeam {
  const o = obj(raw, path);
  const ids = arr(o.wrestlerIds, `${path}.wrestlerIds`);
  const [a, b] = ids;
  if (ids.length !== 2 || typeof a !== 'string' || typeof b !== 'string' || a === b) {
    fail(`${path}.wrestlerIds`, 'expected two different wrestler ids');
  }
  const team: TagTeam = {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    promotionId: str(o, 'promotionId', path),
    wrestlerIds: [a, b],
  };
  const experience = optionalNum(o, 'experience', path, 0, 100);
  if (experience !== undefined) team.experience = experience;
  return team;
}

export function parseList<T>(raw: unknown, parseItem: (v: unknown, path: string) => T, name: string): T[] {
  return arr(raw, name).map((item, i) => parseItem(item, `${name}[${i}]`));
}

/** 1-3 zile TV distincte (Faza 14). */
function parseTvDays(raw: unknown, path: string): Weekday[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_TV_DAYS) fail(`${path}.tvDays`, `expected 1-${MAX_TV_DAYS} weekdays`);
  const days = raw.map((d, i) => {
    if (typeof d !== 'string' || !(WEEKDAYS as readonly string[]).includes(d)) fail(`${path}.tvDays[${i}]`, 'expected a weekday');
    return d as Weekday;
  });
  if (new Set(days).size !== days.length) fail(`${path}.tvDays`, 'days must be different');
  return days;
}
/** Un PPV programat (`{ id, name, date: "YYYY-MM-DD" }`). */
export function parsePpvEvent(raw: unknown, path = 'ppv'): PpvEvent {
  const o = obj(raw, path);
  const date = str(o, 'date', path);
  if (parseIsoDate(date) === undefined) fail(`${path}.date`, 'expected a date YYYY-MM-DD from 1990-01-01 on');
  const event: PpvEvent = { id: str(o, 'id', path), name: str(o, 'name', path), date };
  if (o.region !== undefined) event.region = oneOf<RegionId>(o, 'region', REGION_IDS, path);
  return event;
}

/** Setările lumii din baza de date (`world.json`): data de start a unui joc nou. */
export function parseWorld(raw: unknown, path = 'world'): { startDate: string } {
  const o = obj(raw, path);
  const startDate = str(o, 'startDate', path);
  if (parseIsoDate(startDate) === undefined) fail(`${path}.startDate`, 'expected a date YYYY-MM-DD from 1990-01-01 on');
  return { startDate };
}

/** Banii unui show (Faza 16). */
export function parseShowFinance(raw: unknown, path = 'finance'): ShowFinance {
  const o = obj(raw, path);
  const money = (key: string) => num(o, key, path, -MAX_MONEY, MAX_MONEY);
  return {
    venueId: oneOf<VenueId>(o, 'venueId', VENUE_IDS, path),
    ticketPrice: num(o, 'ticketPrice', path, 0, 100_000),
    capacity: num(o, 'capacity', path, 0, 10_000_000),
    demand: num(o, 'demand', path, 0, 100_000_000),
    attendance: num(o, 'attendance', path, 0, 10_000_000),
    tickets: money('tickets'),
    merch: money('merch'),
    broadcast: money('broadcast'),
    production: money('production'),
    venueRent: money('venueRent'),
    ...(o.broadcastSource !== undefined
      ? { broadcastSource: oneOf<BroadcastSource>(o, 'broadcastSource', BROADCAST_SOURCES, path) }
      : {}),
    ...(o.ppvBuys !== undefined ? { ppvBuys: num(o, 'ppvBuys', path, 0, 100_000_000) } : {}),
    ...(o.lostToRival !== undefined ? { lostToRival: num(o, 'lostToRival', path, 0, 100_000_000) } : {}),
  };
}

/** O intrare din registrul financiar (Faza 16). */
export function parseLedgerEntry(raw: unknown, path = 'ledger'): LedgerEntry {
  const o = obj(raw, path);
  return {
    day: num(o, 'day', path, 1, 1_000_000),
    category: oneOf<LedgerCategory>(o, 'category', LEDGER_CATEGORIES, path),
    amount: num(o, 'amount', path, -MAX_MONEY, MAX_MONEY),
    label: str(o, 'label', path),
  };
}

const BROADCAST_SOURCES: readonly BroadcastSource[] = ['Deals', 'Own', 'None'];

/** Un contract media (Faza 17). */
export function parseMediaDeal(raw: unknown, path = 'mediaDeal'): MediaDeal {
  const o = obj(raw, path);
  const months = DEAL_MONTHS.find((m) => m === o.months);
  if (months === undefined) fail(`${path}.months`, `expected one of ${DEAL_MONTHS.join(', ')}`);
  const regions = arr(o.regions, `${path}.regions`).map((r, i) => {
    const region = REGION_IDS.find((x) => x === r);
    if (!region) fail(`${path}.regions[${i}]`, 'unknown region');
    return region;
  });
  return {
    id: str(o, 'id', path),
    partnerId: oneOf<MediaPartnerId>(o, 'partnerId', MEDIA_PARTNER_IDS, path),
    regions,
    months: months as DealMonths,
    fee: num(o, 'fee', path, 0, MAX_MONEY),
    minRating: stat(o, 'minRating', path),
    startWeek: num(o, 'startWeek', path, 0, 100_000),
    endWeek: num(o, 'endWeek', path, 0, 100_000),
    strikes: num(o, 'strikes', path, 0, 100),
  };
}
/** O sponsorizare (Faza 17). */
export function parseSponsorship(raw: unknown, path = 'sponsor'): Sponsorship {
  const o = obj(raw, path);
  return {
    sponsorId: oneOf<SponsorId>(o, 'sponsorId', SPONSOR_IDS, path),
    weeklyPay: num(o, 'weeklyPay', path, 0, MAX_MONEY),
    endWeek: num(o, 'endWeek', path, 0, 100_000),
  };
}

/** Un membru al personalului (arbitru, comentator, road agent). */
export function parseStaffMember(raw: unknown, path: string): StaffMember {
  const o = obj(raw, path);
  const member: StaffMember = {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    age: num(o, 'age', path, 16, 90),
    role: oneOf<StaffRole>(o, 'role', STAFF_ROLES, path),
    skill: stat(o, 'skill', path),
    respect: stat(o, 'respect', path),
  };
  if (o.promotionId !== undefined) {
    member.promotionId = str(o, 'promotionId', path);
    member.wagePerMonth = num(o, 'wagePerMonth', path, 0, 1_000_000);
  }
  if (o.region !== undefined) member.region = oneOf(o, 'region', REGION_IDS, path);
  return member;
}

/** O școală de antrenament. */
export function parseSchool(raw: unknown, path: string): TrainingSchool {
  const o = obj(raw, path);
  const school: TrainingSchool = {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    region: oneOf<RegionId>(o, 'region', REGION_IDS, path),
    kind: oneOf<SchoolKind>(o, 'kind', ['School', 'Dojo'], path),
    facility: num(o, 'facility', path, 1, 6),
    training: num(o, 'training', path, 1, 5),
  };
  if (o.ownerId !== undefined) school.ownerId = str(o, 'ownerId', path);
  if (o.affiliateIds !== undefined) {
    if (!Array.isArray(o.affiliateIds) || !o.affiliateIds.every((x) => typeof x === 'string')) fail(`${path}.affiliateIds`, 'must be a list of ids');
    school.affiliateIds = [...(o.affiliateIds as string[])];
  }
  if (o.lastGraduationYear !== undefined) school.lastGraduationYear = num(o, 'lastGraduationYear', path, 1900, 3000);
  return school;
}

/** O relație între doi wrestleri. */
export function parseRelationship(raw: unknown, path: string): Relationship {
  const o = obj(raw, path);
  const rel: Relationship = {
    aId: str(o, 'aId', path),
    bId: str(o, 'bId', path),
    type: oneOf<RelationshipType>(o, 'type', RELATIONSHIP_TYPES, path),
  };
  if (rel.aId === rel.bId) fail(path, 'a relationship needs two different wrestlers');
  if (rel.type === 'Personal') {
    const level = num(o, 'level', path, -3, 3);
    if (level === 0 || !Number.isInteger(level)) fail(`${path}.level`, 'must be -3..-1 or 1..3');
    rel.level = level;
  }
  return rel;
}


/** Arhiva istoriei (Faza W1), din salvări și pachete. */
export function parseHistory(raw: unknown, path = 'history'): HistoryArchive {
  const o = obj(raw, path);
  const list = (key: string) => (o[key] === undefined ? [] : arr(o[key], `${path}.${key}`));
  const matches = list('matches').map((m, i): ArchivedMatch => {
    const p = `${path}.matches[${i}]`;
    const x = obj(m, p);
    const winnerId = typeof x.winnerId === 'string' ? x.winnerId : undefined;
    const titleId = typeof x.titleId === 'string' ? x.titleId : undefined;
    return {
      promotionId: str(x, 'promotionId', p),
      showId: str(x, 'showId', p),
      showName: str(x, 'showName', p),
      week: num(x, 'week', p, 0, 100_000),
      rating: num(x, 'rating', p, 0, 100),
      participantIds: idList(x.participantIds, `${p}.participantIds`),
      ...(winnerId ? { winnerId } : {}),
      ...(titleId ? { titleId } : {}),
    };
  });
  const shows = list('shows').map((s, i): ArchivedShow => {
    const p = `${path}.shows[${i}]`;
    const x = obj(s, p);
    return {
      id: str(x, 'id', p),
      promotionId: str(x, 'promotionId', p),
      name: str(x, 'name', p),
      week: num(x, 'week', p, 0, 100_000),
      type: oneOf(x, 'type', SHOW_TYPES, p),
      rating: num(x, 'rating', p, 0, 100),
      attendance: num(x, 'attendance', p, 0, 10_000_000),
      revenue: num(x, 'revenue', p, -MAX_MONEY, MAX_MONEY),
    };
  });
  const feuds = list('feuds').map((f, i): ArchivedFeud => {
    const p = `${path}.feuds[${i}]`;
    const x = obj(f, p);
    const [a, b] = idList(x.wrestlerIds, `${p}.wrestlerIds`);
    if (a === undefined || b === undefined) fail(`${p}.wrestlerIds`, 'expected two wrestler ids');
    const allies = x.allies === undefined ? undefined : arr(x.allies, `${p}.allies`).map((side, j) => idList(side, `${p}.allies[${j}]`));
    return {
      id: str(x, 'id', p),
      promotionId: str(x, 'promotionId', p),
      wrestlerIds: [a, b],
      ...(allies && allies.length === 2 ? { allies: [allies[0] ?? [], allies[1] ?? []] as [string[], string[]] } : {}),
      startedWeek: num(x, 'startedWeek', p, 0, 100_000),
      endedWeek: num(x, 'endedWeek', p, 0, 100_000),
      peakHeat: num(x, 'peakHeat', p, 0, 100),
      segments: num(x, 'segments', p, 0, 100_000),
      avgRating: num(x, 'avgRating', p, 0, 100),
      blowOff: x.blowOff === true,
      titleIds: x.titleIds === undefined ? [] : idList(x.titleIds, `${p}.titleIds`),
      score: num(x, 'score', p, 0, 1000),
    };
  });
  const legends = list('legends').map((l, i): Legend => {
    const p = `${path}.legends[${i}]`;
    const x = obj(l, p);
    return { wrestlerId: str(x, 'wrestlerId', p), promotionId: str(x, 'promotionId', p), sinceWeek: num(x, 'sinceWeek', p, 0, 100_000) };
  });
  const rivalries = list('rivalries').map((r, i): Rivalry => {
    const p = `${path}.rivalries[${i}]`;
    const x = obj(r, p);
    const opt = (key: string) => optionalNum(x, key, p, 0, 100_000);
    const recognizedWeek = opt('recognizedWeek');
    const revivals = opt('revivals');
    const lastRevivalWeek = opt('lastRevivalWeek');
    return {
      aId: str(x, 'aId', p),
      bId: str(x, 'bId', p),
      points: num(x, 'points', p, 0, 100_000),
      matches: num(x, 'matches', p, 0, 100_000),
      ratingSum: num(x, 'ratingSum', p, 0, 10_000_000),
      bestRating: num(x, 'bestRating', p, 0, 100),
      titleMatches: num(x, 'titleMatches', p, 0, 100_000),
      firstWeek: num(x, 'firstWeek', p, 0, 100_000),
      lastWeek: num(x, 'lastWeek', p, 0, 100_000),
      ...(recognizedWeek !== undefined ? { recognizedWeek } : {}),
      ...(revivals !== undefined ? { revivals } : {}),
      ...(lastRevivalWeek !== undefined ? { lastRevivalWeek } : {}),
    };
  });
  return { matches, shows, feuds, legends, ...(o.rivalries !== undefined ? { rivalries } : {}) };
}
