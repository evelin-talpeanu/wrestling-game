import type { Contract, Promotion, Show, ShowRival, TalentLoan } from '@/types/game';
import type { Rng } from '@/types/simulation';
import { COMPANIES } from './balance';
import { weeklyWage } from './progressionEngine';

export { COMPANIES } from './balance';

export type CompanyStance = 'War' | 'Hostile' | 'Neutral' | 'Friendly' | 'Alliance' | 'Family';
export type CompanyRelations = Record<string, number>;

/** Cheia unei perechi de companii (id-uri sortate). */
export function relationKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const rootOf = (promotions: readonly Pick<Promotion, 'id' | 'parentId'>[], id: string) => promotions.find((p) => p.id === id)?.parentId ?? id;

/** Relația dintre două companii (filialele moștenesc relațiile mamei; familia = 100). */
export function relationOf(relations: CompanyRelations | undefined, promotions: readonly Pick<Promotion, 'id' | 'parentId'>[], a: string, b: string): number {
  const ra = rootOf(promotions, a);
  const rb = rootOf(promotions, b);
  if (ra === rb) return 100;
  return relations?.[relationKey(ra, rb)] ?? 0;
}

export function stanceOf(level: number, family = false): CompanyStance {
  if (family) return 'Family';
  if (level <= COMPANIES.war) return 'War';
  if (level <= COMPANIES.hostile) return 'Hostile';
  if (level >= COMPANIES.alliance) return 'Alliance';
  if (level >= COMPANIES.friendly) return 'Friendly';
  return 'Neutral';
}

/** Schimbă relația dintre două companii (rădăcinile lor), limitată la -100..100. */
export function adjustRelation(
  relations: CompanyRelations | undefined,
  promotions: readonly Pick<Promotion, 'id' | 'parentId'>[],
  a: string,
  b: string,
  delta: number,
): CompanyRelations {
  const ra = rootOf(promotions, a);
  const rb = rootOf(promotions, b);
  if (ra === rb || delta === 0) return { ...relations };
  const key = relationKey(ra, rb);
  return { ...relations, [key]: Math.max(-100, Math.min(100, Math.round((relations?.[key] ?? 0) + delta))) };
}

/** Război: un show concurent al dușmanului contează ca având prestigiu ×1.5 (Faza 19, `rivalShare`). */
export function warRival(
  rival: ShowRival | undefined,
  promotionId: string,
  relations: CompanyRelations | undefined,
  promotions: readonly Pick<Promotion, 'id' | 'parentId'>[],
): ShowRival | undefined {
  if (!rival) return rival;
  const atWar = relationOf(relations, promotions, promotionId, rival.promotionId) <= COMPANIES.war;
  return atWar ? { ...rival, prestige: Math.round(rival.prestige * COMPANIES.warRivalFactor) } : rival;
}

/** Taxa unui împrumut: 2 salarii săptămânale ale contractului, minim $500; din familie, gratuit. */
export function loanFee(contract: Contract, family: boolean): number {
  if (family) return 0;
  return Math.max(COMPANIES.minLoanFee, weeklyWage(contract) * COMPANIES.loanWeeks);
}

/** Poate jucătorul împrumuta wrestlerul? Returnează motivul refuzului sau taxa. */
export function loanQuote(
  wrestlerId: string,
  playerPromotionId: string,
  contracts: readonly Contract[],
  promotions: readonly Promotion[],
  relations: CompanyRelations | undefined,
  loans: readonly TalentLoan[],
  week: number,
): { fee: number; fromPromotionId: string } | string {
  const contract = contracts.find((c) => c.wrestlerId === wrestlerId && c.promotionId !== playerPromotionId);
  if (!contract) return 'Only wrestlers under contract elsewhere can be borrowed.';
  if (contracts.some((c) => c.wrestlerId === wrestlerId && c.promotionId === playerPromotionId)) return 'Already on your roster.';
  if (loans.some((l) => l.wrestlerId === wrestlerId && l.week === week)) return 'Already borrowed this week.';
  const family = rootOf(promotions, contract.promotionId) === rootOf(promotions, playerPromotionId);
  const level = relationOf(relations, promotions, playerPromotionId, contract.promotionId);
  if (!family && level < COMPANIES.friendly) return 'They only lend to friendly companies.';
  return { fee: loanFee(contract, family), fromPromotionId: contract.promotionId };
}

/** Wrestlerii împrumutați de jucător în săptămâna dată (pot fi programați ca și cum ar avea contract). */
export function loanedIds(loans: readonly TalentLoan[] | undefined, week: number): Set<string> {
  return new Set((loans ?? []).filter((l) => l.week === week).map((l) => l.wrestlerId));
}

/**
 * Evoluția săptămânală a relațiilor:
 * - un wrestler care a trecut de la o companie la alta (din afara familiei) → -10;
 * - show-uri principale ale unor companii diferite în aceeași zi și regiune → -1 pentru fiecare;
 * - un împrumut folosit în show-urile săptămânii → +3 cu compania care l-a dat;
 * - fiecare relație are 25% șansă să se apropie cu 1 de 0.
 */
export function weeklyRelations(
  input: {
    relations: CompanyRelations | undefined;
    promotions: readonly Promotion[];
    contractsBefore: readonly Contract[];
    contractsAfter: readonly Contract[];
    shows: readonly Show[];
    loans: readonly TalentLoan[];
    week: number;
  },
  rng: Rng = Math.random,
): CompanyRelations {
  const { promotions } = input;
  let rel: CompanyRelations = { ...input.relations };
  for (const key of Object.keys(rel).sort()) {
    const v = rel[key] ?? 0;
    if (v !== 0 && rng() < COMPANIES.driftChance) rel[key] = v > 0 ? v - 1 : v + 1;
  }
  const before = new Map<string, Set<string>>();
  for (const c of input.contractsBefore) before.set(c.wrestlerId, new Set([...(before.get(c.wrestlerId) ?? []), c.promotionId]));
  for (const c of input.contractsAfter) {
    const old = before.get(c.wrestlerId);
    if (!old || old.has(c.promotionId)) continue;
    for (const from of old) {
      if (rootOf(promotions, from) !== rootOf(promotions, c.promotionId)) rel = adjustRelation(rel, promotions, from, c.promotionId, COMPANIES.poachPenalty);
    }
  }
  for (const show of input.shows) {
    if (show.rival && show.type !== 'House') rel = adjustRelation(rel, promotions, show.promotionId, show.rival.promotionId, COMPANIES.clashPenalty);
  }
  const appeared = new Set(input.shows.flatMap((s) => s.segments.flatMap((seg) => [...seg.participantIds, ...(seg.runInId ? [seg.runInId] : [])])));
  for (const loan of input.loans) {
    if (loan.week !== input.week || !appeared.has(loan.wrestlerId)) continue;
    const borrower = input.shows.find((s) => s.segments.some((seg) => seg.participantIds.includes(loan.wrestlerId)))?.promotionId;
    if (borrower) rel = adjustRelation(rel, promotions, borrower, loan.fromPromotionId, COMPANIES.loanBonus);
  }
  return rel;
}
