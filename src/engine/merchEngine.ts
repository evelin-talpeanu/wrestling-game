import type { Contract, Promotion, Wrestler } from '@/types/game';
import { MERCH } from './balance';

export { MERCH } from './balance';

export type MerchLevel = (typeof MERCH.levels)[number];

/** Nivelul de merchandising al promoției (lipsă = Basic). */
export function merchLevelOf(p: Pick<Promotion, 'merchLevel'>): number {
  const level = p.merchLevel ?? MERCH.defaultLevel;
  return Math.max(0, Math.min(MERCH.levels.length - 1, Math.round(level)));
}

export function merchInfo(level: number): MerchLevel {
  return MERCH.levels[level] ?? (MERCH.levels[MERCH.defaultLevel] as MerchLevel);
}

/** Cât se înmulțesc vânzările de la show-uri. */
export function showMerchFactor(p: Pick<Promotion, 'merchLevel'>): number {
  return merchInfo(merchLevelOf(p)).showFactor;
}

/** Cei mai populari wrestleri sub contract la promoție (vedetele de pe tricouri). */
export function topSellers(promotionId: string, wrestlers: readonly Wrestler[], contracts: readonly Contract[]): Wrestler[] {
  const ids = new Set(contracts.filter((c) => c.promotionId === promotionId).map((c) => c.wrestlerId));
  return wrestlers
    .filter((w) => ids.has(w.id) && !w.retired)
    .toSorted((a, b) => b.popularity - a.popularity)
    .slice(0, MERCH.topSellers);
}

/** Vânzările online săptămânale la un nivel: `media popularității vedetelor × prestige × online`. */
export function onlineSales(level: number, prestige: number, sellers: readonly Wrestler[]): number {
  const info = merchInfo(level);
  if (info.online === 0 || sellers.length === 0) return 0;
  // Fiecare vedetă vinde după popularitate × gimmick (rating 0-100 → ×0.8..×1.2).
  const avg = sellers.reduce((sum, w) => sum + sellerPull(w), 0) / sellers.length;
  return Math.round(avg * prestige * info.online);
}

export interface WeeklyMerch {
  online: number;
  cost: number;
}

/** Merchandisingul săptămânii: vânzări online minus costul nivelului, pentru fiecare promoție (filialele nu au). */
export function weeklyMerch(
  promotions: readonly Promotion[],
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
): { promotions: Promotion[]; results: Record<string, WeeklyMerch> } {
  const results: Record<string, WeeklyMerch> = {};
  const next = promotions.map((p) => {
    if (p.parentId) return p;
    const level = merchLevelOf(p);
    const online = onlineSales(level, p.prestige, topSellers(p.id, wrestlers, contracts));
    const cost = merchInfo(level).weeklyCost;
    if (online === 0 && cost === 0) return p;
    results[p.id] = { online, cost };
    return { ...p, money: p.money + online - cost };
  });
  return { promotions: next, results };
}

/** Costul trecerii la un nivel: urcarea costă `setupWeeks` săptămâni din costul noului nivel, coborârea nimic. */
export function merchChangeCost(from: number, to: number): number {
  return to > from ? merchInfo(to).weeklyCost * MERCH.setupWeeks : 0;
}

/** Schimbarea nivelului (validată: prestigiu minim, bani pentru pornire). */
export function changeMerchLevel(promotion: Promotion, to: number): { promotion: Promotion; cost: number } | string {
  if (!Number.isInteger(to) || to < 0 || to >= MERCH.levels.length) return 'Unknown merchandise level.';
  const info = merchInfo(to);
  const from = merchLevelOf(promotion);
  if (to === from) return 'That is already your level.';
  if (to > from && promotion.prestige < info.minPrestige) return `${info.name} needs prestige ${info.minPrestige}.`;
  const cost = merchChangeCost(from, to);
  if (cost > promotion.money) return 'Not enough money to set it up.';
  return { promotion: { ...promotion, merchLevel: to, money: promotion.money - cost }, cost };
}

/**
 * AI: fiecare promoție AI (nu filialele, nu jucătorul) urcă la cel mai mare nivel permis la care vânzările online
 * acoperă costul, dacă are de 3 ori costul de pornire; coboară cu un nivel când costul îl depășește pe cel câștigat.
 */
export function aiMerchMoves(
  promotions: readonly Promotion[],
  playerPromotionId: string,
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
): Promotion[] {
  return promotions.map((p) => {
    if (p.id === playerPromotionId || p.parentId) return p;
    const sellers = topSellers(p.id, wrestlers, contracts);
    const pays = (level: number) => onlineSales(level, p.prestige, sellers) >= merchInfo(level).weeklyCost && p.prestige >= merchInfo(level).minPrestige;
    const current = merchLevelOf(p);
    let target = current;
    for (let level = MERCH.levels.length - 1; level > current; level--) {
      if (pays(level) && p.money >= merchChangeCost(current, level) * MERCH.aiMoneyCover) {
        target = level;
        break;
      }
    }
    if (target === current && current > MERCH.defaultLevel && !pays(current)) target = current - 1;
    if (target === current) return p;
    return { ...p, merchLevel: target, money: p.money - merchChangeCost(current, target) };
  });
}

/** Cât „trage” un wrestler la vânzări: popularitatea × factorul gimmick-ului (rating 50 = ×1). */
export function sellerPull(w: Wrestler): number {
  return w.popularity * (MERCH.gimmickBase + (w.gimmick?.rating ?? 50) / MERCH.gimmickDivisor);
}

/** Vânzările online ale săptămânii, pe fiecare vedetă (împărțite după cât trage fiecare). */
export function salesByWrestler(level: number, prestige: number, sellers: readonly Wrestler[]): { wrestler: Wrestler; amount: number }[] {
  const total = onlineSales(level, prestige, sellers);
  const pull = sellers.reduce((sum, w) => sum + sellerPull(w), 0);
  return sellers.map((w) => ({ wrestler: w, amount: pull > 0 ? Math.round((total * sellerPull(w)) / pull) : 0 }));
}
