import type { Contract, Promotion, Show, Wrestler } from '@/types/game';
import type { WorldEvent } from '@/types/world';
import { RELEASE } from './balance';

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
export function trackBench(wrestlers: readonly Wrestler[], contracts: readonly Contract[], shows: readonly Show[]): Wrestler[] {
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
    if (w.injury) return w;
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
  requests: Record<string, number>;
  released: Contract[]; // Contractele AI încheiate la cerere (fără compensație)
  events: WorldEvent[];
}

/**
 * Cererile de plecare, la începutul săptămânii. La o promoție AI (și filialele ei), cererea e acceptată pe loc:
 * contractul se încheie fără compensație și wrestlerul devine agent liber. În familia jucătorului, cererea
 * așteaptă răspunsul lui; cât timp e ignorată și wrestlerul stă pe bancă, pierde `ignoredMorale` pe săptămână.
 * O cerere dispare singură când wrestlerul nu mai e pe bancă sau nu mai are contract la jucător.
 */
export function releaseRequests(input: ReleaseRequestsInput): ReleaseRequestsOutcome {
  const family = new Set(
    input.promotions.filter((p) => p.id === input.playerPromotionId || p.parentId === input.playerPromotionId).map((p) => p.id),
  );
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
      if (wantsRelease(w)) {
        requests[w.id] = input.week;
        events.push({ week: input.week, promotionId: c.promotionId, wrestlerId: w.id, kind: 'askedRelease' });
      }
      return w;
    }
    if (wantsRelease(w)) {
      released.push(c);
      events.push(
        { week: input.week, promotionId: c.promotionId, wrestlerId: w.id, kind: 'askedRelease' },
        { week: input.week, promotionId: c.promotionId, wrestlerId: w.id, kind: 'released' },
      );
      return withBench(w, 0);
    }
    return w;
  });
  const gone = new Set(released);
  return { contracts: input.contracts.filter((c) => !gone.has(c)), wrestlers, requests, released, events };
}

/** Refuzul jucătorului: moral și încredere în minus, iar contorul de bancă pornește de la 0. */
export function refuseRelease(w: Wrestler, trust: number): { wrestler: Wrestler; trust: number } {
  return {
    wrestler: withBench({ ...w, morale: Math.max(0, w.morale + RELEASE.refuseMorale) }, 0),
    trust: Math.max(0, Math.min(100, trust + RELEASE.refuseTrust)),
  };
}