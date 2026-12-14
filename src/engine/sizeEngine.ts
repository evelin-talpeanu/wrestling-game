import { COMPANY_SIZES, type CompanySize, type Contract, type Perception, type Promotion, type Segment, type Wrestler } from '@/types/game';
import { SIZE } from './balance';

export { SIZE } from './balance';

export const SIZE_LABELS: Record<CompanySize, string> = {
  Insignificant: 'Insignificant',
  Tiny: 'Tiny',
  Small: 'Small',
  Medium: 'Medium',
  Big: 'Big',
  Huge: 'Huge',
  Titanic: 'Titanic',
};

export const PERCEPTION_LABELS: Record<Perception, string> = {
  MajorStar: 'Major Star',
  Star: 'Star',
  WellKnown: 'Well Known',
  Recognisable: 'Recognisable',
  Unknown: 'Unknown',
};

/** Mărimea unei companii după prestigiu. */
export function companySize(promotion: Pick<Promotion, 'prestige'>): CompanySize {
  let size: CompanySize = 'Insignificant';
  for (const s of COMPANY_SIZES) if (promotion.prestige >= SIZE.minPrestige[s]) size = s;
  return size;
}

/** Rosterul minim al mărimii. */
export function rosterMinimum(size: CompanySize): number {
  return SIZE.rosterMinimum[size];
}

/**
 * Percepția unui wrestler cu popularitatea dată față de o companie cu prestigiul dat:
 * Major Star peste prestigiu + 6, Star >= 90%, Well Known >= 75%, Recognisable >= 50%, altfel Unknown.
 */
export function perceptionOf(popularity: number, prestige: number): Perception {
  if (popularity > prestige + SIZE.majorStarAbove) return 'MajorStar';
  if (popularity >= prestige * SIZE.starRatio) return 'Star';
  if (popularity >= prestige * SIZE.wellKnownRatio) return 'WellKnown';
  if (popularity >= prestige * SIZE.recognisableRatio) return 'Recognisable';
  return 'Unknown';
}

/** Rangul unei percepții (Unknown 0 … Major Star 4), pentru medii. */
const RANK: Record<Perception, number> = { Unknown: 0, Recognisable: 1, WellKnown: 2, Star: 3, MajorStar: 4 };

/**
 * Main Event-ul (ultimul segment) al unui show: dacă participanții sunt în medie Unknown pentru companie
 * (rang mediu sub 0.5), publicul nu-i crede main eventeri (`-3`). `wrestlers` au popularitatea din regiunea show-ului.
 */
export function mainEventPerceptionModifier(
  segment: Segment,
  isMainEvent: boolean,
  wrestlers: readonly Wrestler[],
  prestige: number,
): { modifier: number; note?: string } {
  if (!isMainEvent) return { modifier: 0 };
  const ranks = segment.participantIds
    .map((id) => wrestlers.find((w) => w.id === id))
    .filter((w): w is Wrestler => w !== undefined)
    .map((w) => RANK[perceptionOf(w.popularity, prestige)]);
  if (ranks.length === 0) return { modifier: 0 };
  const avg = ranks.reduce((a, b) => a + b, 0) / ranks.length;
  if (avg >= 0.5) return { modifier: 0 };
  return { modifier: SIZE.unknownMainEvent, note: `The crowd didn't buy them as main eventers (${SIZE.unknownMainEvent}).` };
}

/**
 * Pragul minim de roster, la final de săptămână: o promoție (nu filială, nu Insignificant) cu mai puțini wrestleri
 * neretrași sub contract (ea și filialele ei) decât minimul mărimii pierde 1 prestigiu. Returnează promoțiile noi și
 * id-urile celor penalizate.
 */
export function applyRosterMinimum(
  promotions: readonly Promotion[],
  contracts: readonly Contract[],
  wrestlers: readonly Wrestler[],
): { promotions: Promotion[]; shortIds: string[] } {
  const active = new Set(wrestlers.filter((w) => !w.retired).map((w) => w.id));
  const shortIds: string[] = [];
  const next = promotions.map((p) => {
    if (p.parentId !== undefined) return p;
    const family = new Set([p.id, ...promotions.filter((c) => c.parentId === p.id).map((c) => c.id)]);
    const count = new Set(contracts.filter((c) => family.has(c.promotionId) && active.has(c.wrestlerId)).map((c) => c.wrestlerId)).size;
    if (count >= rosterMinimum(companySize(p))) return p;
    shortIds.push(p.id);
    return { ...p, prestige: Math.max(0, p.prestige - 1) };
  });
  return { promotions: next, shortIds };
}

/** Câți wrestleri are o promoție (cu filialele) și câți îi trebuie. */
export function rosterStatus(
  promotion: Promotion,
  promotions: readonly Promotion[],
  contracts: readonly Contract[],
  wrestlers: readonly Wrestler[],
): { count: number; minimum: number } {
  const active = new Set(wrestlers.filter((w) => !w.retired).map((w) => w.id));
  const family = new Set([promotion.id, ...promotions.filter((c) => c.parentId === promotion.id).map((c) => c.id)]);
  const count = new Set(contracts.filter((c) => family.has(c.promotionId) && active.has(c.wrestlerId)).map((c) => c.wrestlerId)).size;
  return { count, minimum: promotion.parentId ? 0 : rosterMinimum(companySize(promotion)) };
}
