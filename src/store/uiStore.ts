import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { RosterFilter, SortKey } from '@/lib/roster';

/** Un filtru de Roster salvat cu un nume (Faza 20). */
export interface SavedFilter {
  name: string;
  filter: RosterFilter;
}

/**
 * Preferințele de interfață (Faza 20), separate de salvarea jocului (cheia `wrestling-game-ui`):
 * coloanele ascunse din Roster, filtrele salvate și shortlist-ul de wrestleri urmăriți.
 */
interface UiState {
  hiddenColumns: SortKey[];
  savedFilters: SavedFilter[];
  shortlist: string[];
  toggleColumn: (key: SortKey) => void;
  saveFilter: (name: string, filter: RosterFilter) => void;
  deleteFilter: (name: string) => void;
  toggleShortlist: (wrestlerId: string) => void;
}

/** Coloanele ascunse implicit (cele noi din Faza 20). */
export const DEFAULT_HIDDEN: SortKey[] = ['regionPop', 'mic', 'charisma', 'starQuality', 'psychology', 'contract'];

export const UI_STORAGE_KEY = 'wrestling-game-ui';

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      hiddenColumns: DEFAULT_HIDDEN,
      savedFilters: [],
      shortlist: [],
      toggleColumn: (key) =>
        set((s) => ({
          hiddenColumns: s.hiddenColumns.includes(key) ? s.hiddenColumns.filter((k) => k !== key) : [...s.hiddenColumns, key],
        })),
      saveFilter: (name, filter) =>
        set((s) => ({ savedFilters: [...s.savedFilters.filter((f) => f.name !== name), { name, filter }] })),
      deleteFilter: (name) => set((s) => ({ savedFilters: s.savedFilters.filter((f) => f.name !== name) })),
      toggleShortlist: (wrestlerId) =>
        set((s) => ({
          shortlist: s.shortlist.includes(wrestlerId) ? s.shortlist.filter((id) => id !== wrestlerId) : [...s.shortlist, wrestlerId],
        })),
    }),
    { name: UI_STORAGE_KEY },
  ),
);
