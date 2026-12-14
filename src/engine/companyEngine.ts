import type { Contract, Promotion, Show, ShowRival, TalentLoan, Wrestler } from '@/types/game';
import type { WorldEvent } from '@/types/world';
import type { Rng } from '@/types/simulation';
import { COMPANIES } from './balance';
import { weeklyWage } from './progressionEngine';
import { potentialOf } from './skillEngine';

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
  return new Set((loans ?? []).filter((l) => l.week === week && l.borrowerId === undefined).map((l) => l.wrestlerId));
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

/**
 * AI: o promoție AI (nu filialele) cu mai puțin de 6 wrestleri sănătoși împrumută, pentru show-ul săptămânii,
 * cel mai popular wrestler sănătos al celei mai prietenoase companii AI (Friendly sau mai bine, nu de la jucător),
 * cel mult 2 pe săptămână, dacă are bani de taxă.
 */
export function aiLoans(
  promotions: readonly Promotion[],
  playerPromotionId: string,
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  relations: CompanyRelations | undefined,
  existing: readonly TalentLoan[],
  week: number,
): { loans: TalentLoan[]; promotions: Promotion[]; events: WorldEvent[] } {
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const healthy = (id: string) => {
    const w = byId.get(id);
    return w !== undefined && !w.injury && !w.retired;
  };
  const taken = new Set(existing.filter((l) => l.week === week).map((l) => l.wrestlerId));
  const loans: TalentLoan[] = [];
  const events: WorldEvent[] = [];
  let next = [...promotions];
  for (const p of promotions) {
    if (p.id === playerPromotionId || p.parentId) continue;
    const own = contracts.filter((c) => c.promotionId === p.id && healthy(c.wrestlerId)).length;
    let need = Math.min(COMPANIES.aiLoansPerWeek, COMPANIES.aiLoanBelow - own);
    const lenders = promotions
      .filter((o) => o.id !== p.id && o.id !== playerPromotionId && o.parentId !== playerPromotionId && relationOf(relations, promotions, p.id, o.id) >= COMPANIES.friendly)
      .toSorted((a, b) => relationOf(relations, promotions, p.id, b.id) - relationOf(relations, promotions, p.id, a.id));
    for (const lender of lenders) {
      // Cine e el însuși subțire nu împrumută nimănui.
      const lenderOwn = contracts.filter((c) => c.promotionId === lender.id && healthy(c.wrestlerId) && !taken.has(c.wrestlerId)).length;
      if (lenderOwn < COMPANIES.aiLoanBelow + COMPANIES.aiLoansPerWeek) continue;
      const candidates = contracts
        .filter((c) => c.promotionId === lender.id && healthy(c.wrestlerId) && !taken.has(c.wrestlerId))
        .toSorted((a, b) => (byId.get(b.wrestlerId)?.popularity ?? 0) - (byId.get(a.wrestlerId)?.popularity ?? 0));
      for (const c of candidates) {
        if (need <= 0) break;
        const family = (lender.parentId ?? lender.id) === (p.parentId ?? p.id);
        const fee = loanFee(c, family);
        const borrower = next.find((x) => x.id === p.id);
        if (!borrower || borrower.money < fee) break;
        next = next.map((x) => (x.id === p.id ? { ...x, money: x.money - fee } : x.id === lender.id ? { ...x, money: x.money + fee } : x));
        loans.push({ wrestlerId: c.wrestlerId, fromPromotionId: lender.id, week, fee, borrowerId: p.id });
        events.push({ week, promotionId: p.id, wrestlerId: c.wrestlerId, kind: 'loan', otherPromotionId: lender.id });
        taken.add(c.wrestlerId);
        need -= 1;
      }
      if (need <= 0) break;
    }
  }
  return { loans, promotions: next, events };
}

/**
 * AI: diplomația săptămânală. Fiecare relație (dintre companii-mamă, inclusiv cu jucătorul) `<= -45` care nu e încă
 * război are 10% șansă să devină război (-70); una `>= 45` care nu e încă alianță, 10% șansă de alianță (70).
 * Jucătorul nu declară singur nimic: el folosește Goodwill / Declare war.
 */
export function aiDiplomacy(
  relations: CompanyRelations | undefined,
  promotions: readonly Promotion[],
  playerPromotionId: string,
  week: number,
  rng: Rng = Math.random,
): { relations: CompanyRelations; events: WorldEvent[]; promotions: Promotion[] } {
  const money = new Map(promotions.map((p) => [p.id, p.money]));
  const roots = promotions.filter((p) => !p.parentId).map((p) => p.id).sort();
  const out: CompanyRelations = { ...relations };
  const events: WorldEvent[] = [];
  for (let i = 0; i < roots.length; i++) {
    for (let j = i + 1; j < roots.length; j++) {
      const a = roots[i] as string;
      const b = roots[j] as string;
      const key = relationKey(a, b);
      const level = out[key] ?? 0;
      // Bunăvoință: o relație rece (dar nu de război) se poate repara; plătește compania AI (nu jucătorul) dacă are bani.
      const payer = [a, b].find((id) => id !== playerPromotionId && (money.get(id) ?? 0) >= COMPANIES.aiGoodwillMinMoney);
      if (level > COMPANIES.aiWarBelow && level < 0 && payer && rng() < COMPANIES.aiGoodwillChance) {
        out[key] = Math.min(100, level + COMPANIES.goodwillGain);
        money.set(payer, (money.get(payer) ?? 0) - COMPANIES.goodwillCost);
        events.push({ week, promotionId: payer, wrestlerId: '', kind: 'goodwill', otherPromotionId: payer === a ? b : a });
        continue;
      }
      const war = level <= COMPANIES.aiWarBelow && level > COMPANIES.war;
      const alliance = level >= COMPANIES.aiAllianceAbove && level < COMPANIES.alliance;
      if (!war && !alliance) continue;
      if (rng() >= COMPANIES.aiDiplomacyChance) continue;
      // Cel care declară e o promoție AI: dacă una dintre ele e jucătorul, declară cealaltă.
      const by = a === playerPromotionId ? b : a;
      const other = by === a ? b : a;
      out[key] = war ? COMPANIES.warLevel : COMPANIES.allianceLevel;
      events.push({ week, promotionId: by, wrestlerId: '', kind: war ? 'war' : 'alliance', otherPromotionId: other });
    }
  }
  return { relations: out, events, promotions: promotions.map((p) => (money.get(p.id) !== p.money ? { ...p, money: money.get(p.id) ?? p.money } : p)) };
}

