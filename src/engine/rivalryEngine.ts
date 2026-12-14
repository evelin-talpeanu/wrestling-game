import type { Contract, Feud, Relationship, Segment, Show, Wrestler } from '@/types/game';
import type { WorldEvent } from '@/types/world';
import type { ArchivedFeud, Rivalry } from '@/types/history';
import { RIVALRY } from './balance';
import { feudForSegment } from './feudEngine';
import { sidesOf } from './sidesEngine';

export { RIVALRY };

const sorted = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export function rivalryOf(rivalries: readonly Rivalry[], a: string, b: string): Rivalry | undefined {
  const [x, y] = sorted(a, b);
  return rivalries.find((r) => r.aId === x && r.bId === y);
}

export function isRecognized(r: Rivalry): boolean {
  return r.recognizedWeek !== undefined;
}

/** Media notelor meciurilor dintre rivali. */
export function rivalryAverage(r: Rivalry): number {
  return r.matches > 0 ? Math.round(r.ratingSum / r.matches) : 0;
}

/** Perechile de adversari dintr-un segment: într-un meci, cei de pe laturi diferite; într-un angle, toți. Cel mult 4 wrestleri. */
function opponentPairs(segment: Segment): [string, string][] {
  if (segment.participantIds.length > RIVALRY.maxMatchWrestlers) return [];
  const pairs: [string, string][] = [];
  if (segment.type === 'Match') {
    const sides = sidesOf(segment);
    for (let i = 0; i < sides.length; i++)
      for (let j = i + 1; j < sides.length; j++)
        for (const a of sides[i] ?? []) for (const b of sides[j] ?? []) if (a !== b) pairs.push(sorted(a, b));
  } else {
    const ids = segment.participantIds;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push(sorted(ids[i] as string, ids[j] as string));
  }
  return pairs;
}

/**
 * Punctele de rivalitate ale show-urilor: un meci bun între adversari (nota `>= 55`) aduce `(nota - 50) / 10`, +2 dacă
 * e pentru titlu; un angle bun (`>= 60`) +1. Într-un feud activ între ei, punctele se înmulțesc cu 1.5. O rivalitate
 * devine recunoscută de la 20 de puncte și 4 meciuri (`recognized` = cele recunoscute acum).
 */
export function updateRivalries(
  rivalries: readonly Rivalry[],
  shows: readonly Show[],
  feuds: readonly Feud[],
  week: number,
): { rivalries: Rivalry[]; recognized: Rivalry[] } {
  const byKey = new Map(rivalries.map((r) => [`${r.aId}|${r.bId}`, r]));
  for (const show of shows) {
    if (show.type === 'House') continue;
    for (const seg of show.segments) {
      if (seg.rating === undefined) continue;
      const inFeud = feudForSegment(seg, feuds) !== undefined;
      for (const [a, b] of opponentPairs(seg)) {
        const key = `${a}|${b}`;
        const cur: Rivalry = byKey.get(key) ?? { aId: a, bId: b, points: 0, matches: 0, ratingSum: 0, bestRating: 0, titleMatches: 0, firstWeek: show.week, lastWeek: show.week };
        let points = 0;
        let next: Rivalry = { ...cur, lastWeek: show.week };
        if (seg.type === 'Match') {
          next = { ...next, matches: cur.matches + 1, ratingSum: cur.ratingSum + seg.rating, bestRating: Math.max(cur.bestRating, seg.rating) };
          if (seg.rating >= RIVALRY.minRating) points += (seg.rating - 50) / 10;
          if (seg.titleId) {
            points += RIVALRY.titleBonus;
            next.titleMatches = cur.titleMatches + 1;
          }
        } else if (seg.rating >= RIVALRY.angleRating) {
          points += RIVALRY.anglePoints;
        }
        if (inFeud) points *= RIVALRY.feudMultiplier;
        next.points = Math.round((cur.points + points) * 10) / 10;
        // O pereche fără puncte și fără meci bun nu se ține minte.
        if (next.points > 0 || byKey.has(key)) byKey.set(key, next);
      }
    }
  }
  const recognized: Rivalry[] = [];
  const out = [...byKey.values()].map((r) => {
    if (!isRecognized(r) && r.points >= RIVALRY.recognizePoints && r.matches >= RIVALRY.recognizeMatches) {
      const done = { ...r, recognizedWeek: week };
      recognized.push(done);
      return done;
    }
    return r;
  });
  return { rivalries: out, recognized };
}

/** Relația personală dintre doi wrestleri (nivelul), dacă au una. */
function personalLevel(relationships: readonly Relationship[], a: string, b: string): number | undefined {
  const r = relationships.find((x) => x.type === 'Personal' && ((x.aId === a && x.bId === b) || (x.aId === b && x.bId === a)));
  return r?.level;
}

export interface Revival {
  feudId: string;
  rivalry: Rivalry;
  heatBonus: number;
  expectation: number;
  /** Rivalii se urăsc acum de-adevăratelea (relație personală `<= -2`): fără nostalgie. */
  refused: boolean;
}

/**
 * Feud-urile noi (din `after`, care nu erau în `before`) între rivali recunoscuți, după cel puțin 26 de săptămâni
 * fără feud între ei (ultimul încheiat, din arhivă; fără feud, ultimul meci), sunt reluări: heat-ul de start crește cu
 * `min(30, puncte / 2) × 0.5^reluări`, iar publicul așteaptă media notelor de atunci (`Feud.expectation`).
 * Dacă rivalii se urăsc acum (relație personală `<= -2`), nu există bonus.
 */
