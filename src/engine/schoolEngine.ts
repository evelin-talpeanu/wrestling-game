import { ALIGNMENTS, REGION_IDS, type Contract, type Promotion, type RegionId, type Relationship, type TrainingSchool, type Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { RELATIONSHIPS, SCHOOLS } from './balance';
import { askingWage, signContract } from './contractEngine';
import { overallPopularity } from './regionEngine';

export { SCHOOLS } from './balance';

/** Nume ficționale pentru absolvenți (combinate la întâmplare). */
const FIRST = [
  'Ash', 'Bram', 'Cade', 'Dara', 'Eli', 'Fenna', 'Gage', 'Hale', 'Isla', 'Jory', 'Kira', 'Lane', 'Mika', 'Nash', 'Orla',
  'Pax', 'Quill', 'Rena', 'Sully', 'Tova', 'Uri', 'Vale', 'Wren', 'Xan', 'Yara', 'Zed', 'Bea', 'Cole', 'Dov', 'Ember',
  'Fox', 'Greer', 'Hollis', 'Ivo', 'Juno', 'Knox', 'Lio', 'Maren', 'Nico', 'Oona',
];
const LAST = [
  'Ashby', 'Brightwater', 'Coldwell', 'Dunmore', 'Everhart', 'Fairbairn', 'Galloway', 'Hartigan', 'Ironside', 'Jessop',
  'Kettering', 'Larkspur', 'Morrow', 'Northcott', 'Oakhurst', 'Pembrook', 'Quarry', 'Redfern', 'Stonebridge', 'Thornbury',
  'Underhill', 'Vantage', 'Westbrook', 'Yarrow', 'Zephyr', 'Blackwood', 'Cinder', 'Driscoll', 'Emberly', 'Foxley',
];

const clamp = (v: number, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(v)));
const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)] ?? (list[0] as T);
const spread = (rng: Rng, width: number) => (rng() * 2 - 1) * width;

/** Costul săptămânal al unei școli: `500 + facility × 200 + training × 300`. */
export function schoolWeeklyCost(s: Pick<TrainingSchool, 'facility' | 'training'>): number {
  return SCHOOLS.costBase + s.facility * SCHOOLS.costPerFacility + s.training * SCHOOLS.costPerTraining;
}

/** Cât plătește pe săptămână fiecare promoție: dojo-ul propriu întreg, afilierile 25%. */
export function schoolCosts(schools: readonly TrainingSchool[]): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (id: string, amount: number) => (out[id] = (out[id] ?? 0) + amount);
  for (const s of schools) {
    const cost = schoolWeeklyCost(s);
    if (s.ownerId) add(s.ownerId, cost);
    for (const a of s.affiliateIds ?? []) add(a, Math.round(cost * SCHOOLS.affiliateShare));
  }
  return out;
}

/** Plătește școlile: scade costurile săptămânii din banii promoțiilor. */
export function paySchools(promotions: readonly Promotion[], schools: readonly TrainingSchool[]): { promotions: Promotion[]; paid: Record<string, number> } {
  const paid = schoolCosts(schools);
  return { paid, promotions: promotions.map((p) => (paid[p.id] ? { ...p, money: p.money - (paid[p.id] ?? 0) } : p)) };
}

