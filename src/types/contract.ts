import type { Contract, ContractClauses } from './game';

export type ContractType = Contract['type'];

/** Duratele de contract permise, în săptămâni. */
export const CONTRACT_LENGTHS = [13, 26, 52, 104] as const;
export type ContractLength = (typeof CONTRACT_LENGTHS)[number];

export interface ContractOffer {
  type: ContractType;
  wagePerMonth: number;
  lengthWeeks: ContractLength;
  clauses?: ContractClauses;
}

export type OfferOutcome =
  | { kind: 'accepted'; asking: number }
  | { kind: 'countered'; asking: number; counterWage: number }
  | { kind: 'rejected'; asking: number }
  /** Oferta a fost o insultă: wrestlerul nu mai negociază până în `lockedUntilWeek`. */
  | { kind: 'insulted'; asking: number; lockedUntilWeek: number };

/**
 * O ofertă a unei promoții AI (Faza 18): pentru un agent liber (licitație) sau pentru un wrestler al altei
 * promoții al cărui contract expiră curând. Contracte exclusive, pe 52 de săptămâni.
 */
export interface RivalOffer {
  wrestlerId: string;
  promotionId: string;
  wagePerMonth: number;
  sinceWeek: number;
}
