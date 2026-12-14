import type { Contract, Feud, Show, Title, Wrestler } from '@/types/game';
import type { ArchivedFeud, ArchivedMatch, ArchivedShow, HistoryArchive, Legend } from '@/types/history';
import { HISTORY } from './balance';
import { feudForSegment } from './feudEngine';
import { titleStats } from './titleEngine';

export { HISTORY };

export function emptyHistory(): HistoryArchive {
  return { matches: [], shows: [], feuds: [], legends: [] };
}

/** Păstrează primele `n` elemente ale fiecărei promoții după `score` (ordinea finală: cel mai bun primul). */
function topPerPromotion<T extends { promotionId: string }>(items: readonly T[], n: number, score: (x: T) => number): T[] {
  const byPromotion = new Map<string, T[]>();
  for (const item of items) byPromotion.set(item.promotionId, [...(byPromotion.get(item.promotionId) ?? []), item]);
  return [...byPromotion.values()].flatMap((list) => list.toSorted((a, b) => score(b) - score(a)).slice(0, n));
}

/**
 * Arhivează show-urile rulate (nu house shows): cele mai bune `HISTORY.showsKept` show-uri ale fiecărei promoții după
 * notă, plus cele mai mari `HISTORY.crowdsKept` după spectatori, și cele mai bune `HISTORY.matchesKept` meciuri.
 * Un show deja arhivat (același id) nu se adaugă de două ori.
 */
export function archiveShows(history: HistoryArchive, shows: readonly Show[]): HistoryArchive {
  const known = new Set([...history.shows.map((s) => s.id), ...history.matches.map((m) => m.showId)]);
  const fresh = shows.filter((s) => s.type !== 'House' && s.overallRating !== undefined && !known.has(s.id));
  if (fresh.length === 0) return history;
  const newShows: ArchivedShow[] = fresh.map((s) => ({
    id: s.id,
    promotionId: s.promotionId,
    name: s.name,
    week: s.week,
    type: s.type ?? 'TV',
    rating: s.overallRating ?? 0,
    attendance: s.finance?.attendance ?? 0,
    revenue: s.revenue ?? 0,
  }));
  const newMatches: ArchivedMatch[] = fresh.flatMap((s) =>
    s.segments
      .filter((seg) => seg.type === 'Match' && seg.rating !== undefined)
      .map((seg) => ({
        promotionId: s.promotionId,
        showId: s.id,
        showName: s.name,
        week: s.week,
        rating: seg.rating ?? 0,
        participantIds: [...seg.participantIds],
        ...(seg.winnerId ? { winnerId: seg.winnerId } : {}),
        ...(seg.titleId ? { titleId: seg.titleId } : {}),
      })),
  );
  const allShows = [...history.shows, ...newShows];
  const best = topPerPromotion(allShows, HISTORY.showsKept, (s) => s.rating);
  const crowds = topPerPromotion(allShows, HISTORY.crowdsKept, (s) => s.attendance);
  const keep = new Set([...best, ...crowds].map((s) => s.id));
  return {
    ...history,
    shows: allShows.filter((s) => keep.has(s.id)),
    matches: topPerPromotion([...history.matches, ...newMatches], HISTORY.matchesKept, (m) => m.rating),
  };
}

/** Heat-ul maxim atins de fiecare feud activ. */
export function trackPeakHeat(feuds: readonly Feud[]): Feud[] {
  return feuds.map((f) => (f.endedWeek === undefined && f.heat > (f.peakHeat ?? 0) ? { ...f, peakHeat: f.heat } : f));
}

/** Scorul istoric al unui storyline: heat maxim, nota medie, câte segmente, blow-off, titluri. */
export function feudScore(peakHeat: number, avgRating: number, segments: number, blowOff: boolean, titles: number): number {
  return Math.round(
    peakHeat * HISTORY.feudHeatWeight +
      avgRating * HISTORY.feudRatingWeight +
      Math.min(segments, HISTORY.feudSegmentsCap) +
      (blowOff ? HISTORY.feudBlowOffBonus : 0) +
      (titles > 0 ? HISTORY.feudTitleBonus : 0),
  );
}

/**
 * Storyline-urile încheiate între `before` și `after` intră în arhivă, cu segmentele lor din `shows`
 * (cele ale promoției, între săptămâna de start și cea de final). Cele fără niciun segment nu se arhivează.
 */
