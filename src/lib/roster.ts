import { PUSH_LEVELS, type Alignment, type Chemistry, type PushLevel, type Wrestler } from '@/types/game';

/** Helperi puri pentru afișarea Roster-ului (fără logică de simulare). */

export type WrestlingStyle = 'Brawler' | 'Technician' | 'High-Flyer';

/** Stilul principal = atributul cu valoarea cea mai mare dintre brawling/technical/aerial (vezi primarySkill în CLAUDE.md 6.1). */
export function primaryStyle(w: Wrestler): { style: WrestlingStyle; value: number } {
  const { brawling, technical, aerial } = w.inRing;
  if (brawling >= technical && brawling >= aerial) return { style: 'Brawler', value: brawling };
  if (technical >= aerial) return { style: 'Technician', value: technical };
  return { style: 'High-Flyer', value: aerial };
}

export type SortKey =
  | 'name'
  | 'age'
  | 'alignment'
  | 'push'
  | 'style'
  | 'popularity'
  | 'momentum'
  | 'fatigue'
  | 'wear'
  | 'morale';
export type SortDirection = 'asc' | 'desc';

export interface RosterFilter {
  search: string;
  alignment: Alignment | 'All';
  push: PushLevel | 'All';
}

export const DEFAULT_FILTER: RosterFilter = { search: '', alignment: 'All', push: 'All' };

function sortValue(w: Wrestler, key: SortKey): string | number {
  switch (key) {
    case 'name':
      return w.name.toLowerCase();
    case 'alignment':
      return w.alignment;
    case 'push':
      // Main Event primul la ascending.
      return PUSH_LEVELS.indexOf(w.push);
    case 'style':
      return primaryStyle(w).value;
    default:
      return w[key];
  }
}

export function filterAndSortRoster(
  wrestlers: readonly Wrestler[],
  filter: RosterFilter,
  sortKey: SortKey,
  direction: SortDirection,
): Wrestler[] {
  const q = filter.search.trim().toLowerCase();
  const dir = direction === 'asc' ? 1 : -1;
  return wrestlers
    .filter(
      (w) =>
        (q === '' || w.name.toLowerCase().includes(q)) &&
        (filter.alignment === 'All' || w.alignment === filter.alignment) &&
        (filter.push === 'All' || w.push === filter.push),
    )
    .toSorted((a, b) => {
      const va = sortValue(a, sortKey);
      const vb = sortValue(b, sortKey);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.name.localeCompare(b.name);
    });
}

/** Toate relațiile de chimie ale unui wrestler, cu id-ul partenerului. */
export function chemistryFor(
  wrestlerId: string,
  chemistry: readonly Chemistry[],
): { partnerId: string; type: Chemistry['type']; modifier: number }[] {
  return chemistry
    .filter((c) => c.wrestlerAId === wrestlerId || c.wrestlerBId === wrestlerId)
    .map((c) => ({
      partnerId: c.wrestlerAId === wrestlerId ? c.wrestlerBId : c.wrestlerAId,
      type: c.type,
      modifier: c.modifier,
    }))
    .toSorted((a, b) => b.modifier - a.modifier);
}
