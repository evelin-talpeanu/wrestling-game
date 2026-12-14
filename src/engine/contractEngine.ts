import type { ContractLength, ContractOffer, ContractType, OfferOutcome } from '@/types/contract';
import type { Contract, Promotion, Wrestler, ContractClauses } from '@/types/game';
import { CLAUSES, CONTRACTS, MORALE, SIZE } from './balance';
import { homeRegion, popularityIn } from './regionEngine';
import { perceptionOf } from './sizeEngine';
import { personalityOf } from './personality';

export { CONTRACTS } from './balance';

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
  const greed = personalityOf(wrestler) === 'MoneyDriven' ? MORALE.moneyDrivenWage : 1;
  // Percepția: un star mai mare decât compania cere mai mult, un necunoscut mai puțin (popularitatea din regiunea ei).
  const perception = SIZE.wage[perceptionOf(popularityIn(wrestler, homeRegion(promotion)), promotion.prestige)];
  return roundWage(
    raw * CONTRACTS.push[wrestler.push] * CONTRACTS.type[type] * CONTRACTS.length[lengthWeeks] * morale * prestige * greed * perception,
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
  rivalWage = 0,
): OfferOutcome {
  // Faza 18: o ofertă rivală (licitație) ridică cererea cel puțin la nivelul ei.
  // Clauzele: wrestlerul cere mai puțin în schimbul lor; prima de semnare intră în valoarea ofertei.
  const asking = Math.max(Math.round(askingWage(wrestler, promotion, offer.type, offer.lengthWeeks) * clauseFactor(offer.clauses)), rivalWage);
  const ratio = offerValue(offer) / asking;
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
    ...(hasClauses(offer.clauses) ? { clauses: { ...offer.clauses } } : {}),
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

/**
 * Rupe legăturile manager–client care nu mai sunt valide (Faza 10): managerul nu mai există sau cei doi
 * nu mai au contract la aceeași promoție (unul a plecat, a devenit agent liber sau a semnat în altă parte).
 * Funcție pură: wrestlerii neschimbați sunt păstrați ca referință.
 */
export function releaseManagers(wrestlers: readonly Wrestler[], contracts: readonly Contract[]): Wrestler[] {
  const promotionOf = new Map(contracts.map((c) => [c.wrestlerId, c.promotionId]));
  const exists = new Set(wrestlers.map((w) => w.id));
  return wrestlers.map((w) => {
    if (w.managerId === undefined) return w;
    const own = promotionOf.get(w.id);
    const managers = promotionOf.get(w.managerId);
    if (exists.has(w.managerId) && own !== undefined && own === managers) return w;
    const { managerId: _released, ...rest } = w;
    return rest;
  });
}

// ─── Clauze (după TEW IX) ────────────────────────────────────────────────────

/** Cât reduce clauzele cererea salarială: creative control ×0.85, iron clad ×0.9. */
export function clauseFactor(clauses: ContractClauses | undefined): number {
  return (clauses?.creativeControl ? CLAUSES.creativeControlFactor : 1) * (clauses?.ironClad ? CLAUSES.ironCladFactor : 1);
}

/** Valoarea lunară a unei oferte: salariul plus prima de semnare împărțită pe lunile contractului (cu 10% în plus). */
export function offerValue(offer: Pick<ContractOffer, 'wagePerMonth' | 'lengthWeeks' | 'clauses'>): number {
  const months = (offer.lengthWeeks * 12) / 52;
  return offer.wagePerMonth + ((offer.clauses?.signingBonus ?? 0) * CLAUSES.signingBonusPremium) / months;
}

/** Are contractul vreo clauză? */
export function hasClauses(clauses: ContractClauses | undefined): clauses is ContractClauses {
  return !!clauses && (clauses.creativeControl === true || clauses.ironClad === true || (clauses.signingBonus ?? 0) > 0);
}

/**
 * Clauzele pe care le acordă AI-ul (după TEW IX): creative control unui Major Star (față de prestigiul promoției),
 * iron clad unui wrestler cu popularitate `>= 70` (ca să nu-l piardă). Salariul scade cu factorul clauzelor.
 */
export function aiClausesFor(wrestler: Wrestler, promotion: Promotion): ContractClauses | undefined {
  const clauses: ContractClauses = {};
  if (perceptionOf(popularityIn(wrestler, homeRegion(promotion)), promotion.prestige) === 'MajorStar') clauses.creativeControl = true;
  if (wrestler.popularity >= CLAUSES.aiIronCladPopularity) clauses.ironClad = true;
  return hasClauses(clauses) ? clauses : undefined;
}

/** O ofertă AI exclusivă: cererea × factorul clauzelor acordate, cu clauzele în contract. */
export function aiOffer(wrestler: Wrestler, promotion: Promotion, lengthWeeks: ContractLength): ContractOffer {
  const clauses = aiClausesFor(wrestler, promotion);
  return {
    type: 'Exclusive',
    wagePerMonth: roundWage(askingWage(wrestler, promotion, 'Exclusive', lengthWeeks) * clauseFactor(clauses)),
    lengthWeeks,
    ...(clauses ? { clauses } : {}),
  };
}
