import type { Contract, Feud, Segment, Show, Title, Wrestler } from '@/types/game';
import type { HistoryArchive } from '@/types/history';
import { SUGGESTIONS } from './balance';
import { feudMembers, isActive } from './feudEngine';
import { isRecognized, RIVALRY } from './rivalryEngine';

export { SUGGESTIONS };

/** Ce face butonul unei sugestii. */
export type SuggestionAction =
  | { type: 'bookMatch'; wrestlerIds: [string, string]; titleId?: string }
  | { type: 'startFeud'; wrestlerIds: [string, string] }
  | { type: 'open'; path: string };

export type SuggestionKind = 'titleIdle' | 'feudStalled' | 'hotWrestler' | 'unused' | 'expiring' | 'ppvNoCard' | 'revival';

export interface Suggestion {
  /** Stabil cât timp situația e aceeași (folosit la ascundere). */
  id: string;
  kind: SuggestionKind;
  text: string;
  /** Mai mare = mai important. */
  priority: number;
  action?: SuggestionAction;
  actionLabel?: string;
}

export interface SuggestionInput {
  week: number;
  startWeek: number;
  playerPromotionId: string;
  wrestlers: readonly Wrestler[];
  /** Contractele promoției jucătorului (fără filiale). */
  contracts: readonly Contract[];
  titles: readonly Title[];
  feuds: readonly Feud[];
  /** Show-urile principale ale jucătorului, în ordine cronologică. */
  shows: readonly Show[];
  history?: HistoryArchive;
  card: readonly Segment[];
  nextShow?: { daysLeft: number; isPpv: boolean; name?: string };
  /** Skill-ul assistant bookerului; lipsă = fără booker (doar avertismentele de bază). */
  bookerSkill?: number;
}

/**
 * Asistentul (Faza W3): sugestii, niciodată decizii. Fără booker: titluri neapărate, contracte care expiră, PPV fără card.
 * Cu booker (skill `>= 40`): și storyline-uri blocate, wrestleri în formă, wrestleri nefolosiți, rivalități gata de reluare.
 * Ordonate după importanță, cel mult `SUGGESTIONS.max`.
 */
