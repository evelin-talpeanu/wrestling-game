import { create } from 'zustand';
import { PLAYER_PROMOTION_ID, seedChemistry, seedPromotions, seedWrestlers } from '@/data';
import type { Chemistry, Promotion, Wrestler } from '@/types/game';

/** Starea serializabilă a jocului (doar date simple → JSON pentru Save/Load în Faza 3). */
export interface GameData {
  currentWeek: number;
  playerPromotionId: string;
  wrestlers: Wrestler[];
  promotions: Promotion[];
  chemistry: Chemistry[];
}

interface GameActions {
  newGame: () => void;
}

export type GameState = GameData & GameActions;

export function createInitialGameData(): GameData {
  return {
    currentWeek: 1,
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: structuredClone(seedWrestlers),
    promotions: structuredClone(seedPromotions),
    chemistry: structuredClone(seedChemistry),
  };
}

export const useGameStore = create<GameState>()((set) => ({
  ...createInitialGameData(),
  newGame: () => set(createInitialGameData()),
}));