export function archiveFeuds(history: HistoryArchive, before: readonly Feud[], after: readonly Feud[], shows: readonly Show[]): HistoryArchive {
  const wasActive = new Set(before.filter((f) => f.endedWeek === undefined).map((f) => f.id));
  const archived = new Set(history.feuds.map((f) => f.id));
  const ended = after.filter((f) => f.endedWeek !== undefined && wasActive.has(f.id) && !archived.has(f.id));
  if (ended.length === 0) return history;
  const added: ArchivedFeud[] = [];
  for (const f of ended) {
    const endedWeek = f.endedWeek ?? f.startedWeek;
    const { endedWeek: _e, ...open } = f;
    const segments = shows
      .filter((s) => s.promotionId === f.promotionId && s.week >= f.startedWeek && s.week <= endedWeek)
      .flatMap((s) => s.segments)
      .filter((seg) => seg.rating !== undefined && feudForSegment(seg, [open]) !== undefined);
    if (segments.length === 0) continue;
    const avgRating = Math.round(segments.reduce((sum, seg) => sum + (seg.rating ?? 0), 0) / segments.length);
    const peakHeat = Math.max(f.peakHeat ?? 0, f.heat);
    const blowOff = segments.some((seg) => seg.blowOff === true);
    const titleIds = [...new Set(segments.flatMap((seg) => (seg.titleId ? [seg.titleId] : [])))];
    added.push({
      id: f.id,
      promotionId: f.promotionId,
      wrestlerIds: f.wrestlerIds,
      ...(f.allies ? { allies: f.allies } : {}),
      startedWeek: f.startedWeek,
      endedWeek,
      peakHeat,
      segments: segments.length,
      avgRating,
      blowOff,
      titleIds,
      score: feudScore(peakHeat, avgRating, segments.length, blowOff, titleIds.length),
    });
  }
  return added.length === 0 ? history : { ...history, feuds: [...history.feuds, ...added] };
}

/** Meritele unui wrestler la o promoție: titluri (World ×1, restul ×0.5), meciuri de top arhivate, storyline-uri mari. */
export function legendScore(wrestlerId: string, promotionId: string, titles: readonly Title[], history: HistoryArchive, week: number): number {
  const own = titles.filter((t) => t.promotionId === promotionId);
  // Domniile de dinainte de începutul jocului (wonWeek 0) contează ca domnii, dar nu și ca săptămâni.
  const inSave = (list: readonly Title[]) => list.map((t) => ({ ...t, history: t.history.filter((r) => r.wonWeek > 0) }));
  const before = (list: readonly Title[]) => list.reduce((n, t) => n + t.history.filter((r) => r.wonWeek === 0 && r.holderIds.includes(wrestlerId)).length, 0);
  const worldTitles = own.filter((t) => t.tier === 'World');
  const otherTitles = own.filter((t) => t.tier !== 'World');
  const world = titleStats(wrestlerId, inSave(worldTitles), week);
  const other = titleStats(wrestlerId, inSave(otherTitles), week);
  world.reigns += before(worldTitles);
  other.reigns += before(otherTitles);
  const titlePoints =
    (world.reigns * HISTORY.legendPerReign + world.weeks * HISTORY.legendPerTitleWeek) +
    (other.reigns * HISTORY.legendPerReign + other.weeks * HISTORY.legendPerTitleWeek) * HISTORY.legendMinorTitleShare;
  const matches = history.matches.filter((m) => m.promotionId === promotionId && m.participantIds.includes(wrestlerId)).length;
  const feuds = history.feuds.filter(
    (f) => f.promotionId === promotionId && f.score >= HISTORY.greatFeudScore && f.wrestlerIds.includes(wrestlerId),
  ).length;
  return Math.round(titlePoints + matches * HISTORY.legendPerMatch + feuds * HISTORY.legendPerFeud);
}

/**
 * Legendele noi (la anul nou): wrestlerii neretrași cu contract la o promoție-mamă, cu popularitate de cel puțin
 * `HISTORY.legendPopularity` și scor `>= HISTORY.legendScore`. Statutul rămâne pentru totdeauna și aduce +10 respect.
 */
export function crownLegends(
  history: HistoryArchive,
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  titles: readonly Title[],
  week: number,
): { history: HistoryArchive; wrestlers: Wrestler[]; crowned: Legend[] } {
  const known = new Set(history.legends.map((l) => `${l.wrestlerId}|${l.promotionId}`));
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const crowned: Legend[] = [];
  for (const c of contracts) {
    const w = byId.get(c.wrestlerId);
    if (!w || w.retired || w.popularity < HISTORY.legendPopularity || known.has(`${w.id}|${c.promotionId}`)) continue;
    if (legendScore(w.id, c.promotionId, titles, history, week) < HISTORY.legendScore) continue;
    crowned.push({ wrestlerId: w.id, promotionId: c.promotionId, sinceWeek: week });
    known.add(`${w.id}|${c.promotionId}`);
  }
  if (crowned.length === 0) return { history, wrestlers: [...wrestlers], crowned };
  const ids = new Set(crowned.map((l) => l.wrestlerId));
  return {
    history: { ...history, legends: [...history.legends, ...crowned] },
    wrestlers: wrestlers.map((w) =>
      ids.has(w.id) ? { ...w, skills: { ...w.skills, respect: Math.min(100, (w.skills?.respect ?? 50) + HISTORY.legendRespect) } } : w,
    ),
    crowned,
  };
}