export function assistantSuggestions(input: SuggestionInput): Suggestion[] {
  const { week, wrestlers } = input;
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  const signed = new Set(input.contracts.map((c) => c.wrestlerId));
  const healthy = (id: string) => signed.has(id) && !byId.get(id)?.injury;
  const full = (input.bookerSkill ?? 0) >= SUGGESTIONS.fullSkill;
  const out: Suggestion[] = [];

  // PPV-ul vine și cardul e gol.
  const next = input.nextShow;
  if (next?.isPpv && next.daysLeft <= SUGGESTIONS.ppvDays && input.card.length === 0) {
    out.push({
      id: `ppv:${week}`,
      kind: 'ppvNoCard',
      text: `${next.name ?? 'Your pay-per-view'} is in ${next.daysLeft} day${next.daysLeft === 1 ? '' : 's'} and the card is empty.`,
      priority: 100,
      action: { type: 'open', path: '/booker' },
      actionLabel: 'Open the Booker',
    });
  }

  // Titluri nepuse în joc de 3+ săptămâni (un contender diferit pentru fiecare titlu, niciun campion).
  const champions = new Set(input.titles.flatMap((t) => t.holderIds));
  const suggested = new Set<string>();
  for (const t of input.titles.toSorted((a, b) => b.prestige - a.prestige)) {
    if (t.holderIds.length === 0 || !t.holderIds.every(healthy)) continue;
    const won = t.history.at(-1)?.wonWeek ?? 0;
    const since = t.lastDefendedWeek ?? (won > 0 ? won : input.startWeek);
    const idle = week - since;
    if (idle < SUGGESTIONS.titleIdleWeeks) continue;
    const champion = t.holderIds[0] as string;
    // contender-ul ales mai jos e rezervat pentru acest titlu
    const contender =
      t.tier === 'Tag'
        ? undefined
        : wrestlers
            .filter((w) => healthy(w.id) && !champions.has(w.id) && !suggested.has(w.id))
            .toSorted((a, b) => b.popularity + b.momentum - (a.popularity + a.momentum))[0];
    if (contender) suggested.add(contender.id);
    out.push({
      id: `title:${t.id}:${since}`,
      kind: 'titleIdle',
      text: `The ${t.name} hasn't been defended for ${idle} weeks (it loses prestige from ${SUGGESTIONS.titleIdleWeeks + 1}).${contender ? ` ${contender.name} is the hottest contender.` : ''}`,
      priority: 80 + idle,
      ...(contender
        ? { action: { type: 'bookMatch', wrestlerIds: [champion, contender.id], titleId: t.id } as SuggestionAction, actionLabel: 'Book the defence' }
        : { action: { type: 'open', path: '/booker' } as SuggestionAction, actionLabel: 'Open the Booker' }),
    });
  }

  // Contracte importante care expiră.
  for (const c of input.contracts) {
    const w = byId.get(c.wrestlerId);
    const left = c.expiresWeek - week + 1;
    if (!w || w.retired || left > SUGGESTIONS.expiringWeeks || w.popularity < SUGGESTIONS.expiringPopularity) continue;
    out.push({
      id: `contract:${c.id}`,
      kind: 'expiring',
      text: `${w.name}'s contract runs out in ${left} week${left === 1 ? '' : 's'} (popularity ${w.popularity}).`,
      priority: 60 + w.popularity / 10,
      action: { type: 'open', path: '/contracts' },
      actionLabel: 'Go to Contracts',
    });
  }

  if (full) {
    const recent = input.shows.slice(-SUGGESTIONS.recentShows);
    const appeared = new Set(recent.flatMap((s) => s.segments.flatMap((seg) => [...seg.participantIds, ...(seg.runInId ? [seg.runInId] : [])])));

    // Storyline-uri care n-au mai apărut.
    for (const f of input.feuds) {
      if (!isActive(f) || f.promotionId !== input.playerPromotionId) continue;
      const lastShows = input.shows.slice(-SUGGESTIONS.stalledShows);
      if (lastShows.length < SUGGESTIONS.stalledShows) continue;
      const [a, b] = f.wrestlerIds;
      const seen = lastShows.some((s) => s.segments.some((seg) => seg.participantIds.includes(a) && seg.participantIds.includes(b)));
      if (seen) continue;
      const ready = healthy(a) && healthy(b);
      out.push({
        id: `feud:${f.id}:${input.shows.length}`,
        kind: 'feudStalled',
        text: `The storyline ${nameOf(a)} vs ${nameOf(b)} hasn't appeared in ${SUGGESTIONS.stalledShows} shows (heat ${f.heat}, it fades every quiet week).`,
        priority: 70,
        ...(ready
          ? { action: { type: 'bookMatch', wrestlerIds: [a, b] } as SuggestionAction, actionLabel: 'Book them' }
          : { action: { type: 'open', path: '/feuds' } as SuggestionAction, actionLabel: 'Open Feuds' }),
      });
    }

    // Wrestleri în formă, fără push pe măsură.
    for (const w of wrestlers) {
      if (!healthy(w.id) || w.momentum < SUGGESTIONS.hotMomentum || w.push === 'Main Event' || w.push === 'Upper Midcard') continue;
      out.push({
        id: `hot:${w.id}:${w.push}`,
        kind: 'hotWrestler',
        text: `${w.name} is on a roll (momentum ${w.momentum}) but only has a ${w.push} push.`,
        priority: 40 + w.momentum / 10,
        action: { type: 'open', path: `/roster/${w.id}` },
        actionLabel: 'Open profile',
      });
    }

    // Wrestleri sănătoși lăsați pe dinafară.
    if (recent.length >= SUGGESTIONS.recentShows) {
      const unused = wrestlers
        .filter((w) => healthy(w.id) && !appeared.has(w.id))
        .toSorted((a, b) => b.popularity - a.popularity)
        .slice(0, SUGGESTIONS.unusedShown);
      for (const w of unused) {
        out.push({
          id: `unused:${w.id}:${input.shows.length}`,
          kind: 'unused',
          text: `${w.name} hasn't been used in the last ${SUGGESTIONS.recentShows} shows; their morale suffers.`,
          priority: 30 + w.popularity / 10,
          action: { type: 'open', path: `/roster/${w.id}` },
          actionLabel: 'Open profile',
        });
      }
    }

    // Rivalități gata de reluare (ambii în roster, fără feud).
    const inFeud = new Set(input.feuds.filter(isActive).flatMap(feudMembers));
    for (const r of input.history?.rivalries ?? []) {
      if (!isRecognized(r) || !healthy(r.aId) || !healthy(r.bId) || inFeud.has(r.aId) || inFeud.has(r.bId)) continue;
      const lastFeud = Math.max(
        r.lastRevivalWeek ?? -Infinity,
        ...(input.history?.feuds ?? []).filter((f) => f.wrestlerIds.includes(r.aId) && f.wrestlerIds.includes(r.bId)).map((f) => f.endedWeek),
      );
      const since = Number.isFinite(lastFeud) ? lastFeud : r.lastWeek;
      if (week - since < RIVALRY.revivalGap) continue;
      out.push({
        id: `revival:${r.aId}|${r.bId}:${r.revivals ?? 0}`,
        kind: 'revival',
        text: `${nameOf(r.aId)} and ${nameOf(r.bId)} haven't feuded in ${week - since} weeks. Fans remember their rivalry (${r.matches} matches).`,
        priority: 50,
        action: { type: 'startFeud', wrestlerIds: [r.aId, r.bId] },
        actionLabel: 'Revive the rivalry',
      });
    }
  }

  return out.toSorted((a, b) => b.priority - a.priority).slice(0, SUGGESTIONS.max);
}

/** Sugestiile rămase după cele ascunse (o sugestie ascunsă revine după `SUGGESTIONS.hideWeeks` săptămâni). */
export function visibleSuggestions(all: readonly Suggestion[], hidden: Readonly<Record<string, number>> | undefined, week: number): Suggestion[] {
  return all.filter((s) => hidden?.[s.id] === undefined || week - (hidden[s.id] ?? 0) >= SUGGESTIONS.hideWeeks);
}
