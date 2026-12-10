import { create } from 'zustand';
import { PLAYER_PROMOTION_ID, seedChemistry, seedPromotions, seedWrestlers } from '@/data';
import { isCardValid } from '@/engine/bookingValidation';
import { runShow as simulateShow } from '@/engine/showEngine';
import type { Chemistry, Promotion, Segment, Show, Wrestler } from '@/types/game';

/** Cardul în lucru din Booker. */
export interface BookingCard {
  showName: string;
  segments: Segment[]; // Ordinea de pe card: ultimul = Main Event
}

/** Starea serializabilă a jocului (doar date simple → JSON pentru Save/Load în Faza 3). */
export interface GameData {
  currentWeek: number;
  playerPromotionId: string;
  wrestlers: Wrestler[];
  promotions: Promotion[];
  chemistry: Chemistry[];
  booking: BookingCard;
  lastShow: Show | null;
}

type SegmentPatch = Partial<Omit<Segment, 'id' | 'rating' | 'notes'>>;

interface GameActions {
  newGame: () => void;
  setShowName: (name: string) => void;
  addSegment: (type: Segment['type']) => void;
  updateSegment: (id: string, patch: SegmentPatch) => void;
  removeSegment: (id: string) => void;
  moveSegment: (id: string, direction: -1 | 1) => void;
  clearCard: () => void;
  /** Simulează cardul curent; returnează show-ul rezultat sau null dacă cardul e invalid. */
  runShow: () => Show | null;
}

export type GameState = GameData & GameActions;

function defaultShowName(week: number): string {
  return `Week ${week} Show`;
}

function newSegment(type: Segment['type']): Segment {
  return {
    id: crypto.randomUUID(),
    type,
    participantIds: [],
    durationMinutes: type === 'Match' ? 10 : 5,
    roadAgentNotes: [],
  };
}

export function createInitialGameData(): GameData {
  return {
    currentWeek: 1,
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: structuredClone(seedWrestlers),
    promotions: structuredClone(seedPromotions),
    chemistry: structuredClone(seedChemistry),
    booking: { showName: defaultShowName(1), segments: [] },
    lastShow: null,
  };
}

export const useGameStore = create<GameState>()((set, get) => {
  const updateSegments = (fn: (segments: Segment[]) => Segment[]) =>
    set((s) => ({ booking: { ...s.booking, segments: fn(s.booking.segments) } }));

  return {
    ...createInitialGameData(),

    newGame: () => set(createInitialGameData()),

    setShowName: (showName) => set((s) => ({ booking: { ...s.booking, showName } })),

    addSegment: (type) => updateSegments((segs) => [...segs, newSegment(type)]),

    updateSegment: (id, patch) =>
      updateSegments((segs) =>
        segs.map((seg) => {
          if (seg.id !== id) return seg;
          const next: Segment = { ...seg, ...patch };
          // Un angle nu are câștigător și nici Road Agent Notes de meci.
          if (next.type === 'Angle') {
            next.winnerId = undefined;
            next.roadAgentNotes = [];
          }
          // Câștigătorul trebuie să rămână printre participanți.
          if (next.winnerId !== undefined && !next.participantIds.includes(next.winnerId)) {
            next.winnerId = undefined;
          }
          return next;
        }),
      ),

    removeSegment: (id) => updateSegments((segs) => segs.filter((seg) => seg.id !== id)),

    moveSegment: (id, direction) =>
      updateSegments((segs) => {
        const from = segs.findIndex((seg) => seg.id === id);
        const to = from + direction;
        const moving = segs[from];
        if (from < 0 || to < 0 || to >= segs.length || !moving) return segs;
        const next = segs.filter((seg) => seg.id !== id);
        next.splice(to, 0, moving);
        return next;
      }),

    clearCard: () => set((s) => ({ booking: { showName: defaultShowName(s.currentWeek), segments: [] } })),

    runShow: () => {
      const s = get();
      const promotion = s.promotions.find((p) => p.id === s.playerPromotionId);
      if (!promotion || !isCardValid(s.booking.segments, s.wrestlers)) return null;

      const show: Show = {
        id: crypto.randomUUID(),
        name: s.booking.showName.trim() || defaultShowName(s.currentWeek),
        week: s.currentWeek,
        promotionId: promotion.id,
        segments: s.booking.segments,
      };
      const result = simulateShow(show, { wrestlers: s.wrestlers, promotion, chemistry: s.chemistry });
      set({ lastShow: result });
      return result;
    },
  };
});
