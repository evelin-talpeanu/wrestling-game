import { cleanRelationships } from '@/engine/relationshipEngine';
import { isoOfDay, parseIsoDate, weekOfDay } from '@/engine/calendar';
import type { Contract, Title } from '@/types/game';
import { type DataPack, PACK_FORMAT, PACK_VERSION } from '@/types/pack';
import type { GameData } from '@/types/save';
import {
  PLAYER_PROMOTION_ID,
  seedChemistry,
  seedStaff,
  seedSchools,
  seedRelationships,
  seedContracts,
  seedPromotions,
  seedTagTeams,
  seedTitles,
  seedWorld,
  seedWrestlers,
} from './index';
import { parseChemistry, parseContract, parseHistory, parseList, parsePromotion, parseRelationship, parseSchool, parseStaffMember, parseTagTeam, parseTitle, parseWrestler } from './parse';

/** Id-ul pachetului implicit (datele din seed, ficționale). */
export const DEFAULT_PACK_ID = 'default';

/** Pachetul implicit: baza de date a jocului. */
export function seedPack(): DataPack {
  return structuredClone({
    format: PACK_FORMAT,
    version: PACK_VERSION,
    id: DEFAULT_PACK_ID,
    name: 'Default world',
    description: 'The original fictional world.',
    startDate: seedWorld.startDate,
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: seedWrestlers,
    promotions: seedPromotions,
    contracts: seedContracts,
    titles: seedTitles,
    tagTeams: seedTagTeams,
    chemistry: seedChemistry,
    staff: seedStaff,
    schools: seedSchools,
    relationships: seedRelationships,
  });
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Citește un pachet (formă și câmpuri); aruncă eroare cu calea câmpului greșit. Legăturile se verifică în `packErrors`. */
export function parsePack(raw: unknown): DataPack {
  if (!isObj(raw) || raw.format !== PACK_FORMAT) throw new Error('Not a data pack (format must be "wrestling-game-pack").');
  if (typeof raw.version !== 'number' || raw.version > PACK_VERSION) throw new Error('Unsupported data pack version.');
  const text = (key: string) => {
    const v = raw[key];
    if (typeof v !== 'string' || v.trim() === '') throw new Error(`Invalid data pack: ${key} must be a non-empty string`);
    return v;
  };
  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    id: text('id'),
    name: text('name'),
    ...(typeof raw.description === 'string' ? { description: raw.description } : {}),
    startDate: text('startDate'),
    playerPromotionId: text('playerPromotionId'),
    wrestlers: parseList(raw.wrestlers, parseWrestler, 'wrestlers'),
    promotions: parseList(raw.promotions, parsePromotion, 'promotions'),
    contracts: parseList(raw.contracts, parseContract, 'contracts'),
    titles: parseList(raw.titles, parseTitle, 'titles'),
    tagTeams: parseList(raw.tagTeams ?? [], parseTagTeam, 'tagTeams'),
    chemistry: parseList(raw.chemistry ?? [], parseChemistry, 'chemistry'),
    ...(raw.staff !== undefined ? { staff: parseList(raw.staff, parseStaffMember, 'staff') } : {}),
    ...(raw.schools !== undefined ? { schools: parseList(raw.schools, parseSchool, 'schools') } : {}),
    ...(raw.relationships !== undefined ? { relationships: parseList(raw.relationships, parseRelationship, 'relationships') } : {}),
    ...(raw.history !== undefined ? { history: parseHistory(raw.history) } : {}),
  };
}

function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  return [...new Set(ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false))))];
}

/**
 * Erorile de coerență ale unui pachet (listă goală = se poate juca): id-uri unice, legături valide între
 * wrestleri, promoții, contracte, titluri, echipe și chimii, ponderile produsului, data de start.
 */
