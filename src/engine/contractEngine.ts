import type { ContractLength, ContractOffer, ContractType, OfferOutcome } from '@/types/contract';
import type { Contract, Promotion, PushLevel, Wrestler } from '@/types/game';

/** Constantele pentru negocieri (CLAUDE.md §8, Faza 4). */
export const CONTRACTS = {
  /** Cererea lunară de bază: base + popularity*30 + starQuality*8 + momentum*5, apoi multiplicatori. */
  base: 200,
  popularityRate: 30,
  starQualityRate: 8,
  momentumRate: 5,
  push: {
    'Main Event': 1.5,
    'Upper Midcard': 1.25,
    Midcard: 1,
    Opener: 0.8,
    Jobber: 0.6,
  } satisfies Record<PushLevel, number>,
  /** PayPerAppearance cere mai mult pe lună (e plătit doar când apare). */
  type: { Exclusive: 1, PayPerAppearance: 1.3 } satisfies Record<ContractType, number>,
  /** Contractele lungi oferă siguranță: wrestlerul acceptă mai puțin. */
  length: { 13: 1.1, 26: 1, 52: 0.95, 104: 0.9 } satisfies Record<ContractLength, number>,
  /** Fiecare punct de prestigiu peste 50 scade cererea cu 0.3% (și invers). */
  prestigePerPoint: 0.003,
  lowMorale: 40,
  lowMoraleMultiplier: 1.15,
  highMorale: 80,
  highMoraleMultiplier: 0.95,
  roundTo: 50,
  minWage: 300,
  /** Oferta / cerere: >= 1 acceptat, >= 0.85 contraofertă, >= 0.7 refuz, sub 0.7 insultă. */
  counterRatio: 0.85,
  insultRatio: 0.7,
  /** După o insultă: nu mai negociază 2 săptămâni, morala scade cu 5. */
  insultLockWeeks: 2,
  insultMorale: -5,
  /** Intervalul afișat jucătorului în jurul cererii reale. */
  rumourSpread: 0.1,
  /** Sub atâtea săptămâni rămase, contractul e marcat „expiră curând”. */
  expiringSoonWeeks: 8,
} as const;

function roundWage(value: number): number {
  return Math.max(CONTRACTS.minWage, Math.round(value / CONTRACTS.roundTo) * CONTRACTS.roundTo);
}

/** Salariul lunar cerut de un wrestler pentru anumite condiții. */
export function askingWage(
  wrestler: Wrestler,
  promotion: Promotion,
  type: ContractType,
  lengthWeeks: ContractLength,
): number {
  const raw =
    CONTRACTS.base +
    wrestler.popularity * CONTRACTS.popularityRate +
    wrestler.entertainment.starQuality * CONTRACTS.starQualityRate +
    wrestler.momentum * CONTRACTS.momentumRate;
  const morale =
    wrestler.morale < CONTRACTS.lowMorale
      ? CONTRACTS.lowMoraleMultiplier
      : wrestler.morale >= CONTRACTS.highMorale
        ? CONTRACTS.highMoraleMultiplier
        : 1;
  const prestige = 1 - (promotion.prestige - 50) * CONTRACTS.prestigePerPoint;
  return roundWage(
    raw * CONTRACTS.push[wrestler.push] * CONTRACTS.type[type] * CONTRACTS.length[lengthWeeks] * morale * prestige,
  );
}

/** Intervalul aproximativ afișat jucătorului (cererea reală e la mijloc). */
export function rumouredRange(asking: number): [number, number] {
  return [roundWage(asking * (1 - CONTRACTS.rumourSpread)), roundWage(asking * (1 + CONTRACTS.rumourSpread))];
}

/** Răspunsul wrestlerului la o ofertă. `currentWeek` = săptămâna absolută curentă. */
export function evaluateOffer(
  offer: ContractOffer,
  wrestler: Wrestler,
  promotion: Promotion,
  currentWeek: number,
): OfferOutcome {
  const asking = askingWage(wrestler, promotion, offer.type, offer.lengthWeeks);
  const ratio = offer.wagePerMonth / asking;
  if (ratio >= 1) return { kind: 'accepted', asking };
  if (ratio >= CONTRACTS.counterRatio) return { kind: 'countered', asking, counterWage: asking };
  if (ratio >= CONTRACTS.insultRatio) return { kind: 'rejected', asking };
  return { kind: 'insulted', asking, lockedUntilWeek: currentWeek + CONTRACTS.insultLockWeeks };
}

/** True dacă wrestlerul refuză să negocieze în săptămâna curentă. */
export function isLocked(lockedUntilWeek: number | undefined, currentWeek: number): boolean {
  return lockedUntilWeek !== undefined && currentWeek < lockedUntilWeek;
}

/**
 * Semnează (sau reînnoiește) contractul cu promoția: înlocuiește contractul existent al wrestlerului
 * cu promoția respectivă. Contractul acoperă săptămânile `currentWeek .. currentWeek + length - 1`.
 */
export function signContract(
  contracts: readonly Contract[],
  wrestlerId: string,
  promotionId: string,
  offer: ContractOffer,
  currentWeek: number,
): Contract[] {
  const contract: Contract = {
    id: `c-${wrestlerId}-${currentWeek}`,
    wrestlerId,
    promotionId,
    type: offer.type,
    wagePerMonth: offer.wagePerMonth,
    expiresWeek: currentWeek + offer.lengthWeeks - 1,
  };
  return [...contracts.filter((c) => !(c.wrestlerId === wrestlerId && c.promotionId === promotionId)), contract];
}

/**
 * Final de săptămână: contractele care s-au încheiat în `finishedWeek` (sau mai devreme) expiră.
 * Salariile pe săptămâna respectivă se plătesc înainte de apel.
 */
export function expireContracts(
  contracts: readonly Contract[],
  finishedWeek: number,
): { contracts: Contract[]; expired: Contract[] } {
  return {
    contracts: contracts.filter((c) => c.expiresWeek > finishedWeek),
    expired: contracts.filter((c) => c.expiresWeek <= finishedWeek),
  };
}

/** Săptămânile rămase dintr-un contract, inclusiv cea curentă. */
export function weeksRemaining(contract: Contract, currentWeek: number): number {
  return Math.max(0, contract.expiresWeek - currentWeek + 1);
}

/** Id-urile wrestlerilor cu contract la promoție. */
export function signedIds(contracts: readonly Contract[], promotionId: string): Set<string> {
  return new Set(contracts.filter((c) => c.promotionId === promotionId).map((c) => c.wrestlerId));
}

/** Id-urile wrestlerilor cu contract la orice promoție (restul sunt agenți liberi). */
export function contractedIds(contracts: readonly Contract[]): Set<string> {
  return new Set(contracts.map((c) => c.wrestlerId));
}
