import { companySize, rosterMinimum } from './sizeEngine';
import { potentialOf, yearlyRespect } from './skillEngine';
import type { RivalOffer } from '@/types/contract';
import type { Contract, Feud, Promotion, Stable, Title, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { AGING, AI, CONTRACTS_II } from './balance';
import { aiClausesFor, askingWage, signContract, weeksRemaining } from './contractEngine';
import { endFeud, feudMembers } from './feudEngine';
import { weeklyWage } from './progressionEngine';

export { AGING, CONTRACTS_II } from './balance';

/** O plecare: wrestlerul nu mai are contract cu promoția (expirare, concediere, retragere). */
export interface Departure {
  wrestlerId: string;
  promotionId: string;
}

// ─── Disponibilitate (contracte per apariție neexclusive) ──────────────────

/**
 * Poate o promoție să negocieze cu un wrestler? Da, dacă nu e retras și nu are contract exclusiv cu altă promoție.
 * Cu un contract per apariție în altă parte, poate semna doar tot per apariție (`ppaOnly`).
 */
export function availability(
  wrestler: Wrestler,
  contracts: readonly Contract[],
  promotionId: string,
): { available: boolean; ppaOnly: boolean } {
  if (wrestler.retired) return { available: false, ppaOnly: false };
  const elsewhere = contracts.filter((c) => c.wrestlerId === wrestler.id && c.promotionId !== promotionId);
  if (elsewhere.some((c) => c.type === 'Exclusive')) return { available: false, ppaOnly: false };
  return { available: true, ppaOnly: elsewhere.length > 0 };
}

/** Agenții liberi: nu sunt retrași și nu au niciun contract. */
export function freeAgents(wrestlers: readonly Wrestler[], contracts: readonly Contract[]): Wrestler[] {
  const taken = new Set(contracts.map((c) => c.wrestlerId));
  return wrestlers.filter((w) => !w.retired && !taken.has(w.id));
}

// ─── Plecări ────────────────────────────────────────────────────────────────

/** Plecările dintr-o listă de contracte încheiate, păstrând doar perechile fără alt contract cu aceeași promoție. */
export function departuresOf(ended: readonly Contract[], remaining: readonly Contract[]): Departure[] {
  const still = new Set(remaining.map((c) => `${c.wrestlerId}|${c.promotionId}`));
  return ended
    .filter((c) => !still.has(`${c.wrestlerId}|${c.promotionId}`))
    .map((c) => ({ wrestlerId: c.wrestlerId, promotionId: c.promotionId }));
}

function leftFrom(departures: readonly Departure[], promotionId: string): Set<string> {
  return new Set(departures.filter((d) => d.promotionId === promotionId).map((d) => d.wrestlerId));
}

/** Titlurile unei promoții deținute de cineva care a plecat de la ea devin vacante. */
export function vacateDeparted(titles: readonly Title[], departures: readonly Departure[], week: number): Title[] {
  return titles.map((t) => {
    const left = leftFrom(departures, t.promotionId);
    if (!t.holderIds.some((id) => left.has(id))) return t;
    return {
      ...t,
      holderIds: [],
      history: t.history.map((r) => (r.lostWeek === undefined ? { ...r, lostWeek: week } : r)),
    };
  });
}

/** Storyline-urile unei promoții: un rival plecat le încheie, un aliat plecat doar iese din ele. */
export function endDepartedFeuds(feuds: readonly Feud[], departures: readonly Departure[], week: number): Feud[] {
  return feuds.map((f) => {
    if (f.endedWeek !== undefined) return f;
    const left = leftFrom(departures, f.promotionId);
    if (f.wrestlerIds.some((id) => left.has(id))) return endFeud(f, week);
    if (!f.allies || !feudMembers(f).some((id) => left.has(id))) return f;
    const [a, b] = f.allies;
    return { ...f, allies: [a.filter((id) => !left.has(id)), b.filter((id) => !left.has(id))] };
  });
}

/** Facțiunile păstrează doar membrii cu contract la promoția lor; sub 2 membri se desființează. */
export function pruneStablesByContract(stables: readonly Stable[], contracts: readonly Contract[]): Stable[] {
  const pairs = new Set(contracts.map((c) => `${c.wrestlerId}|${c.promotionId}`));
  return stables
    .map((s) => ({ ...s, memberIds: s.memberIds.filter((id) => pairs.has(`${id}|${s.promotionId}`)) }))
    .filter((s) => s.memberIds.length >= 2);
}

/** Legăturile manager–client rămân doar dacă cei doi au contract la o promoție comună. */
export function releaseManagersByContract(wrestlers: readonly Wrestler[], contracts: readonly Contract[]): Wrestler[] {
  const promotionsOf = new Map<string, Set<string>>();
  for (const c of contracts) promotionsOf.set(c.wrestlerId, (promotionsOf.get(c.wrestlerId) ?? new Set()).add(c.promotionId));
  return wrestlers.map((w) => {
    if (w.managerId === undefined) return w;
    const own = promotionsOf.get(w.id) ?? new Set<string>();
    const theirs = promotionsOf.get(w.managerId) ?? new Set<string>();
    if ([...own].some((p) => theirs.has(p))) return w;
    const { managerId: _released, ...rest } = w;
    return rest;
  });
}

// ─── Concediere ─────────────────────────────────────────────────────────────

/**
 * Concedierea: contractul se încheie imediat. Un contract exclusiv costă salariul săptămânal pe cel mult
 * `severanceWeeks` săptămâni rămase; unul per apariție nu costă nimic.
 */
export function releaseContract(
  contracts: readonly Contract[],
  wrestlerId: string,
  promotionId: string,
  week: number,
): { contracts: Contract[]; severance: number; released?: Contract } {
  const released = contracts.find((c) => c.wrestlerId === wrestlerId && c.promotionId === promotionId);
  if (!released) return { contracts: [...contracts], severance: 0 };
  const severance =
    released.type === 'Exclusive'
      ? // Iron clad: tot salariul rămas.
        weeklyWage(released) * (released.clauses?.ironClad ? weeksRemaining(released, week) : Math.min(CONTRACTS_II.severanceWeeks, weeksRemaining(released, week)))
      : 0;
  return { contracts: contracts.filter((c) => c !== released), severance, released };
}

// ─── Licitații ──────────────────────────────────────────────────────────────

/** Cea mai bună ofertă rivală pentru un wrestler (de la altă promoție decât `exceptPromotionId`). */
export function bestRivalOffer(
  offers: readonly RivalOffer[],
  wrestlerId: string,
  exceptPromotionId?: string,
): RivalOffer | undefined {
  return offers
    .filter((o) => o.wrestlerId === wrestlerId && o.promotionId !== exceptPromotionId)
    .toSorted((a, b) => b.wagePerMonth - a.wagePerMonth)[0];
}

export interface BiddingInput {
  week: number; // Săptămâna care începe
  playerPromotionId: string;
  promotions: readonly Promotion[];
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  offers: readonly RivalOffer[];
  /** Școli: absolvenții cu drept de prim refuz al jucătorului (nu pot fi licitați). */
  reserved?: ReadonlySet<string>;
}

/**
 * Licitațiile AI, la începutul săptămânii (după expirări):
 * 1. agenții liberi cu o ofertă veche de `biddingWeeks` semnează cu cea mai bună ofertă pe care promoția încă
 *    și-o permite;
 * 2. fiecare promoție AI (în ordinea prestigiului) face cel mult o ofertă nouă unui agent liber (cel mai
 *    popular pe care și-l permite și căruia nu i-a oferit deja) și oferte wrestlerilor altor promoții cu
 *    `<= poachWithinWeeks` rămase și popularitate `>= poachMinPopularity`. Oferta = cererea × `premium`.
 * Ofertele pentru wrestleri care nu mai sunt disponibili se șterg.
 */
export function runBidding(input: BiddingInput): { contracts: Contract[]; offers: RivalOffer[]; events: WorldEvent[] } {
  const { week, playerPromotionId, promotions, wrestlers } = input;
  let contracts = [...input.contracts];
  const events: WorldEvent[] = [];
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const payroll = (promotionId: string) =>
    contracts.filter((c) => c.promotionId === promotionId).reduce((sum, c) => sum + c.wagePerMonth, 0);
  const affords = (p: Promotion, wage: number) => p.money >= (payroll(p.id) + wage) * AI.affordMonths;

  // Ofertele valide: wrestlerul e agent liber sau are încă un contract (care expiră) cu altă promoție.
  let offers = input.offers.filter((o) => {
    const w = byId.get(o.wrestlerId);
    return w !== undefined && !w.retired && !contracts.some((c) => c.wrestlerId === o.wrestlerId && c.promotionId === o.promotionId);
  });

  // 1. Agenții liberi semnează după perioada de licitație.
  const free = new Set(freeAgents(wrestlers, contracts).map((w) => w.id));
  for (const wrestlerId of new Set(offers.map((o) => o.wrestlerId))) {
    if (!free.has(wrestlerId)) continue;
    const mine = offers.filter((o) => o.wrestlerId === wrestlerId);
    if (Math.min(...mine.map((o) => o.sinceWeek)) > week - CONTRACTS_II.biddingWeeks) continue;
    const winner = mine
      .toSorted((a, b) => b.wagePerMonth - a.wagePerMonth)
      .find((o) => {
        const p = promotions.find((x) => x.id === o.promotionId);
        return p !== undefined && affords(p, o.wagePerMonth);
      });
    offers = offers.filter((o) => o.wrestlerId !== wrestlerId);
    if (!winner) continue;
    // Clauze: AI-ul acordă vedetelor creative control și iron clad (salariul licitat rămâne).
    const winnerPromotion = promotions.find((x) => x.id === winner.promotionId);
    const signed = byId.get(wrestlerId);
    const clauses = winnerPromotion && signed ? aiClausesFor(signed, winnerPromotion) : undefined;
    contracts = signContract(contracts, wrestlerId, winner.promotionId, {
      type: 'Exclusive',
      wagePerMonth: winner.wagePerMonth,
      lengthWeeks: AI.contractLength,
      ...(clauses ? { clauses } : {}),
    }, week);
    events.push({ week, promotionId: winner.promotionId, wrestlerId, kind: 'signed', wagePerMonth: winner.wagePerMonth });
  }

  // 2. Oferte noi.
  // Filialele (developmental) nu licitează: rosterul lor îl gestionează mama.
  const ai = promotions
    .filter((p) => p.id !== playerPromotionId && p.parentId === undefined)
    .toSorted((a, b) => b.prestige - a.prestige);
  // Școli: absolvenții cu drept de prim refuz al jucătorului nu pot fi licitați încă.
  const freeNow = freeAgents(wrestlers, contracts)
    .filter((w) => !input.reserved?.has(w.id))
    .toSorted((a, b) => b.popularity - a.popularity);
  for (const p of ai) {
    const offerFor = (w: Wrestler) => Math.round((askingWage(w, p, 'Exclusive', AI.contractLength) * CONTRACTS_II.premium) / 50) * 50;
    const has = (wrestlerId: string) => offers.some((o) => o.wrestlerId === wrestlerId && o.promotionId === p.id);
    const pick = freeNow.find((w) => !has(w.id) && affords(p, offerFor(w)));
    if (pick) offers = [...offers, { wrestlerId: pick.id, promotionId: p.id, wagePerMonth: offerFor(pick), sinceWeek: week }];
    const targets = contracts
      .filter(
        (c) =>
          c.promotionId !== p.id &&
          c.type === 'Exclusive' &&
          weeksRemaining(c, week) <= CONTRACTS_II.poachWithinWeeks &&
          (byId.get(c.wrestlerId)?.popularity ?? 0) >= CONTRACTS_II.poachMinPopularity,
      )
      .map((c) => byId.get(c.wrestlerId))
      .filter((w): w is Wrestler => w !== undefined && !has(w.id))
      .toSorted((a, b) => b.popularity - a.popularity);
    const target = targets.find((w) => affords(p, offerFor(w)));
    if (target) offers = [...offers, { wrestlerId: target.id, promotionId: p.id, wagePerMonth: offerFor(target), sinceWeek: week }];
  }
  return { contracts, offers, events };
}

/**
 * La expirare: un wrestler care pleacă de la promoția lui și are oferte rivale semnează imediat cu cea mai bună
 * (de la altă promoție). Returnează contractele noi și știrile.
 */
export function signExpiringWithRivals(
  expired: readonly Contract[],
  contracts: readonly Contract[],
  offers: readonly RivalOffer[],
  week: number,
): { contracts: Contract[]; offers: RivalOffer[]; events: WorldEvent[] } {
  let next = [...contracts];
  let left = [...offers];
  const events: WorldEvent[] = [];
  for (const c of expired) {
    if (next.some((x) => x.wrestlerId === c.wrestlerId)) continue;
    const best = bestRivalOffer(left, c.wrestlerId, c.promotionId);
    if (!best) continue;
    next = signContract(next, c.wrestlerId, best.promotionId, {
      type: 'Exclusive',
      wagePerMonth: best.wagePerMonth,
      lengthWeeks: AI.contractLength,
    }, week);
    left = left.filter((o) => o.wrestlerId !== c.wrestlerId);
    events.push({ week, promotionId: best.promotionId, wrestlerId: c.wrestlerId, kind: 'signed', wagePerMonth: best.wagePerMonth });
  }
  return { contracts: next, offers: left, events };
}

// ─── Îmbătrânire ────────────────────────────────────────────────────────────

const IN_RING = ['brawling', 'technical', 'aerial', 'psychology', 'selling', 'stamina'] as const;
const PHYSICAL = new Set<string>(['stamina', 'aerial', 'brawling']);

function clampStat(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

/** Schimbarea unei abilități de ring la un an nou, după vârsta (cea nouă). */
function develop(age: number, skill: string, rng: Rng): number {
  const roll = (max: number) => 1 + Math.floor(rng() * max);
  if (age <= AGING.growUntil) return rng() < AGING.growChance ? roll(AGING.growMax) : 0;
  if (age <= AGING.primeUntil) return rng() < AGING.primeChance ? 1 : 0;
  if (age >= AGING.declineFrom && (PHYSICAL.has(skill) || age >= AGING.declineAllFrom)) {
    return rng() < AGING.declineChance ? -roll(AGING.declineMax) : 0;
  }
  return 0;
}

/**
 * Anul nou: toți wrestlerii care nu s-au retras îmbătrânesc cu un an. Tinerii cresc, veteranii scad (întâi fizic),
 * iar de la `retireFrom` ani unii se retrag (șansa crește cu vârsta și uzura; la `retireAt` sigur).
 */
export function applyNewYear(wrestlers: readonly Wrestler[], rng: Rng = Math.random): { wrestlers: Wrestler[]; retiredIds: string[] } {
  const retiredIds: string[] = [];
  const next = wrestlers.map((w) => {
    if (w.retired) return w;
    const age = w.age + 1;
    const inRing = { ...w.inRing };
    // Creșterea nu trece de potențial (o abilitate deja peste el nu scade din cauza asta).
    const cap = potentialOf(w);
    for (const skill of IN_RING) {
      const change = develop(age, skill, rng);
      const grown = inRing[skill] + change;
      inRing[skill] = clampStat(change > 0 && skill !== 'stamina' ? Math.min(grown, Math.max(cap, inRing[skill])) : grown);
    }
    let retired = false;
    if (age >= AGING.retireAt) retired = true;
    else if (age >= AGING.retireFrom) {
      retired = rng() < (age - (AGING.retireFrom - 1)) * AGING.retirePerYear + (w.wear / 100) * AGING.retireWear;
    }
    if (retired) retiredIds.push(w.id);
    return { ...yearlyRespect(w), age, inRing, ...(retired ? { retired: true } : {}) };
  });
  return { wrestlers: next, retiredIds };
}

/**
 * Rosterul minim (mărimea companiei): o promoție AI (nu filialele) sub minim semnează direct, la începutul săptămânii,
 * cei mai populari agenți liberi pe care și-i permite (6 salarii lunare), cel mult 2 pe săptămână, exclusiv pe 52 de
 * săptămâni, la cerere. Absolvenții rezervați jucătorului nu pot fi semnați. Ofertele rivale pentru ei dispar.
 */
export function aiFillRoster(input: BiddingInput): { contracts: Contract[]; offers: RivalOffer[]; events: WorldEvent[] } {
  const { week, playerPromotionId, wrestlers } = input;
  let contracts = [...input.contracts];
  let offers = [...input.offers];
  const events: WorldEvent[] = [];
  const active = new Set(wrestlers.filter((w) => !w.retired).map((w) => w.id));
  const ai = input.promotions
    .filter((p) => p.id !== playerPromotionId && p.parentId === undefined)
    .toSorted((a, b) => b.prestige - a.prestige);
  for (const p of ai) {
    const family = new Set([p.id, ...input.promotions.filter((c) => c.parentId === p.id).map((c) => c.id)]);
    const count = () => new Set(contracts.filter((c) => family.has(c.promotionId) && active.has(c.wrestlerId)).map((c) => c.wrestlerId)).size;
    const payroll = () => contracts.filter((c) => family.has(c.promotionId)).reduce((sum, c) => sum + c.wagePerMonth, 0);
    for (let signed = 0; signed < AI.fillPerWeek && count() < rosterMinimum(companySize(p)); signed++) {
      const pick = freeAgents(wrestlers, contracts)
        .filter((w) => !input.reserved?.has(w.id))
        .toSorted((a, b) => b.popularity - a.popularity)
        .find((w) => p.money >= (payroll() + askingWage(w, p, 'Exclusive', AI.contractLength)) * AI.affordMonths);
      if (!pick) break;
      const wage = askingWage(pick, p, 'Exclusive', AI.contractLength);
      contracts = signContract(contracts, pick.id, p.id, { type: 'Exclusive', wagePerMonth: wage, lengthWeeks: AI.contractLength }, week);
      offers = offers.filter((o) => o.wrestlerId !== pick.id);
      events.push({ week, promotionId: p.id, wrestlerId: pick.id, kind: 'signed', wagePerMonth: wage });
    }
  }
  return { contracts, offers, events };
}