export function packErrors(pack: DataPack): string[] {
  const errors: string[] = [];
  const wrestlerIds = new Set(pack.wrestlers.map((w) => w.id));
  const promotionIds = new Set(pack.promotions.map((p) => p.id));
  const nameOf = (id: string) => pack.wrestlers.find((w) => w.id === id)?.name ?? id;

  if (pack.name.trim() === '') errors.push('The pack needs a name.');
  if (parseIsoDate(pack.startDate) === undefined) errors.push('Start date must be a date YYYY-MM-DD from 1990-01-01 on.');
  for (const [label, ids] of [
    ['wrestler', pack.wrestlers.map((w) => w.id)],
    ['promotion', pack.promotions.map((p) => p.id)],
    ['title', pack.titles.map((t) => t.id)],
    ['tag team', pack.tagTeams.map((t) => t.id)],
    ['contract', pack.contracts.map((c) => c.id)],
  ] as const) {
    for (const id of duplicates(ids)) errors.push(`Duplicate ${label} id "${id}".`);
  }
  if (pack.promotions.length === 0) errors.push('The pack needs at least one promotion.');
  if (!promotionIds.has(pack.playerPromotionId)) errors.push('The player promotion must be one of the promotions.');
  if (pack.wrestlers.some((w) => w.name.trim() === '')) errors.push('Every wrestler needs a name.');

  for (const p of pack.promotions) {
    if (p.name.trim() === '') errors.push(`Promotion "${p.id}" needs a name.`);
    if (p.parentId !== undefined) {
      const parent = pack.promotions.find((x) => x.id === p.parentId);
      if (!parent || parent.id === p.id) errors.push(`${p.name}: the parent promotion is not in the pack.`);
      else if (parent.parentId !== undefined) errors.push(`${p.name}: a developmental promotion cannot belong to another developmental one.`);
      if (p.id === pack.playerPromotionId) errors.push('The player promotion cannot be a developmental promotion.');
    }
    if (Math.abs(p.product.inRingWeight + p.product.popularityWeight - 1) > 0.01) {
      errors.push(`${p.name}: in-ring and popularity weights must add up to 1.`);
    }
  }

  for (const c of pack.contracts) {
    if (!wrestlerIds.has(c.wrestlerId)) errors.push(`Contract "${c.id}" is for a wrestler who is not in the pack.`);
    if (!promotionIds.has(c.promotionId)) errors.push(`Contract "${c.id}" is with a promotion that is not in the pack.`);
    if (c.expiresWeek < 1) errors.push(`${nameOf(c.wrestlerId)}: a contract must last at least until week 1.`);
  }
  for (const w of pack.wrestlers) {
    const own = pack.contracts.filter((c) => c.wrestlerId === w.id);
    if (own.some((c) => c.type === 'Exclusive') && own.length > 1) {
      errors.push(`${w.name} has an exclusive contract and another contract.`);
    }
    if (duplicates(own.map((c) => c.promotionId)).length > 0) errors.push(`${w.name} has two contracts with the same promotion.`);
    if (w.managerId !== undefined && !wrestlerIds.has(w.managerId)) errors.push(`${w.name}'s manager is not in the pack.`);
  }

  const signedAt = (id: string, promotionId: string) =>
    pack.contracts.some((c) => c.wrestlerId === id && c.promotionId === promotionId);
  for (const t of pack.titles) {
    if (!promotionIds.has(t.promotionId)) errors.push(`${t.name} belongs to a promotion that is not in the pack.`);
    const size = t.tier === 'Tag' ? 2 : 1;
    if (t.holderIds.length !== 0 && t.holderIds.length !== size) {
      errors.push(`${t.name} must be held by ${size} wrestler${size === 1 ? '' : 's'} or be vacant.`);
    }
    for (const id of t.holderIds) {
      if (!signedAt(id, t.promotionId)) errors.push(`${t.name}: ${nameOf(id)} has no contract with the title's promotion.`);
    }
  }
  for (const team of pack.tagTeams) {
    if (!promotionIds.has(team.promotionId)) errors.push(`${team.name} belongs to a promotion that is not in the pack.`);
    const [a, b] = team.wrestlerIds;
    if (a === b) errors.push(`${team.name} needs two different wrestlers.`);
    for (const id of team.wrestlerIds) if (!wrestlerIds.has(id)) errors.push(`${team.name}: wrestler "${id}" is not in the pack.`);
  }
  const staffIds = new Set<string>();
  for (const s of pack.staff ?? []) {
    if (staffIds.has(s.id)) errors.push(`Two staff members share the id ${s.id}.`);
    staffIds.add(s.id);
    if (s.promotionId !== undefined && !pack.promotions.some((p) => p.id === s.promotionId)) {
      errors.push(`${s.name} works for a promotion that is not in the pack.`);
    }
  }
  for (const r of pack.relationships ?? []) {
    if (!wrestlerIds.has(r.aId) || !wrestlerIds.has(r.bId)) errors.push(`A relationship (${r.aId} – ${r.bId}) names a wrestler that is not in the pack.`);
    if (r.aId === r.bId) errors.push(`A relationship needs two different wrestlers (${nameOf(r.aId)}).`);
  }
  for (const s of pack.schools ?? []) {
    if (s.ownerId !== undefined && !promotionIds.has(s.ownerId)) errors.push(`${s.name} belongs to a promotion that is not in the pack.`);
    if ((s.affiliateIds ?? []).some((a) => !promotionIds.has(a))) errors.push(`${s.name} has an affiliate that is not in the pack.`);
  }
  for (const c of pack.chemistry) {
    if (!wrestlerIds.has(c.wrestlerAId) || !wrestlerIds.has(c.wrestlerBId)) errors.push('A chemistry entry names a wrestler who is not in the pack.');
  }
  return errors;
}

