import type { Contract, Personality, Promotion, Show, Wrestler } from '@/types/game';
import type { WorldEvent } from '@/types/world';
import { RELEASE } from './balance';
import { personalityOf } from './personality';
import type { Rng } from '@/types/simulation';

export { RELEASE } from './balance';

/** Cine a apărut (meci, angle sau run-in) într-un show. */
function appearedIn(show: Show): Set<string> {
  return new Set(show.segments.flatMap((s) => [...s.participantIds, ...(s.runInId ? [s.runInId] : [])]));
}

/**
 * Banca la final de săptămână: un wrestler sub contract, a cărui promoție a avut cel puțin un show principal,
 * care a apărut în oricare show al ei (inclusiv house show) revine la 0; unul sănătos, nefolosit, primește +1;
 * un accidentat rămâne cum era. Promoțiile fără show în săptămâna aceea nu schimbă nimic.
 */
export function trackBench(wrestlers: readonly Wrestler[], contracts: readonly Contract[], shows: readonly Show[], week?: number): Wrestler[] {
  const showed = new Set(shows.filter((s) => s.type !== 'House').map((s) => s.promotionId));
  const used = new Map<string, Set<string>>();
  for (const s of shows) {
    const set = used.get(s.promotionId) ?? new Set<string>();
    for (const id of appearedIn(s)) set.add(id);
    used.set(s.promotionId, set);
  }
  const contractOf = new Map(contracts.map((c) => [c.wrestlerId, c.promotionId]));
  return wrestlers.map((w) => {
    const at = contractOf.get(w.id);
    if (at === undefined || w.retired) return w.benchedWeeks === undefined ? w : withBench(w, 0);
    if (!showed.has(at)) return w;
    if (used.get(at)?.has(w.id)) return withBench(w, 0);
    if (w.injury || onTimeOff(w, week)) return w;
    return withBench(w, (w.benchedWeeks ?? 0) + 1);
  });
}

function withBench(w: Wrestler, weeks: number): Wrestler {
  if ((w.benchedWeeks ?? 0) === weeks) return w;
  if (weeks === 0) {
    const { benchedWeeks: _drop, ...rest } = w;
    return rest;
  }
  return { ...w, benchedWeeks: weeks };
}

/** Un wrestler cere plecarea după `RELEASE.benchedWeeks` săptămâni pe bancă, cu moralul sub `RELEASE.maxMorale`. */
export function wantsRelease(w: Wrestler): boolean {
  return !w.retired && (w.benchedWeeks ?? 0) >= RELEASE.benchedWeeks && w.morale < RELEASE.maxMorale;
}

/** Wrestlerul e în timp liber în săptămâna `week`. */
export function onTimeOff(w: Pick<Wrestler, 'timeOffUntil'>, week: number | undefined): boolean {
  return week !== undefined && w.timeOffUntil !== undefined && week <= w.timeOffUntil;
}

/** Șansa pe săptămână ca un wrestler care îndeplinește condițiile să ceară chiar plecarea. */
export function askChance(w: Wrestler): number {
  const personality: Personality = personalityOf(w);
  return RELEASE.askChance[personality];
}

export type Perk = 'bonus' | 'timeOff';

/** Costul primei: `bonusMonths` salarii lunare. */
export function bonusCost(contract: Pick<Contract, 'wagePerMonth'>): number {
  return Math.round(contract.wagePerMonth * RELEASE.bonusMonths);
}

/** Moralul adus de primă, după personalitate. */
export function bonusMorale(w: Wrestler): number {
  const personality = personalityOf(w);
  if (personality === 'MoneyDriven') return RELEASE.bonusMorale * 2;
  if (personality === 'PrimaDonna') return RELEASE.bonusMorale / 2;
  return RELEASE.bonusMorale;
}

/** Săptămâna de la care wrestlerul poate primi din nou o primă sau timp liber. */
export function perkReadyWeek(w: Pick<Wrestler, 'lastPerkWeek'>): number {
  return w.lastPerkWeek === undefined ? 0 : w.lastPerkWeek + RELEASE.perkCooldownWeeks;
}

/**
 * O primă sau timp liber dat unui wrestler (jucătorul sau AI-ul), cel mult o dată la `perkCooldownWeeks`.
 * Prima: moral după personalitate, costă un salariu lunar. Timpul liber: moral +8, banca de la 0,
 * apoi `timeOffWeeks` săptămâni (începând cu cea curentă) fără bancă și fără moral pierdut din lipsa din show-uri.
 */
export function givePerk(w: Wrestler, contract: Pick<Contract, 'wagePerMonth'>, perk: Perk, week: number): { wrestler: Wrestler; cost: number } | string {
  if (week < perkReadyWeek(w)) return `${w.name} already got something recently (again from week ${perkReadyWeek(w)}).`;
  if (perk === 'bonus') {
    return { wrestler: { ...w, morale: Math.min(100, w.morale + bonusMorale(w)), lastPerkWeek: week }, cost: bonusCost(contract) };
  }
  return {
    wrestler: withBench({ ...w, morale: Math.min(100, w.morale + RELEASE.timeOffMorale), lastPerkWeek: week, timeOffUntil: week + RELEASE.timeOffWeeks - 1 }, 0),
    cost: 0,
  };
}

export interface ReleaseRequestsInput {
  week: number;
  playerPromotionId: string;
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  promotions: readonly Promotion[];
  requests: Readonly<Record<string, number>>; // Cererile jucătorului încă fără răspuns: wrestlerId → săptămâna cererii
}

export interface ReleaseRequestsOutcome {
  contracts: Contract[];
  wrestlers: Wrestler[];
  promotions: Promotion[];
  requests: Record<string, number>;
  released: Contract[]; // Contractele AI încheiate la cerere (fără compensație)
  events: WorldEvent[];
}

