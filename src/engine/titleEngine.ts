import type { Segment, Show, Title, TitleReign, Wrestler } from '@/types/game';
import { TITLES } from './balance';
import { isNonFinish } from './sidesEngine';

export { TITLES } from './balance';

function clampStat(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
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

/** Erorile de booking legate de titluri pentru un segment (listă goală = ok). */
export function validateTitleSegment(segment: Segment, titles: readonly Title[], wrestlers: readonly Wrestler[]): string[] {
  if (segment.titleId === undefined) return [];
  const title = titles.find((t) => t.id === segment.titleId);
  if (!title) return ['Unknown title.'];
  if (segment.type !== 'Match') return ['Only matches can be for a title.'];
  if (title.holderId !== undefined && !segment.participantIds.includes(title.holderId)) {
    const holder = wrestlers.find((w) => w.id === title.holderId)?.name ?? 'The champion';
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
 * - câștigătorul devine (sau rămâne) campion; domnia veche se închide cu `lostWeek`;
 * - o apărare reușită crește `defenses`;
 * - prestigiul titlului se ajustează după nota meciului;
 * - fiecare meci pentru titlu primește o notă text.
 * Funcție pură: returnează titluri și show noi.
 */
export function processTitleMatches(
  show: Show,
  titles: readonly Title[],
  wrestlers: readonly Wrestler[],
): { show: Show; titles: Title[] } {
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  let nextTitles: Title[] = titles.map((t) => t);

  const segments = show.segments.map((segment) => {
    const title = nextTitles.find((t) => t.id === segment.titleId);
    const { winnerId, rating } = segment;
    if (segment.type !== 'Match' || !title || winnerId === undefined || rating === undefined) return segment;

    let history = title.history;
    let note: string;
    // DQ / count-out: titlul nu își schimbă deținătorul. Campionul care pierde așa îl păstrează (apărare reușită).
    if (isNonFinish(segment) && title.holderId !== undefined && title.holderId !== winnerId) {
      history = history.map((r, i) => (i === history.length - 1 ? { ...r, defenses: r.defenses + 1 } : r));
      const updated: Title = { ...title, history, prestige: updateTitlePrestige(title.prestige, rating) };
      nextTitles = nextTitles.map((t) => (t.id === updated.id ? updated : t));
      const how = segment.finish === 'DQ' ? 'by disqualification' : 'by count-out';
      note = `${nameOf(title.holderId)} lost ${how} but retained the ${title.name}.`;
      return { ...segment, notes: [...(segment.notes ?? []), note] };
    }
    if (isNonFinish(segment) && title.holderId === undefined) {
      // Un titlu vacant nu se câștigă prin DQ sau count-out.
      const updated: Title = { ...title, prestige: updateTitlePrestige(title.prestige, rating) };
      nextTitles = nextTitles.map((t) => (t.id === updated.id ? updated : t));
      return { ...segment, notes: [...(segment.notes ?? []), `The ${title.name} remains vacant.`] };
    }
    if (title.holderId === winnerId) {
      history = history.map((r, i) => (i === history.length - 1 ? { ...r, defenses: r.defenses + 1 } : r));
      note = `${nameOf(winnerId)} retained the ${title.name}.`;
    } else {
      history = [
        ...history.map((r) => (r.lostWeek === undefined ? { ...r, lostWeek: show.week } : r)),
        { wrestlerId: winnerId, wonWeek: show.week, defenses: 0 },
      ];
      note =
        title.holderId === undefined
          ? `${nameOf(winnerId)} won the vacant ${title.name}!`
          : `NEW CHAMPION: ${nameOf(winnerId)} won the ${title.name}!`;
    }

    const updated: Title = {
      ...title,
      holderId: winnerId,
      history,
      prestige: updateTitlePrestige(title.prestige, rating),
    };
    nextTitles = nextTitles.map((t) => (t.id === updated.id ? updated : t));
    return { ...segment, notes: [...(segment.notes ?? []), note] };
  });

  return { show: { ...show, segments }, titles: nextTitles };
}

/** Durata unei domnii în săptămâni (până la `currentWeek` dacă e în curs). */
export function reignLength(reign: TitleReign, currentWeek: number): number {
  return Math.max(0, (reign.lostWeek ?? currentWeek) - reign.wonWeek);
}

/** Titlurile deținute de wrestlerii care au plecat devin vacante (domnia se încheie în `week`). */
export function vacateTitles(titles: readonly Title[], leftIds: ReadonlySet<string>, week: number): Title[] {
  return titles.map((t) => {
    if (t.holderId === undefined || !leftIds.has(t.holderId)) return t;
    const { holderId: _left, ...rest } = t;
    return { ...rest, history: t.history.map((r) => (r.lostWeek === undefined ? { ...r, lostWeek: week } : r)) };
  });
}

/** Titlurile deținute acum de un wrestler. */
export function titlesHeldBy(wrestlerId: string, titles: readonly Title[]): Title[] {
  return titles.filter((t) => t.holderId === wrestlerId);
}
