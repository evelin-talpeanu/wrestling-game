import { estimate, estimateMid, type ScoutedAttr } from '@/engine/scoutingEngine';
import { popularityIn } from '@/engine/regionEngine';
import { PUSH_LEVELS, type Alignment, type Chemistry, type PushLevel, type RegionId, type Wrestler } from '@/types/game';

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
  | 'morale'
  | 'regionPop'
  | 'mic'
  | 'charisma'
  | 'starQuality'
  | 'psychology'
  | 'contract';
export type SortDirection = 'asc' | 'desc';

/** Situația contractuală a unui wrestler față de jucător (Faza 20). */
export type ContractStatus = 'Mine' | 'Elsewhere' | 'PerAppearance' | 'Free';
export const CONTRACT_STATUSES: readonly ContractStatus[] = ['Mine', 'Elsewhere', 'PerAppearance', 'Free'];

export interface RosterFilter {
  search: string;
  alignment: Alignment | 'All';
  push: PushLevel | 'All';
  /** Faza 20: intervale, regiune, contract, accidentări. */
  ageMin?: number;
  ageMax?: number;
  popMin?: number; // Popularitatea minimă (în `region`, dacă e aleasă)
  region?: RegionId; // Lipsă = popularitatea globală
  contract?: ContractStatus | 'All';
  injury?: 'All' | 'Healthy' | 'Injured';
}

export const DEFAULT_FILTER: RosterFilter = { search: '', alignment: 'All', push: 'All' };

/** Ce se știe despre un wrestler în afara lui (contracte, săptămâni rămase). */
export interface RosterInfo {
  statusOf?: (id: string) => ContractStatus;
  weeksLeftOf?: (id: string) => number | undefined; // Săptămânile rămase la promoția jucătorului
  /** Faza W6: cât știe jucătorul despre wrestler; sortarea după abilități folosește doar ce se vede. */
  knowledgeOf?: (id: string) => number;
}

/** Câte filtre diferă de cele implicite (pentru butonul Reset). */
export function isFiltered(f: RosterFilter): boolean {
  return (
    f.search.trim() !== '' ||
    f.alignment !== 'All' ||
    f.push !== 'All' ||
    f.ageMin !== undefined ||
    f.ageMax !== undefined ||
    f.popMin !== undefined ||
    f.region !== undefined ||
    (f.contract ?? 'All') !== 'All' ||
    (f.injury ?? 'All') !== 'All'
  );
}

/** Filtrul unui singur wrestler (Faza 20). */
export function matchesFilter(w: Wrestler, filter: RosterFilter, info: RosterInfo = {}): boolean {
  const q = filter.search.trim().toLowerCase();
  const pop = filter.region ? popularityIn(w, filter.region) : w.popularity;
  const contract = filter.contract ?? 'All';
  const injury = filter.injury ?? 'All';
  return (
    (q === '' || w.name.toLowerCase().includes(q)) &&
    (filter.alignment === 'All' || w.alignment === filter.alignment) &&
    (filter.push === 'All' || w.push === filter.push) &&
    (filter.ageMin === undefined || w.age >= filter.ageMin) &&
    (filter.ageMax === undefined || w.age <= filter.ageMax) &&
    (filter.popMin === undefined || pop >= filter.popMin) &&
    (contract === 'All' || info.statusOf?.(w.id) === contract) &&
    (injury === 'All' || (injury === 'Injured') === (w.injury !== undefined))
  );
}

const STYLE_KEY: Record<WrestlingStyle, ScoutedAttr> = { Brawler: 'brawling', Technician: 'technical', 'High-Flyer': 'aerial' };

/** Valoarea pe care o vede jucătorul (mijlocul intervalului; necunoscut = -1, la coadă). */
function seen(w: Wrestler, attr: ScoutedAttr, info: RosterInfo): number {
  const k = info.knowledgeOf?.(w.id) ?? 100;
  return estimateMid(estimate(w, attr, k)) ?? -1;
}

function sortValue(w: Wrestler, key: SortKey, region: RegionId | undefined, info: RosterInfo): string | number {
  switch (key) {
    case 'regionPop':
      return region ? popularityIn(w, region) : w.popularity;
    case 'mic':
    case 'charisma':
    case 'starQuality':
    case 'psychology':
      return seen(w, key, info);
    case 'contract':
      return info.weeksLeftOf?.(w.id) ?? Number.MAX_SAFE_INTEGER;
    case 'name':
      return w.name.toLowerCase();
    case 'alignment':
      return w.alignment;
    case 'push':
      // Main Event primul la ascending.
      return PUSH_LEVELS.indexOf(w.push);
    case 'style':
      return seen(w, STYLE_KEY[primaryStyle(w).style], info);
    default:
      return w[key];
  }
}

export function filterAndSortRoster(
  wrestlers: readonly Wrestler[],
  filter: RosterFilter,
  sortKey: SortKey,
  direction: SortDirection,
  info: RosterInfo = {},
): Wrestler[] {
  const dir = direction === 'asc' ? 1 : -1;
  return wrestlers
    .filter((w) => matchesFilter(w, filter, info))
    .toSorted((a, b) => {
      const va = sortValue(a, sortKey, filter.region, info);
      const vb = sortValue(b, sortKey, filter.region, info);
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