/**
 * Primele de semnare ale contractelor noi (AI): un contract care n-a existat înainte și are `signingBonus`
 * se plătește din banii promoției lui (filialele: din banii mamei). Contractele jucătorului se plătesc la negociere.
 */
export function chargeSigningBonuses(
  before: readonly Contract[],
  after: readonly Contract[],
  promotions: readonly Promotion[],
  playerPromotionId: string,
): Promotion[] {
  const old = new Set(before.map((c) => c.id));
  const due = new Map<string, number>();
  for (const c of after) {
    const bonus = c.clauses?.signingBonus ?? 0;
    if (bonus <= 0 || old.has(c.id)) continue;
    const payer = rootOf(promotions, c.promotionId);
    if (payer === playerPromotionId) continue;
    due.set(payer, (due.get(payer) ?? 0) + bonus);
  }
  return promotions.map((p) => (due.has(p.id) ? { ...p, money: p.money - (due.get(p.id) ?? 0) } : p));
}

// ─── Schimburi de wrestleri ─────────────────────────────────────────────────

/** Cât valorează un wrestler într-un schimb: popularitate, potențial și tinerețe. */
export function tradeValue(w: Wrestler): number {
  return w.popularity + potentialOf(w) / 4 + Math.max(0, 30 - w.age) / 2;
}

/** AI-ul acceptă schimbul? (relația peste Hostile, iar ce primește valorează destul față de ce dă). */
export function evaluateTrade(offered: Wrestler, requested: Wrestler, relation: number): { accepted: boolean; reason?: string } {
  if (relation <= COMPANIES.hostile) return { accepted: false, reason: 'They will not deal with you.' };
  const needed = tradeValue(requested) * (1 - relation / 400);
  if (tradeValue(offered) < needed) return { accepted: false, reason: 'They want more in return.' };
  return { accepted: true };
}

/** Schimbul: fiecare wrestler preia locul celuilalt, cu propriul contract (aceleași condiții) la noua promoție. */
export function swapContracts(contracts: readonly Contract[], a: Contract, b: Contract, week: number): Contract[] {
  return contracts.map((c) => {
    if (c.id === a.id) return { ...c, id: `c-${c.wrestlerId}-${week}-t`, promotionId: b.promotionId };
    if (c.id === b.id) return { ...c, id: `c-${c.wrestlerId}-${week}-t`, promotionId: a.promotionId };
    return c;
  });
}
/**
 * Schimburi între companii AI: fiecare pereche de companii-mamă AI cu relația cel puțin Friendly are 3% șansă pe
 * săptămână să-și schimbe doi wrestleri exclusivi, sănătoși, fără titlu și fără storyline (`protectedIds`), cu valori
 * apropiate (cel mult 10 diferență; perechea cea mai apropiată). Relația crește cu 5. Știri `traded`.
 */
export function aiTrades(
  promotions: readonly Promotion[],
  playerPromotionId: string,
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  relations: CompanyRelations | undefined,
  protectedIds: ReadonlySet<string>,
  week: number,
  rng: Rng = Math.random,
): { contracts: Contract[]; relations: CompanyRelations; events: WorldEvent[] } {
  let out = [...contracts];
  let rel: CompanyRelations = { ...relations };
  const events: WorldEvent[] = [];
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const roots = promotions.filter((p) => !p.parentId && p.id !== playerPromotionId);
  const tradable = (promotionId: string) =>
    out.filter((c) => {
      const w = byId.get(c.wrestlerId);
      return c.promotionId === promotionId && c.type === 'Exclusive' && w && !w.injury && !w.retired && !protectedIds.has(w.id);
    });
  for (let i = 0; i < roots.length; i++) {
    for (let j = i + 1; j < roots.length; j++) {
      const a = roots[i] as Promotion;
      const b = roots[j] as Promotion;
      if (relationOf(rel, promotions, a.id, b.id) < COMPANIES.friendly || rng() >= COMPANIES.aiTradeChance) continue;
      let best: { ca: Contract; cb: Contract; gap: number } | undefined;
      for (const ca of tradable(a.id)) {
        for (const cb of tradable(b.id)) {
          const gap = Math.abs(tradeValue(byId.get(ca.wrestlerId) as Wrestler) - tradeValue(byId.get(cb.wrestlerId) as Wrestler));
          if (gap <= COMPANIES.aiTradeMaxGap && (!best || gap < best.gap)) best = { ca, cb, gap };
        }
      }
      if (!best) continue;
      out = swapContracts(out, best.ca, best.cb, week);
      rel = adjustRelation(rel, promotions, a.id, b.id, COMPANIES.tradeGain);
      events.push(
        { week, promotionId: b.id, wrestlerId: best.ca.wrestlerId, kind: 'traded', otherPromotionId: a.id },
        { week, promotionId: a.id, wrestlerId: best.cb.wrestlerId, kind: 'traded', otherPromotionId: b.id },
      );
    }
  }
  return { contracts: out, relations: rel, events };
}