export function reviveFeuds(
  before: readonly Feud[],
  after: readonly Feud[],
  rivalries: readonly Rivalry[],
  archived: readonly ArchivedFeud[],
  relationships: readonly Relationship[],
  week: number,
): { feuds: Feud[]; rivalries: Rivalry[]; revivals: Revival[] } {
  const known = new Set(before.map((f) => f.id));
  let nextRivalries = [...rivalries];
  const revivals: Revival[] = [];
  const feuds = after.map((f) => {
    if (known.has(f.id) || f.endedWeek !== undefined) return f;
    const [a, b] = f.wrestlerIds;
    const rivalry = rivalryOf(nextRivalries, a, b);
    if (!rivalry || !isRecognized(rivalry)) return f;
    const lastFeud = Math.max(
      -Infinity,
      ...archived.filter((x) => x.wrestlerIds.includes(a) && x.wrestlerIds.includes(b)).map((x) => x.endedWeek),
      ...(rivalry.lastRevivalWeek !== undefined ? [rivalry.lastRevivalWeek] : []),
    );
    const since = Number.isFinite(lastFeud) ? lastFeud : rivalry.lastWeek;
    if (week - since < RIVALRY.revivalGap) return f;
    const refused = (personalLevel(relationships, a, b) ?? 0) <= -2;
    const revived = rivalry.revivals ?? 0;
    const heatBonus = refused ? 0 : Math.round(Math.min(RIVALRY.revivalHeatCap, rivalry.points / 2) * RIVALRY.nostalgiaFade ** revived);
    const expectation = rivalryAverage(rivalry);
    const updated: Rivalry = { ...rivalry, revivals: revived + 1, lastRevivalWeek: week };
    nextRivalries = nextRivalries.map((r) => (r === rivalry ? updated : r));
    revivals.push({ feudId: f.id, rivalry: updated, heatBonus, expectation, refused });
    return { ...f, heat: Math.min(100, f.heat + heatBonus), expectation };
  });
  return { feuds, rivalries: nextRivalries, revivals };
}

/**
 * Respectul câștigat: rivalii recunoscuți acum, fără nicio relație între ei și amândoi cu moral `>= 40`,
 * capătă o prietenie (nivel 1).
 */
export function rivalRespect(relationships: readonly Relationship[], recognized: readonly Rivalry[], wrestlers: readonly Wrestler[]): Relationship[] {
  const morale = new Map(wrestlers.map((w) => [w.id, w.morale]));
  const added: Relationship[] = [];
  for (const r of recognized) {
    const related = relationships.some((x) => (x.aId === r.aId && x.bId === r.bId) || (x.aId === r.bId && x.bId === r.aId));
    if (related) continue;
    if ((morale.get(r.aId) ?? 0) < RIVALRY.respectMorale || (morale.get(r.bId) ?? 0) < RIVALRY.respectMorale) continue;
    added.push({ aId: r.aId, bId: r.bId, type: 'Personal', level: 1 });
  }
  return added.length === 0 ? [...relationships] : [...relationships, ...added];
}

/** Efectul așteptărilor asupra heat-ului unui meci dintre rivalii unui feud reluat. */
export function expectationHeat(feud: Feud, segment: Segment): { change: number; note?: string } {
  if (feud.expectation === undefined || segment.type !== 'Match' || segment.rating === undefined) return { change: 0 };
  const [a, b] = feud.wrestlerIds;
  if (!segment.participantIds.includes(a) || !segment.participantIds.includes(b)) return { change: 0 };
  if (segment.rating >= feud.expectation) return { change: RIVALRY.metBonus, note: 'It lived up to the legend of their rivalry.' };
  if (segment.rating < feud.expectation - RIVALRY.missMargin) return { change: -RIVALRY.missedPenalty, note: 'Fans remember it better than this.' };
  return { change: 0 };
}

/**
 * Știrile rivalităților: cele recunoscute acum și reluările. Promoția = `promotionId` dacă e dată, altfel cea a
 * contractului primului rival (sau al celui de-al doilea; fără contract, știrea se omite).
 */
export function rivalryNews(
  recognized: readonly Rivalry[],
  revivals: readonly Revival[],
  promotionId: string | undefined,
  week: number,
  contracts: readonly Contract[] = [],
): WorldEvent[] {
  const promotionOf = (a: string, b: string) =>
    promotionId ?? contracts.find((c) => c.wrestlerId === a)?.promotionId ?? contracts.find((c) => c.wrestlerId === b)?.promotionId;
  const events: WorldEvent[] = [];
  for (const r of recognized) {
    const p = promotionOf(r.aId, r.bId);
    if (p) events.push({ week, promotionId: p, wrestlerId: r.aId, opponentIds: [r.bId], kind: 'rivalry' });
  }
  for (const v of revivals) {
    const p = promotionOf(v.rivalry.aId, v.rivalry.bId);
    if (p) events.push({ week, promotionId: p, wrestlerId: v.rivalry.aId, opponentIds: [v.rivalry.bId], kind: 'revival', rating: v.heatBonus });
  }
  return events;
}
