import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DataPack } from '@/types/pack';

/** Pachetele de date create sau importate de utilizator (Faza 21), separate de salvări (`wrestling-game-packs`). */
interface PackState {
  packs: DataPack[];
  savePack: (pack: DataPack) => void; // Adaugă sau înlocuiește (după id)
  deletePack: (id: string) => void;
}

export const PACK_STORAGE_KEY = 'wrestling-game-packs';

export const usePackStore = create<PackState>()(
  persist(
    (set) => ({
      packs: [],
      savePack: (pack) =>
        set((s) => ({
          packs: s.packs.some((p) => p.id === pack.id) ? s.packs.map((p) => (p.id === pack.id ? pack : p)) : [...s.packs, pack],
        })),
      deletePack: (id) => set((s) => ({ packs: s.packs.filter((p) => p.id !== id) })),
    }),
    { name: PACK_STORAGE_KEY },
  ),
);
