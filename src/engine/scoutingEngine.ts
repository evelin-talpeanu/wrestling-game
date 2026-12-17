import type { Contract, ExtraSkills, Promotion, RegionId, StaffMember, Wrestler } from '@/types/game';
import { REGION_IDS } from '@/types/game';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { SCOUTING } from './balance';
import { homeRegion, popularityIn } from './regionEngine';
import { potentialOf, skillsOf } from './skillEngine';

/** Abilitățile din cardul Career (Faza W6: se văd tot după cât se știe). */
const EXTRA_KEYS: Record<keyof ExtraSkills, true> = { basics: true, consistency: true, safety: true, toughness: true, acting: true, experience: true, respect: true };

export { SCOUTING };

/** Ce poate fi văzut sau ascuns la un wrestler. */
export type ScoutedAttr =
  | 'brawling'
  | 'technical'
  | 'aerial'
  | 'psychology'
  | 'selling'
  | 'stamina'
  | 'mic'
  | 'charisma'
  | 'starQuality'
  | 'potential'
  | keyof ExtraSkills;

export function trueValue(w: Wrestler, attr: ScoutedAttr): number {
  if (attr === 'potential') return potentialOf(w);
  if (attr in EXTRA_KEYS) return skillsOf(w)[attr as keyof ExtraSkills];
  if (attr === 'mic' || attr === 'charisma' || attr === 'starQuality') return w.entertainment[attr];
  return w.inRing[attr as keyof Wrestler['inRing']];
}

/** Regiunea de acasă a unui wrestler: a promoției cu care are contract, altfel cea în care e cel mai popular. */
export function homeOfWrestler(w: Wrestler, contracts: readonly Contract[], promotions: readonly Promotion[]): RegionId {
  const c = contracts.find((x) => x.wrestlerId === w.id);
  const p = c ? promotions.find((x) => x.id === c.promotionId) : undefined;
  if (p) return homeRegion(p);
  return REGION_IDS.reduce((best, r) => (popularityIn(w, r) > popularityIn(w, best) ? r : best), REGION_IDS[0] as RegionId);
}

/**
 * Cât știe jucătorul despre un wrestler (0-100): ai lui (`own`) se știu complet; ceilalți cel puțin cât îi face
 * cunoscuți faima (`popularitate × 0.8`), sau cât au aflat scoutii.
 */
export function knowledgeOf(w: Wrestler, scouting: Readonly<Record<string, number>> | undefined, own: boolean): number {
  if (own) return 100;
  return Math.min(100, Math.max(Math.round(w.popularity * SCOUTING.fameFactor), scouting?.[w.id] ?? 0));
}

/** Un număr stabil în [0, 1) pentru un text (deplasarea intervalului, ca adevărul să nu fie mereu la mijloc). */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

export type Estimate = { kind: 'exact'; value: number } | { kind: 'range'; low: number; high: number } | { kind: 'unknown' };

/**
 * Ce vede jucătorul: exact de la cunoaștere 90; sub 20 nimic; între ele un interval de lățime
 * `(100 - cunoaștere) × 0.4`, care conține mereu valoarea reală. Potențialul se vede abia de la 60.
 */
export function estimate(w: Wrestler, attr: ScoutedAttr, knowledge: number): Estimate {
  const value = trueValue(w, attr);
  if (knowledge >= SCOUTING.exactAt) return { kind: 'exact', value };
  if (knowledge < SCOUTING.unknownBelow || (attr === 'potential' && knowledge < SCOUTING.potentialAt)) return { kind: 'unknown' };
  const width = Math.max(1, Math.round((100 - knowledge) * SCOUTING.rangePerPoint));
  const below = Math.round(width * hash01(`${w.id}:${attr}`));
  const low = Math.max(0, value - below);
  return { kind: 'range', low, high: Math.min(100, low + width) };
}

export function estimateText(e: Estimate): string {
  if (e.kind === 'exact') return String(e.value);
  if (e.kind === 'range') return `${e.low}–${e.high}`;
  return '?';
}

/** Mijlocul estimării (pentru sortare și bare); `undefined` dacă nu se știe nimic. */
export function estimateMid(e: Estimate): number | undefined {
  if (e.kind === 'exact') return e.value;
  if (e.kind === 'range') return Math.round((e.low + e.high) / 2);
  return undefined;
}