/** Un absolvent nou al școlii (abilități după nivelul de antrenament, popularitate mică acasă). */
export function generateGraduate(school: TrainingSchool, id: string, week: number, rng: Rng): Wrestler {
  const ring = () => clamp(SCHOOLS.ringBase + school.training * SCHOOLS.ringPerTraining + spread(rng, SCHOOLS.ringSpread), 5, 90);
  const ent = () => clamp(SCHOOLS.entBase + school.training * SCHOOLS.entPerTraining + spread(rng, SCHOOLS.entSpread), 5, 90);
  const name = `${pick(FIRST, rng)} ${pick(LAST, rng)}`;
  const age = SCHOOLS.minAge + Math.floor(rng() * (SCHOOLS.maxAge - SCHOOLS.minAge + 1));
  const home = clamp(SCHOOLS.popularityMin + rng() * SCHOOLS.popularitySpread);
  const regionalPopularity: Partial<Record<RegionId, number>> = {};
  for (const r of REGION_IDS) regionalPopularity[r] = r === school.region ? home : Math.round(home / 2);
  const inRing = { brawling: ring(), technical: ring(), aerial: ring(), psychology: clamp(ring() - 10, 5), selling: ring(), stamina: clamp(ring() + 15, 5) };
  const best = Math.max(inRing.brawling, inRing.technical, inRing.aerial, inRing.psychology, inRing.selling);
  const potential = Math.max(
    best,
    Math.min(95, Math.round(SCHOOLS.potentialBase + school.training * SCHOOLS.potentialPerTraining + rng() * SCHOOLS.potentialSpread)),
  );
  const w: Wrestler = {
    id,
    name,
    age,
    alignment: pick(ALIGNMENTS, rng),
    push: 'Jobber',
    inRing,
    entertainment: { mic: ent(), charisma: ent(), starQuality: ent() },
    popularity: home,
    momentum: 50,
    fatigue: 0,
    morale: 70,
    wear: 0,
    gimmick: { name: 'Rookie', rating: 40, sinceWeek: week },
    regionalPopularity,
    skills: { experience: 2 + Math.floor(rng() * 6), basics: clamp(30 + school.training * 8 + spread(rng, 8)) },
    potential,
    trainedAt: school.id,
  };
  return { ...w, popularity: overallPopularity(w) };
}

export interface GraduationInput {
  schools: readonly TrainingSchool[];
  promotions: readonly Promotion[];
  playerPromotionId: string;
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  year: number;
  week: number;
}

export interface GraduationOutcome {
  schools: TrainingSchool[];
  wrestlers: Wrestler[];
  contracts: Contract[];
  firstRefusal: Record<string, { promotionId: string; untilWeek: number }>;
  events: WorldEvent[];
  /** Rude noi: absolvenții care au un părinte sau frate în lume (relații Family). */
  relationships: Relationship[];
}

/**
 * Absolvenții anului (la anul nou, o dată pe an și școală): fiecare școală scoate `facility × 2` wrestleri.
 * - Dojo AI: proprietarul îi semnează pe toți (la filiala lui dacă are una), exclusiv, 52 de săptămâni, la cerere.
 * - Dojo-ul jucătorului sau o școală la care jucătorul e afiliat: jucătorul are drept de prim refuz 8 săptămâni
 *   (AI-ul nu-i poate semna în acest timp).
 * - Școală cu afiliați AI: primul afiliat îi semnează pe cei cu potențial `>= 70`, dacă își permite (6 salarii).
 * - Restul devin agenți liberi. Funcție pură (cu `rng`).
 */
export function graduateYear(input: GraduationInput, rng: Rng = Math.random): GraduationOutcome {
  const { promotions, playerPromotionId, year, week } = input;
  let contracts = [...input.contracts];
  const added: Wrestler[] = [];
  const events: WorldEvent[] = [];
  const firstRefusal: GraduationOutcome['firstRefusal'] = {};
  const relationships: Relationship[] = [];
  const ids = new Set(input.wrestlers.map((w) => w.id));
  const destination = (promotionId: string) => promotions.find((p) => p.parentId === promotionId)?.id ?? promotionId;

  const schools = input.schools.map((school) => {
    if ((school.lastGraduationYear ?? -Infinity) >= year) return school;
    const count = school.facility * SCHOOLS.graduatesPerFacility;
    for (let i = 1; i <= count; i++) {
      let id = `w-grad-${year}-${school.id.replace(/^sch-/, '')}-${i}`;
      while (ids.has(id)) id += 'x';
      ids.add(id);
      const generated = generateGraduate(school, id, week, rng);
      // Rude noi: uneori absolventul e ruda unui wrestler activ și îi poartă numele de familie.
      const veterans = input.wrestlers.filter((x) => !x.retired && x.name.includes(' '));
      const relative = veterans.length > 0 && rng() < RELATIONSHIPS.graduateFamilyChance ? veterans[Math.floor(rng() * veterans.length)] : undefined;
      const w = relative ? { ...generated, name: `${generated.name.split(' ')[0]} ${relative.name.split(' ').slice(1).join(' ')}` } : generated;
      if (relative) relationships.push({ aId: relative.id, bId: w.id, type: 'Family' });
      added.push(w);
      const playerHas = school.ownerId === playerPromotionId || (school.affiliateIds ?? []).includes(playerPromotionId);
      const aiOwner = school.ownerId !== undefined && school.ownerId !== playerPromotionId ? school.ownerId : undefined;
      const aiAffiliate = (school.affiliateIds ?? []).find((a) => a !== playerPromotionId);
      const signer = aiOwner ?? (!playerHas && aiAffiliate && (w.potential ?? 0) >= 70 ? aiAffiliate : undefined);
      const signerPromotion = promotions.find((p) => p.id === signer);
      if (signerPromotion) {
        const at = destination(signerPromotion.id);
        const wage = askingWage(w, signerPromotion, 'Exclusive', 52);
        if (aiOwner || signerPromotion.money >= wage * 6) {
          contracts = signContract(contracts, w.id, at, { type: 'Exclusive', wagePerMonth: wage, lengthWeeks: 52 }, week);
          events.push({ week, promotionId: at, wrestlerId: w.id, kind: 'graduated', schoolId: school.id });
          continue;
        }
      }
      if (playerHas) firstRefusal[w.id] = { promotionId: playerPromotionId, untilWeek: week + SCHOOLS.firstRefusalWeeks - 1 };
      events.push({ week, promotionId: playerHas ? playerPromotionId : '', wrestlerId: w.id, kind: 'graduated', schoolId: school.id });
    }
    return { ...school, lastGraduationYear: year };
  });
  return { schools, wrestlers: [...input.wrestlers, ...added], contracts, firstRefusal, events, relationships };
}

