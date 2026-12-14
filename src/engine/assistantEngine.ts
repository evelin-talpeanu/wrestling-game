import type { BookingStyle, Feud, Segment, ShowType, StaffMember, TagTeam, Title, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import { type AiStorylines, bookAiCard } from './aiEngine';
import { ASSISTANT } from './balance';
import { styleAiCard } from './worldEngine';

export { ASSISTANT };

/** Ce face assistant bookerul: tot cardul, completează cardul, adaugă un meci sau un angle. */
export type AssistantMode = 'card' | 'fill' | 'match' | 'angle';

export interface AssistantInput {
  mode: AssistantMode;
  booker: StaffMember | undefined;
  /** Wrestlerii pe care jucătorul îi poate programa (cu contract sau împrumutați, neaccidentați). */
  roster: readonly Wrestler[];
  /** Cardul în lucru (ignorat la `card`, care îl înlocuiește). */
  existing: readonly Segment[];
  /** Titlurile jucătorului (principal, secundar, tag), feud-ul activ și echipele active. */
  titles: readonly Title[];
  feud?: Feud;
  tagTeams: readonly TagTeam[];
  style: BookingStyle;
  type: ShowType;
  idPrefix: string;
  rng?: Rng;
}

export type AssistantResult = { ok: true; segments: Segment[]; added: number } | { ok: false; error: string };

/** Ce poate face un booker după skill (`ASSISTANT`): sub 40 doar titlul principal; de la 40 storyline-uri; de la 70 și stilul. */
export function assistantReach(skill: number): { storylines: boolean; style: boolean } {
  return { storylines: skill >= ASSISTANT.storylineSkill, style: skill >= ASSISTANT.styleSkill };
}

/**
 * Assistant bookerul (după TEW IX): folosește booking-ul AI (`bookAiCard`) pe rosterul jucătorului.
 * - `card`: un card nou, care îl înlocuiește pe cel în lucru;
 * - `fill`: cardul lui, cu wrestlerii care nu sunt deja pe card, pus înaintea segmentelor jucătorului (care rămân Main Event);
 * - `match` / `angle`: doar cel mai important meci (sau angle-ul) din cardul lui, adăugat la începutul cardului.
 * Titlurile deja puse în joc pe card și cele ai căror campioni nu sunt disponibili nu se folosesc.
 */
export function assistantBook(input: AssistantInput): AssistantResult {
  const { booker, mode } = input;
  if (!booker) return { ok: false, error: 'Hire an assistant booker on the Staff page first.' };
  const keep = mode === 'card' ? [] : input.existing;
  const busy = new Set(keep.flatMap((s) => [...s.participantIds, ...(s.runInId ? [s.runInId] : [])]));
  const roster = input.roster.filter((w) => !busy.has(w.id));
  const usedTitles = new Set(keep.flatMap((s) => (s.titleId ? [s.titleId] : [])));
  const free = new Set(roster.map((w) => w.id));
  const usable = (t: Title | undefined) => (t && !usedTitles.has(t.id) && t.holderIds.every((id) => free.has(id)) ? t : undefined);
  const reach = assistantReach(booker.skill);

  const individual = input.titles.filter((t) => t.tier !== 'Tag');
  const storylines: AiStorylines = {};
  const title = usable(individual[0]);
  if (title) storylines.title = title;
  if (reach.storylines) {
    const secondary = usable(individual[1]);
    if (secondary) storylines.secondaryTitle = secondary;
    const tagTitle = usable(input.titles.find((t) => t.tier === 'Tag'));
    if (tagTitle) storylines.tagTitle = tagTitle;
    const teams = input.tagTeams.filter((t) => t.wrestlerIds.every((id) => free.has(id)));
    if (teams.length > 0) storylines.tagTeams = teams;
    if (input.feud && input.feud.wrestlerIds.every((id) => free.has(id))) storylines.feud = input.feud;
  }

  let card = bookAiCard(roster, input.idPrefix, input.rng ?? Math.random, storylines);
  if (reach.style) card = styleAiCard(card, input.style, input.type, storylines.feud);
  if (card.length === 0) return { ok: false, error: 'Not enough rested wrestlers for the assistant to book.' };

  let added: Segment[];
  if (mode === 'match') {
    const match = card.findLast((s) => s.type === 'Match');
    if (!match) return { ok: false, error: 'Not enough rested wrestlers for another match.' };
    added = [match];
  } else if (mode === 'angle') {
    const angle = card.find((s) => s.type === 'Angle');
    if (!angle) return { ok: false, error: 'Nobody left for an angle.' };
    added = [angle];
  } else {
    added = card;
  }
  return { ok: true, segments: [...added, ...keep], added: added.length };
}
