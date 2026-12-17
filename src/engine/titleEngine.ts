import type { Segment, Show, Title, TitleReign, TitleTier, Wrestler } from '@/types/game';
import { TITLES, TITLES_II } from './balance';
import { isNonFinish, sidesOf, winnerIdsOf } from './sidesEngine';

export { TITLES, TITLES_II } from './balance';

function clampStat(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export const TIER_LABELS: Record<TitleTier, string> = {
  World: 'World',
  Secondary: 'Secondary',
  Midcard: 'Midcard',
  Tag: 'Tag team',
};

/** Un titlu fără campion. */
export function isVacant(title: Title): boolean {
  return title.holderIds.length === 0;
}

/** Câți wrestleri dețin un titlu de nivelul ăsta: 2 la Tag, 1 în rest. */
export function holdersPerTitle(tier: TitleTier): number {
  return tier === 'Tag' ? 2 : 1;
}

/** Același set de campioni, indiferent de ordine. */
function sameHolders(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** Modificatorul de rating pentru un meci cu titlul pus în joc. */
export function titleMatchModifier(title: Title): number {
  return (title.prestige - TITLES.prestigeBaseline) / TITLES.prestigeDivisor;
}

export function updateTitlePrestige(prestige: number, matchRating: number): number {
  if (matchRating >= prestige + TITLES.prestigeMargin) return clampStat(prestige + TITLES.prestigeStep);
  if (matchRating <= prestige - TITLES.prestigeMargin) return clampStat(prestige - TITLES.prestigeStep);
  return prestige;
}

/** Prestigiul se apropie puțin de popularitatea medie a campionilor (un campion mare ridică centura). */
export function championPull(prestige: number, holders: readonly Wrestler[]): number {
  if (holders.length === 0) return prestige;
  const pop = holders.reduce((sum, w) => sum + w.popularity, 0) / holders.length;
  return clampStat(prestige + (pop - prestige) * TITLES_II.championPull);
}

/** Erorile de booking legate de titluri pentru un segment (listă goală = ok). */
export function validateTitleSegment(segment: Segment, titles: readonly Title[], wrestlers: readonly Wrestler[]): string[] {
  if (segment.titleId === undefined) return [];
  const title = titles.find((t) => t.id === segment.titleId);
  if (!title) return ['Unknown title.'];
  if (segment.type !== 'Match') return ['Only matches can be for a title.'];
  const sides = sidesOf(segment);
  if (title.tier === 'Tag') {
    if (sides.length !== 2 || sides.some((s) => s.length !== 2)) return [`The ${title.name} needs a 2-on-2 tag match.`];
    if (!isVacant(title) && !sides.some((s) => sameHolders(s, title.holderIds))) {
      return [`The champions must defend the ${title.name} as a team.`];
    }
    return [];
  }
  if (sides.some((s) => s.length !== 1)) return [`The ${title.name} is a singles title.`];
  const missing = title.holderIds.find((id) => !segment.participantIds.includes(id));
  if (missing !== undefined) {
    const holder = wrestlers.find((w) => w.id === missing)?.name ?? 'The champion';
    return [`${holder} must defend the ${title.name}.`];
  }
  return [];
}

/** Erorile la nivel de card: același titlu nu poate fi pus în joc de două ori. */
export function validateTitleCard(segments: readonly Segment[], titles: readonly Title[]): string[] {
  const used = segments.flatMap((s) => (s.titleId ? [s.titleId] : []));
  const dupes = new Set(used.filter((id, i) => used.indexOf(id) !== i));
  return [...dupes].map((id) => `The ${titles.find((t) => t.id === id)?.name ?? 'same title'} is on the card twice.`);
}

/**
 * Aplică rezultatele meciurilor pentru titluri dintr-un show simulat:
 * - latura câștigătoare devine (sau rămâne) campioană; domnia veche se închide cu `lostWeek`;
 * - o apărare reușită crește `defenses`;
 * - prestigiul: după nota meciului, apoi spre popularitatea campionilor; o domnie de sub 2 săptămâni costă 1;
 * - fiecare meci pentru titlu primește o notă text și marchează `lastDefendedWeek`.
 * Funcție pură: returnează titluri și show noi.
 */
export function processTitleMatches(
  show: Show,
  titles: readonly Title[],
  wrestlers: readonly Wrestler[],
): { show: Show; titles: Title[] } {
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const namesOf = (ids: readonly string[]) => ids.map(nameOf).join(' & ');
  const resolve = (ids: readonly string[]) => wrestlers.filter((w) => ids.includes(w.id));
  let nextTitles: Title[] = titles.map((t) => t);
  const save = (t: Title) => {
    nextTitles = nextTitles.map((x) => (x.id === t.id ? t : x));
  };

  const segments = show.segments.map((segment) => {
    const title = nextTitles.find((t) => t.id === segment.titleId);
    const { winnerId, rating } = segment;
    if (segment.type !== 'Match' || !title || winnerId === undefined || rating === undefined) return segment;
    const winners = winnerIdsOf(segment);
    const base = { ...title, lastDefendedWeek: show.week, prestige: updateTitlePrestige(title.prestige, rating) };
    const addNote = (note: string) => ({ ...segment, notes: [...(segment.notes ?? []), note] });
    const defended = (r: TitleReign, i: number, all: TitleReign[]) => (i === all.length - 1 ? { ...r, defenses: r.defenses + 1 } : r);

    // DQ / count-out: titlul nu își schimbă deținătorul. Campionul care pierde așa îl păstrează (apărare reușită).
    if (isNonFinish(segment) && !isVacant(title) && !sameHolders(title.holderIds, winners)) {
      save({ ...base, history: title.history.map(defended), prestige: championPull(base.prestige, resolve(title.holderIds)) });
      const how = segment.finish === 'DQ' ? 'by disqualification' : 'by count-out';
      return addNote(`${namesOf(title.holderIds)} lost ${how} but retained the ${title.name}.`);
    }
    if (isNonFinish(segment) && isVacant(title)) {
      // Un titlu vacant nu se câștigă prin DQ sau count-out.
      save(base);
      return addNote(`The ${title.name} remains vacant.`);
    }
    if (sameHolders(title.holderIds, winners)) {
      save({ ...base, history: title.history.map(defended), prestige: championPull(base.prestige, resolve(winners)) });
      return addNote(`${namesOf(winners)} retained the ${title.name}.`);
    }

    const open = title.history.at(-1);
    const quick = open && open.lostWeek === undefined && show.week - open.wonWeek < TITLES_II.quickChangeWeeks && open.wonWeek > 0;
    const prestige = championPull(base.prestige, resolve(winners)) - (quick ? TITLES_II.quickChangePenalty : 0);
    save({
      ...base,
      holderIds: winners,
      prestige: clampStat(prestige),
      history: [
        ...title.history.map((r) => (r.lostWeek === undefined ? { ...r, lostWeek: show.week } : r)),
        { holderIds: winners, wonWeek: show.week, defenses: 0 },
      ],
    });
    return addNote(
      isVacant(title)
        ? `${namesOf(winners)} won the vacant ${title.name}!`
        : `NEW CHAMPION${winners.length > 1 ? 'S' : ''}: ${namesOf(winners)} won the ${title.name}!`,
    );
  });

  return { show: { ...show, segments }, titles: nextTitles };
}

/**
 * Activitate (final de săptămână): un titlu deținut, al unei promoții care a avut show,
 * care n-a mai fost pus în joc de 4 săptămâni pierde 1 punct de prestigiu.
 */
export function titleInactivity(
  titles: readonly Title[],
  promotionsWithShow: ReadonlySet<string>,
  week: number,
  startWeek = 0,
): Title[] {
  return titles.map((t) => {
    if (isVacant(t) || !promotionsWithShow.has(t.promotionId)) return t;
    // O domnie de dinainte de start (wonWeek 0) se socotește de la săptămâna de start, ca în reignLength.
    const won = t.history.at(-1)?.wonWeek ?? 0;
    const since = t.lastDefendedWeek ?? (won === 0 ? startWeek : won);
    if (week - since < TITLES_II.inactivityWeeks) return t;
    return { ...t, prestige: clampStat(t.prestige - TITLES_II.inactivityPenalty) };
  });
}

/** Durata unei domnii în săptămâni (până la `currentWeek` dacă e în curs). */
export function reignLength(reign: TitleReign, currentWeek: number, startWeek = 0): number {
  // O domnie de dinainte de start (`wonWeek 0`) se numără de la săptămâna în care a început jocul.
  const from = reign.wonWeek > 0 ? reign.wonWeek : startWeek;
  return Math.max(0, (reign.lostWeek ?? currentWeek) - from);
}

/** Titlurile deținute de wrestlerii care au plecat devin vacante (domnia se încheie în `week`). */
export function vacateTitles(titles: readonly Title[], leftIds: ReadonlySet<string>, week: number): Title[] {
  return titles.map((t) => {
    if (!t.holderIds.some((id) => leftIds.has(id))) return t;
    return {
      ...t,
      holderIds: [],
      history: t.history.map((r) => (r.lostWeek === undefined ? { ...r, lostWeek: week } : r)),
    };
  });
}

/** Titlurile deținute acum de un wrestler (singur sau în echipă). */
export function titlesHeldBy(wrestlerId: string, titles: readonly Title[]): Title[] {
  return titles.filter((t) => t.holderIds.includes(wrestlerId));
}

export interface TitleStats {
  reigns: number;
  weeks: number;
  defenses: number;
  longestWeeks: number;
}

/** Statisticile de campion ale unui wrestler, din toate titlurile date (domnii, săptămâni, apărări). */
export function titleStats(wrestlerId: string, titles: readonly Title[], currentWeek: number, startWeek = 0): TitleStats {
  const reigns = titles.flatMap((t) => t.history.filter((r) => r.holderIds.includes(wrestlerId)));
  const lengths = reigns.map((r) => reignLength(r, currentWeek, startWeek));
  return {
    reigns: reigns.length,
    weeks: lengths.reduce((a, b) => a + b, 0),
    defenses: reigns.reduce((sum, r) => sum + r.defenses, 0),
    longestWeeks: Math.max(0, ...lengths),
  };
}

/** Ordinea afișată a titlurilor: World, Secondary, Midcard, Tag, apoi după prestigiu. */
export function byTier(a: Title, b: Title): number {
  const order: TitleTier[] = ['World', 'Secondary', 'Midcard', 'Tag'];
  return order.indexOf(a.tier) - order.indexOf(b.tier) || b.prestige - a.prestige;
}