/** Absolvenții rezervați jucătorului în săptămâna dată (dreptul de prim refuz încă valabil). */
export function reservedFor(firstRefusal: Record<string, { promotionId: string; untilWeek: number }> | undefined, week: number): Set<string> {
  return new Set(Object.entries(firstRefusal ?? {}).filter(([, r]) => r.untilWeek >= week).map(([id]) => id));
}

/** Dreptul de prim refuz expirat se șterge. */
export function pruneFirstRefusal(
  firstRefusal: Record<string, { promotionId: string; untilWeek: number }> | undefined,
  week: number,
): Record<string, { promotionId: string; untilWeek: number }> {
  return Object.fromEntries(Object.entries(firstRefusal ?? {}).filter(([, r]) => r.untilWeek >= week));
}

/** Afiliere / dezafiliere la o școală independentă. */
export function setAffiliation(schools: readonly TrainingSchool[], schoolId: string, promotionId: string, on: boolean): TrainingSchool[] {
  return schools.map((s) => {
    if (s.id !== schoolId || s.kind !== 'School') return s;
    const current = s.affiliateIds ?? [];
    const next = on ? [...new Set([...current, promotionId])] : current.filter((a) => a !== promotionId);
    const { affiliateIds: _a, ...rest } = s;
    return next.length > 0 ? { ...rest, affiliateIds: next } : rest;
  });
}

/** Un dojo nou al promoției (facility 3, training 2). */
export function newDojo(schools: readonly TrainingSchool[], promotion: Promotion, region: RegionId, name: string): TrainingSchool[] {
  let id = `sch-dojo-${promotion.id.replace(/^p-/, '')}`;
  while (schools.some((s) => s.id === id)) id += 'x';
  return [...schools, { id, name, region, kind: 'Dojo', facility: 3, training: 2, ownerId: promotion.id }];
}

/** Proprietarii și afiliații care nu (mai) există se scot (pachete, salvări vechi); un dojo fără proprietar devine școală. */
export function cleanSchools(schools: readonly TrainingSchool[], promotions: readonly Pick<Promotion, 'id'>[]): TrainingSchool[] {
  const ids = new Set(promotions.map((p) => p.id));
  return schools.map((s) => {
    const { ownerId, affiliateIds, ...rest } = s;
    const next: TrainingSchool = { ...rest };
    if (ownerId !== undefined && ids.has(ownerId)) next.ownerId = ownerId;
    else if (s.kind === 'Dojo') next.kind = 'School';
    const kept = (affiliateIds ?? []).filter((a) => ids.has(a));
    if (kept.length > 0 && next.kind === 'School') next.affiliateIds = kept;
    return next;
  });
}