/**
 * Cererile de plecare, la începutul săptămânii. Un wrestler care îndeplinește condițiile (`wantsRelease`) cere
 * plecarea cu șansa personalității lui (`askChance`). La o promoție AI (și filialele ei, cu banii mamei):
 * un wrestler cu popularitate >= 40 primește o primă dacă AI-ul și-o permite, unul >= 25 timp liber
 * (dacă n-a mai primit ceva în ultimele 8 săptămâni); altfel contractul se încheie fără compensație.
 * În familia jucătorului, cererea așteaptă răspunsul lui; cât timp e ignorată și wrestlerul stă pe bancă,
 * pierde `ignoredMorale` pe săptămână. O cerere dispare singură când wrestlerul nu mai e pe bancă sau nu mai are contract.
 */
export function releaseRequests(input: ReleaseRequestsInput, rng: Rng = Math.random): ReleaseRequestsOutcome {
  const family = new Set(
    input.promotions.filter((p) => p.id === input.playerPromotionId || p.parentId === input.playerPromotionId).map((p) => p.id),
  );
  const payerOf = (promotionId: string) => input.promotions.find((p) => p.id === promotionId)?.parentId ?? promotionId;
  const money = new Map(input.promotions.map((p) => [p.id, p.money]));
  const contractOf = new Map(input.contracts.map((c) => [c.wrestlerId, c]));
  const requests: Record<string, number> = {};
  const released: Contract[] = [];
  const events: WorldEvent[] = [];
  const wrestlers = input.wrestlers.map((w) => {
    const c = contractOf.get(w.id);
    if (!c) return w;
    if (family.has(c.promotionId)) {
      const pending = input.requests[w.id];
      if (pending !== undefined) {
        if ((w.benchedWeeks ?? 0) === 0) return w;
        requests[w.id] = pending;
        return { ...w, morale: Math.max(0, w.morale + RELEASE.ignoredMorale) };
      }
      if (wantsRelease(w) && rng() < askChance(w)) {
        requests[w.id] = input.week;
        events.push({ week: input.week, promotionId: c.promotionId, wrestlerId: w.id, kind: 'askedRelease' });
      }
      return w;
    }
    if (!wantsRelease(w) || rng() >= askChance(w)) return w;
    // AI: întâi încearcă să-l păstreze.
    const payer = payerOf(c.promotionId);
    const ready = input.week >= perkReadyWeek(w);
    if (ready && w.popularity >= RELEASE.aiBonusMinPopularity && (money.get(payer) ?? 0) >= c.wagePerMonth * RELEASE.aiAffordMonths) {
      const out = givePerk(w, c, 'bonus', input.week);
      if (typeof out !== 'string') {
        money.set(payer, (money.get(payer) ?? 0) - out.cost);
        return out.wrestler;
      }
    }
    if (ready && w.popularity >= RELEASE.aiTimeOffMinPopularity) {
      const out = givePerk(w, c, 'timeOff', input.week);
      if (typeof out !== 'string') return out.wrestler;
    }
    released.push(c);
    events.push(
      { week: input.week, promotionId: c.promotionId, wrestlerId: w.id, kind: 'askedRelease' },
      { week: input.week, promotionId: c.promotionId, wrestlerId: w.id, kind: 'released' },
    );
    return withBench(w, 0);
  });
  const gone = new Set(released);
  return {
    contracts: input.contracts.filter((c) => !gone.has(c)),
    wrestlers,
    promotions: input.promotions.map((p) => (money.get(p.id) === p.money ? p : { ...p, money: money.get(p.id) ?? p.money })),
    requests,
    released,
    events,
  };
}

/** Refuzul jucătorului: moral și încredere în minus, iar contorul de bancă pornește de la 0. */
export function refuseRelease(w: Wrestler, trust: number): { wrestler: Wrestler; trust: number } {
  return {
    wrestler: withBench({ ...w, morale: Math.max(0, w.morale + RELEASE.refuseMorale) }, 0),
    trust: Math.max(0, Math.min(100, trust + RELEASE.refuseTrust)),
  };
}

/**
 * Agenții liberi, la final de săptămână: fiecare wrestler neretras fără niciun contract primește +1 la `freeWeeks`
 * (cine are contract revine la 0). Unul nesemnat `quitFreeWeeks` săptămâni la rând, cu popularitate sub
 * `quitMaxPopularity`, se lasă de wrestling (`retired`, știre `leftBusiness`). Absolvenții rezervați jucătorului
 * (`reserved`) nu se numără.
 */
export function freeAgentCareers(
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  week: number,
  reserved: ReadonlySet<string> = new Set(),
): { wrestlers: Wrestler[]; events: WorldEvent[] } {
  const signed = new Set(contracts.map((c) => c.wrestlerId));
  const events: WorldEvent[] = [];
  const out = wrestlers.map((w) => {
    if (w.retired || signed.has(w.id) || reserved.has(w.id)) {
      if (w.freeWeeks === undefined) return w;
      const { freeWeeks: _drop, ...rest } = w;
      return rest;
    }
    const weeks = (w.freeWeeks ?? 0) + 1;
    if (weeks >= RELEASE.quitFreeWeeks && w.popularity < RELEASE.quitMaxPopularity) {
      const { freeWeeks: _drop, ...rest } = w;
      events.push({ week, promotionId: '', wrestlerId: w.id, kind: 'leftBusiness', weeks });
      return { ...rest, retired: true };
    }
    return { ...w, freeWeeks: weeks };
  });
  return { wrestlers: out, events };
}