export interface ScoutingInput {
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  promotions: readonly Promotion[];
  staff: readonly StaffMember[];
  playerPromotionId: string;
  /** Wrestlerii din familia jucătorului (se știu deja). */
  ownIds: ReadonlySet<string>;
  scouting: Readonly<Record<string, number>> | undefined;
  targets: readonly string[];
  week: number;
}

export function scoutsOf(staff: readonly StaffMember[], promotionId: string): StaffMember[] {
  return staff.filter((s) => s.role === 'Scout' && s.promotionId === promotionId);
}

export function scoutRegion(scout: StaffMember, promotions: readonly Promotion[]): RegionId {
  if (scout.region) return scout.region;
  const p = promotions.find((x) => x.id === scout.promotionId);
  return p ? homeRegion(p) : 'NorthAmerica';
}

/** Câștigul unui scout pe săptămână pentru un wrestler (×1.5 în regiunea lui). */
export function scoutGain(scout: StaffMember, scoutHome: RegionId, wrestlerHome: RegionId): number {
  const base = SCOUTING.targetBase + scout.skill / SCOUTING.targetSkillDivisor;
  return Math.round(base * (scoutHome === wrestlerHome ? SCOUTING.homeBonus : 1));
}

/**
 * Săptămâna scoutilor jucătorului: fiecare țintă urmărită primește câștigul celui mai potrivit scout (cel mai mare);
 * fiecare scout mai observă la întâmplare 3 wrestleri din regiunea lui, cu jumătate din câștig. Când un talent
 * ascuns (potențial `>= 75`, cel mult 25 de ani) ajunge la cunoaștere 60, apare știrea `scouted`.
 * Ținte: cel mult 3 pe scout; cele din roster sau retrase ies din listă.
 */
export function weeklyScouting(input: ScoutingInput, rng: Rng = Math.random): { scouting: Record<string, number>; targets: string[]; events: WorldEvent[] } {
  const scouts = scoutsOf(input.staff, input.playerPromotionId);
  const byId = new Map(input.wrestlers.map((w) => [w.id, w]));
  const targets = input.targets
    .filter((id) => !input.ownIds.has(id) && byId.get(id) && !byId.get(id)?.retired)
    .slice(0, scouts.length * SCOUTING.targetsPerScout);
  if (scouts.length === 0) return { scouting: { ...input.scouting }, targets, events: [] };
  const next: Record<string, number> = { ...input.scouting };
  const before = (w: Wrestler) => knowledgeOf(w, input.scouting, false);
  const add = (w: Wrestler, gain: number) => {
    next[w.id] = Math.min(100, Math.max(knowledgeOf(w, next, false), next[w.id] ?? 0) + gain);
  };
  const homes = new Map(input.wrestlers.map((w) => [w.id, homeOfWrestler(w, input.contracts, input.promotions)]));
  const regions = new Map(scouts.map((s) => [s.id, scoutRegion(s, input.promotions)]));

  for (const id of targets) {
    const w = byId.get(id);
    if (!w) continue;
    const home = homes.get(id) as RegionId;
    add(w, Math.max(...scouts.map((s) => scoutGain(s, regions.get(s.id) as RegionId, home))));
  }
  for (const s of scouts) {
    const region = regions.get(s.id) as RegionId;
    const pool = input.wrestlers.filter((w) => !w.retired && !input.ownIds.has(w.id) && homes.get(w.id) === region && knowledgeOf(w, next, false) < 100);
    for (let i = 0; i < SCOUTING.sweepCount && pool.length > 0; i++) {
      const [w] = pool.splice(Math.floor(rng() * pool.length), 1);
      if (w) add(w, Math.round(scoutGain(s, region, region) / 2));
    }
  }

  const events: WorldEvent[] = [];
  for (const w of input.wrestlers) {
    if (input.ownIds.has(w.id) || w.age > SCOUTING.gemAge || potentialOf(w) < SCOUTING.gemPotential) continue;
    if (before(w) < SCOUTING.potentialAt && knowledgeOf(w, next, false) >= SCOUTING.potentialAt)
      events.push({ week: input.week, promotionId: input.playerPromotionId, wrestlerId: w.id, kind: 'scouted' });
  }
  return { scouting: next, targets, events };
}
