import type { Contract, Promotion, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { DEVELOPMENT } from './balance';
import { potentialOf } from './skillEngine';

export { DEVELOPMENT } from './balance';

/**
 * Developmental (ca child companies din TEW IX): o filială (`Promotion.parentId`) e o promoție AI care își
 * rulează singură show-urile, dar nu are bani proprii (profitul și pierderea ei trec la mamă) și nu semnează
 * pe nimeni: mama trimite wrestleri acolo (contractul trece la filială) și îi aduce înapoi.
 */

/** Filialele unei promoții. */
export function childrenOf(promotions: readonly Promotion[], parentId: string): Promotion[] {
  return promotions.filter((p) => p.parentId === parentId);
}

/** Promoția-mamă a unei filiale (sau promoția însăși). */
export function rootOf(promotions: readonly Promotion[], promotionId: string): string {
  return promotions.find((p) => p.id === promotionId)?.parentId ?? promotionId;
}

/** Contractul unui wrestler la o promoție sau la una dintre filialele ei. */
export function familyContract(
  contracts: readonly Contract[],
  promotions: readonly Promotion[],
  wrestlerId: string,
  parentId: string,
): Contract | undefined {
  const family = new Set([parentId, ...childrenOf(promotions, parentId).map((p) => p.id)]);
  return contracts.find((c) => c.wrestlerId === wrestlerId && family.has(c.promotionId));
}

/** Mută contractul unui wrestler de la o promoție la alta din aceeași familie (aceleași condiții). */
export function moveContract(contracts: readonly Contract[], wrestlerId: string, from: string, to: string): Contract[] {
  return contracts.map((c) => (c.wrestlerId === wrestlerId && c.promotionId === from ? { ...c, promotionId: to } : c));
}

/**
 * Filialele nu au bani proprii: la final de săptămână, soldul fiecărei filiale (profitul sau pierderea
 * săptămânii) trece la mamă, iar filiala rămâne la 0. Returnează și cât a primit fiecare mamă.
 */
export function settleChildFinances(promotions: readonly Promotion[]): { promotions: Promotion[]; transfers: Record<string, number> } {
  const transfers: Record<string, number> = {};
  for (const p of promotions) {
    if (p.parentId !== undefined && p.money !== 0) transfers[p.parentId] = (transfers[p.parentId] ?? 0) + p.money;
  }
  return {
    transfers,
    promotions: promotions.map((p) => {
      if (p.parentId !== undefined) return p.money === 0 ? p : { ...p, money: 0 };
      const amount = transfers[p.id];
      return amount === undefined ? p : { ...p, money: p.money + amount };
    }),
  };
}

const SKILLS = ['brawling', 'technical', 'aerial', 'psychology', 'selling', 'stamina'] as const;

/**
 * Antrenamentul săptămânal la filiale: fiecare wrestler cu contract la o filială, neaccidentat, are șansa
 * `youngChance` (până la 23 de ani) sau `midChance` (până la 28) de +1 la o abilitate de ring aleasă la întâmplare,
 * fără să treacă de `trainingCap`. Peste 28 de ani antrenamentul nu mai aduce nimic.
 */
export function developmentTraining(
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  promotions: readonly Promotion[],
  rng: Rng = Math.random,
): { wrestlers: Wrestler[]; improved: string[] } {
  const children = new Set(promotions.filter((p) => p.parentId !== undefined).map((p) => p.id));
  const atChild = new Set(contracts.filter((c) => children.has(c.promotionId)).map((c) => c.wrestlerId));
  const improved: string[] = [];
  const next = wrestlers.map((w) => {
    if (!atChild.has(w.id) || w.injury || w.retired) return w;
    const chance = w.age <= DEVELOPMENT.youngUntil ? DEVELOPMENT.youngChance : w.age <= DEVELOPMENT.midUntil ? DEVELOPMENT.midChance : 0;
    if (chance === 0 || rng() >= chance) return w;
    const cap = Math.min(DEVELOPMENT.trainingCap, potentialOf(w));
    const open = SKILLS.filter((s) => s === 'stamina' ? w.inRing[s] < DEVELOPMENT.trainingCap : w.inRing[s] < cap);
    const skill = open[Math.floor(rng() * open.length)];
    if (skill === undefined) return w;
    improved.push(w.id);
    return { ...w, inRing: { ...w.inRing, [skill]: w.inRing[skill] + 1 } };
  });
  return { wrestlers: next, improved };
}

/**
 * Mișcările AI între mamă și filială, la începutul săptămânii (doar promoțiile AI cu filiale):
 * - aduce în rosterul principal cel mai popular wrestler al filialei cu popularitate `>= callUpPopularity`;
 * - trimite la filială cel mai tânăr wrestler din rosterul principal de cel mult `sendDownMaxAge` ani cu
 *   popularitate `< sendDownPopularity`, cât timp filiala are sub `childRosterTarget` wrestleri.
 * Cel mult o mișcare de fiecare fel pe săptămână și filială.
 */
export function aiDevelopmentMoves(
  promotions: readonly Promotion[],
  playerPromotionId: string,
  wrestlers: readonly Wrestler[],
  input: readonly Contract[],
  week: number,
): { contracts: Contract[]; events: WorldEvent[] } {
  let contracts = [...input];
  const events: WorldEvent[] = [];
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const rosterOf = (promotionId: string) =>
    contracts
      .filter((c) => c.promotionId === promotionId)
      .map((c) => byId.get(c.wrestlerId))
      .filter((w): w is Wrestler => w !== undefined && !w.retired);
  for (const child of promotions) {
    const parentId = child.parentId;
    if (parentId === undefined || parentId === playerPromotionId) continue;
    const star = rosterOf(child.id)
      .filter((w) => w.popularity >= DEVELOPMENT.callUpPopularity && !w.injury)
      .toSorted((a, b) => b.popularity - a.popularity)[0];
    if (star) {
      contracts = moveContract(contracts, star.id, child.id, parentId);
      events.push({ week, promotionId: parentId, wrestlerId: star.id, kind: 'calledUp' });
    }
    if (rosterOf(child.id).length < DEVELOPMENT.childRosterTarget) {
      const prospect = rosterOf(parentId)
        .filter((w) => w.age <= DEVELOPMENT.sendDownMaxAge && w.popularity < DEVELOPMENT.sendDownPopularity && w.id !== star?.id)
        .toSorted((a, b) => a.age - b.age || a.popularity - b.popularity)[0];
      if (prospect) {
        contracts = moveContract(contracts, prospect.id, parentId, child.id);
        events.push({ week, promotionId: parentId, wrestlerId: prospect.id, kind: 'sentDown' });
      }
    }
  }
  return { contracts, events };
}
