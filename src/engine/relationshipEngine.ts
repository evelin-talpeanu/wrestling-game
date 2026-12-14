import type { Contract, Relationship, Segment, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import { RELATIONSHIPS } from './balance';
import { sidesOf } from './sidesEngine';
import { ageLearningFactor, potentialOf, skillsOf } from './skillEngine';

export { RELATIONSHIPS } from './balance';

export const PERSONAL_LABELS: Record<number, string> = {
  [-3]: 'Hatred',
  [-2]: 'Hostility',
  [-1]: 'Strong Dislike',
  1: 'Friendship',
  2: 'Deep Friendship',
  3: 'Like Family',
};

/** Textul unei relații, din perspectiva lui `selfId`. */
export function relationshipLabel(r: Relationship, selfId: string): string {
  if (r.type === 'Personal') return PERSONAL_LABELS[r.level ?? 1] ?? 'Friendship';
  if (r.type === 'Mentor') return r.aId === selfId ? 'Mentor of' : 'Trained by';
  return r.type;
}

const involves = (r: Relationship, id: string) => r.aId === id || r.bId === id;
export const otherOf = (r: Relationship, id: string) => (r.aId === id ? r.bId : r.aId);
const samePair = (r: Relationship, a: string, b: string) => (r.aId === a && r.bId === b) || (r.aId === b && r.bId === a);

/** Relațiile unui wrestler. */
export function relationsOf(relationships: readonly Relationship[], id: string): Relationship[] {
  return relationships.filter((r) => involves(r, id));
}

/** Bună (+1), rea (-n) sau neutră (0): familia, cuplul, prietenia și mentoratul sunt bune. */
export function relationValue(r: Relationship): number {
  if (r.type === 'Personal') return r.level ?? 0;
  return 1;
}

/**
 * Moralul săptămânal din relațiile cu colegii din aceeași promoție (`colleagues` = id-urile lor):
 * relațiile bune +1 fiecare (cel mult +2), cele rele `level` (cel mult -3); izolat (2+ rele, nicio bună) încă -2.
 */
export function relationshipMorale(id: string, colleagues: ReadonlySet<string>, relationships: readonly Relationship[]): number {
  let good = 0;
  let bad = 0;
  let badCount = 0;
  for (const r of relationships) {
    if (!involves(r, id) || !colleagues.has(otherOf(r, id))) continue;
    const v = relationValue(r);
    if (v > 0) good += 1;
    else {
      bad += v;
      badCount += 1;
    }
  }
  const isolated = good === 0 && badCount >= RELATIONSHIPS.isolationMinNegative ? RELATIONSHIPS.isolationPenalty : 0;
  return Math.min(good, RELATIONSHIPS.moralePositiveMax) + Math.max(bad, RELATIONSHIPS.moraleNegativeMax) + isolated;
}

/** Parteneri pe aceeași latură a unui meci: prieteni, familie sau cuplu +1, antipatie -2 (cel mult ±2). */
export function partnersModifier(segment: Segment, relationships: readonly Relationship[] | undefined): { modifier: number; notes: string[] } {
  if (!relationships || relationships.length === 0 || segment.type !== 'Match') return { modifier: 0, notes: [] };
  let total = 0;
  const notes: string[] = [];
  for (const side of sidesOf(segment)) {
    for (let i = 0; i < side.length; i++) {
      for (let j = i + 1; j < side.length; j++) {
        const a = side[i] as string;
        const b = side[j] as string;
        const r = relationships.find((x) => samePair(x, a, b) && x.type !== 'Mentor');
        if (!r) continue;
        const v = relationValue(r);
        if (v > 0) total += RELATIONSHIPS.partnersGood;
        else {
          total += RELATIONSHIPS.partnersBad;
          notes.push('Partners who dislike each other did not work well together.');
        }
      }
    }
  }
  return { modifier: Math.max(-RELATIONSHIPS.segmentMax, Math.min(RELATIONSHIPS.segmentMax, total)), notes };
}

const RING = ['brawling', 'technical', 'aerial', 'psychology', 'selling'] as const;

/**
 * Mentoratul săptămânal: un protejat sănătos, în aceeași promoție cu mentorul, are șansa `12% × factorul de vârstă`
 * de +1 la abilitatea de ring (sau basics) unde mentorul îl întrece cel mai mult, fără să treacă de potențial.
 */
export function mentorTraining(
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  relationships: readonly Relationship[],
  rng: Rng = Math.random,
): { wrestlers: Wrestler[]; taught: { mentorId: string; protegeId: string; skill: string }[] } {
  const promotionOf = new Map(contracts.map((c) => [c.wrestlerId, c.promotionId]));
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const taught: { mentorId: string; protegeId: string; skill: string }[] = [];
  const updated = new Map<string, Wrestler>();
  for (const r of relationships) {
    if (r.type !== 'Mentor') continue;
    const mentor = byId.get(r.aId);
    const protege = updated.get(r.bId) ?? byId.get(r.bId);
    if (!mentor || !protege || mentor.retired || protege.retired || protege.injury) continue;
    const at = promotionOf.get(protege.id);
    if (!at || promotionOf.get(mentor.id) !== at) continue;
    if (rng() >= RELATIONSHIPS.mentorChance * ageLearningFactor(protege.age)) continue;
    const cap = potentialOf(protege);
    let best: { skill: string; gap: number } | undefined;
    for (const k of RING) {
      const gap = mentor.inRing[k] - protege.inRing[k];
      if (gap > 0 && protege.inRing[k] < cap && (!best || gap > best.gap)) best = { skill: k, gap };
    }
    const basicsGap = skillsOf(mentor).basics - skillsOf(protege).basics;
    if (basicsGap > 0 && skillsOf(protege).basics < cap && (!best || basicsGap > best.gap)) best = { skill: 'basics', gap: basicsGap };
    if (!best) continue;
    const next =
      best.skill === 'basics'
        ? { ...protege, skills: { ...protege.skills, basics: skillsOf(protege).basics + 1 } }
        : { ...protege, inRing: { ...protege.inRing, [best.skill]: protege.inRing[best.skill as (typeof RING)[number]] + 1 } };
    updated.set(protege.id, next);
    taught.push({ mentorId: mentor.id, protegeId: protege.id, skill: best.skill });
  }
  return { wrestlers: wrestlers.map((w) => updated.get(w.id) ?? w), taught };
}

/** Poate deveni `mentorId` mentorul lui `protegeId`? (vârstă, experiență, fără alt mentor, nu e deja relație). */
export function canMentor(mentor: Wrestler, protege: Wrestler, relationships: readonly Relationship[]): string | null {
  if (mentor.id === protege.id) return 'Pick two different wrestlers.';
  if (mentor.age < RELATIONSHIPS.mentorMinAge || skillsOf(mentor).experience < RELATIONSHIPS.mentorMinExperience)
    return `A mentor needs to be ${RELATIONSHIPS.mentorMinAge}+ with experience ${RELATIONSHIPS.mentorMinExperience}+.`;
  if (protege.age > RELATIONSHIPS.protegeMaxAge) return `Only wrestlers up to ${RELATIONSHIPS.protegeMaxAge} take a mentor.`;
  if (relationships.some((r) => r.type === 'Mentor' && r.bId === protege.id)) return `${protege.name} already has a mentor.`;
  if (relationships.some((r) => samePair(r, mentor.id, protege.id) && relationValue(r) < 0)) return 'They do not get along.';
  return null;
}

/** Pune sau scoate o relație de mentorat. */
export function setMentor(relationships: readonly Relationship[], mentorId: string, protegeId: string, on: boolean): Relationship[] {
  const rest = relationships.filter((r) => !(r.type === 'Mentor' && r.aId === mentorId && r.bId === protegeId));
  return on ? [...rest, { aId: mentorId, bId: protegeId, type: 'Mentor' }] : rest;
}

/**
 * Evoluția săptămânală, în fiecare promoție (`promotionIds` în ordine):
 * - fiecare relație personală dintre colegi are 3% șansă să se schimbe cu 1: în sus dacă amândoi au moral `>= 60`,
 *   în jos dacă unul are sub 35 (la 0 dispare);
 * - o pereche nouă de colegi, la întâmplare, are 10% șansă să devină prieteni (moral mediu `>= 50`) sau să nu se placă.
 * Familia, cuplurile și mentoratul nu se schimbă.
 */
export function evolveRelationships(
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  relationships: readonly Relationship[],
  rng: Rng = Math.random,
): { relationships: Relationship[]; formed: Relationship[] } {
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const promotionOf = new Map(contracts.map((c) => [c.wrestlerId, c.promotionId]));
  const out: Relationship[] = [];
  for (const r of relationships) {
    const a = byId.get(r.aId);
    const b = byId.get(r.bId);
    const together = a && b && promotionOf.get(a.id) !== undefined && promotionOf.get(a.id) === promotionOf.get(b.id);
    if (r.type !== 'Personal' || !together || rng() >= RELATIONSHIPS.driftChance) {
      out.push(r);
      continue;
    }
    const up = a.morale >= RELATIONSHIPS.goodMorale && b.morale >= RELATIONSHIPS.goodMorale;
    const down = a.morale < RELATIONSHIPS.badMorale || b.morale < RELATIONSHIPS.badMorale;
    let level = r.level ?? 1;
    if (up) level += 1;
    else if (down) level -= 1;
    level = Math.max(-3, Math.min(3, level));
    if (level !== 0) out.push({ ...r, level });
  }
  // Cupluri noi din prieteniile apropiate dintre colegi.
  const inRomance = new Set(out.filter((r) => r.type === 'Romance').flatMap((r) => [r.aId, r.bId]));
  const romanceAge = (w: Wrestler | undefined) => w !== undefined && w.age >= RELATIONSHIPS.romanceMinAge && w.age <= RELATIONSHIPS.romanceMaxAge;
  const formed: Relationship[] = [];
  for (let i = 0; i < out.length; i++) {
    const r = out[i] as Relationship;
    if (r.type !== 'Personal' || (r.level ?? 0) < RELATIONSHIPS.romanceMinLevel || inRomance.has(r.aId) || inRomance.has(r.bId)) continue;
    const a = byId.get(r.aId);
    const b = byId.get(r.bId);
    const together = a && b && promotionOf.get(a.id) !== undefined && promotionOf.get(a.id) === promotionOf.get(b.id);
    if (!together || !romanceAge(a) || !romanceAge(b) || rng() >= RELATIONSHIPS.romanceChance) continue;
    const romance: Relationship = { aId: r.aId, bId: r.bId, type: 'Romance' };
    out[i] = romance;
    formed.push(romance);
    inRomance.add(r.aId);
    inRomance.add(r.bId);
  }
  const rosters = new Map<string, Wrestler[]>();
  for (const w of wrestlers) {
    const p = promotionOf.get(w.id);
    if (p && !w.retired) rosters.set(p, [...(rosters.get(p) ?? []), w]);
  }
  for (const [, roster] of [...rosters.entries()].toSorted(([a], [b]) => a.localeCompare(b))) {
    if (roster.length < 2 || rng() >= RELATIONSHIPS.newPairChance) continue;
    const i = Math.floor(rng() * roster.length);
    let j = Math.floor(rng() * (roster.length - 1));
    if (j >= i) j += 1;
    const a = roster[i] as Wrestler;
    const b = roster[j] as Wrestler;
    if (out.some((r) => samePair(r, a.id, b.id))) continue;
    const rel: Relationship = { aId: a.id, bId: b.id, type: 'Personal', level: (a.morale + b.morale) / 2 >= 50 ? 1 : -1 };
    out.push(rel);
    formed.push(rel);
  }
  return { relationships: out, formed };
}

/** Relațiile cu wrestleri care nu există se scot (pachete, salvări). */
export function cleanRelationships(relationships: readonly Relationship[], wrestlers: readonly Pick<Wrestler, 'id'>[]): Relationship[] {
  const ids = new Set(wrestlers.map((w) => w.id));
  return relationships.filter((r) => ids.has(r.aId) && ids.has(r.bId));
}