/**
 * Lumea unui joc în curs, ca pachet (pentru a o edita sau a porni de la ea): contractele devin relative la
 * săptămâna curentă, titlurile păstrează doar domnia curentă, wrestlerii retrași rămân în afara pachetului.
 */
export function packFromGame(data: GameData, id: string, name: string): DataPack {
  const week = weekOfDay(data.currentDay);
  const wrestlers = data.wrestlers.filter((w) => !w.retired).map((w) => {
    const { injury: _i, ...rest } = w;
    return { ...rest, fatigue: 0 };
  });
  const kept = new Set(wrestlers.map((w) => w.id));
  const contracts: Contract[] = data.contracts
    .filter((c) => kept.has(c.wrestlerId))
    .map((c) => ({ ...c, expiresWeek: Math.max(1, c.expiresWeek - week + 1) }));
  const titles: Title[] = data.titles.map((t) => ({
    ...t,
    history: t.holderIds.length > 0 ? [{ holderIds: [...t.holderIds], wonWeek: 0, defenses: 0 }] : [],
  }));
  return structuredClone({
    format: PACK_FORMAT,
    version: PACK_VERSION,
    id,
    name,
    startDate: isoOfDay(data.currentDay),
    playerPromotionId: data.playerPromotionId,
    wrestlers,
    promotions: data.promotions.map((p) => {
      const { mediaDeals: _m, sponsors: _s, ...rest } = p;
      return rest;
    }),
    contracts,
    titles,
    tagTeams: data.tagTeams.filter((t) => t.wrestlerIds.every((x) => kept.has(x))),
    chemistry: data.chemistry.filter((c) => kept.has(c.wrestlerAId) && kept.has(c.wrestlerBId)),
    ...(data.staff ? { staff: structuredClone(data.staff) } : {}),
    ...(data.schools ? { schools: structuredClone(data.schools) } : {}),
    ...(data.relationships ? { relationships: cleanRelationships(structuredClone(data.relationships), wrestlers) } : {}),
    ...(data.history ? { history: structuredClone(data.history) } : {}),
  });
}
