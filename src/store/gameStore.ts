import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import {
  PLAYER_PROMOTION_ID,
  seedChemistry,
  seedContracts,
  seedPromotions,
  seedTitles,
  seedWrestlers,
} from '@/data';
import { isCardValid } from '@/engine/bookingValidation';
import { isShowDay, toCalendar, weekOfDay } from '@/engine/calendar';
import {
  applyShowHeat,
  createFeud,
  endFeud as endFeudEngine,
  validateNewFeud,
  weeklyFeudDecay,
} from '@/engine/feudEngine';
import { advanceDay as advanceDayEngine, processShow } from '@/engine/progressionEngine';
import { runShow as simulateShow } from '@/engine/showEngine';
import { processTitleMatches } from '@/engine/titleEngine';
import type { Segment, Show } from '@/types/game';
import type { GameData } from '@/types/save';
import { parseSaveGame, SAVE_STORAGE_KEY, SAVE_VERSION, serializeGame } from './saveGame';

export type { BookingCard, GameData } from '@/types/save';

type SegmentPatch = Partial<Omit<Segment, 'id' | 'rating' | 'notes'>>;

interface GameActions {
  setShowName: (name: string) => void;
  addSegment: (type: Segment['type']) => void;
  updateSegment: (id: string, patch: SegmentPatch) => void;
  removeSegment: (id: string) => void;
  moveSegment: (id: string, direction: -1 | 1) => void;
  clearCard: () => void;
  /** Simulează cardul, aplică progresia și venitul. Returnează show-ul sau null dacă nu se poate rula. */
  runShow: () => Show | null;
  /** Ziua următoare. La final de săptămână: odihnă, salarii, card nou. */
  advanceDay: () => { weekEnded: boolean; payroll: number };
  /** Pornește un feud între doi wrestleri. Returnează erorile (listă goală = pornit). */
  startFeud: (wrestlerIds: [string, string]) => string[];
  endFeud: (id: string) => void;
  /** Șterge salvarea și pornește un joc nou. */
  resetSave: () => void;
  /** Încarcă un fișier de salvare. Aruncă eroare dacă e invalid. */
  importSave: (json: string) => void;
  exportSave: () => string;
}

export type GameState = GameData & GameActions;

export function defaultShowName(absoluteDay: number): string {
  return `Week ${toCalendar(weekOfDay(absoluteDay)).week} Show`;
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
    currentDay: 1,
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: structuredClone(seedWrestlers),
    promotions: structuredClone(seedPromotions),
    chemistry: structuredClone(seedChemistry),
    contracts: structuredClone(seedContracts),
    titles: structuredClone(seedTitles),
    feuds: [],
    booking: { showName: defaultShowName(1), segments: [] },
    showHistory: [],
    lastShowChanges: {},
  };
}

/** Extrage doar datele serializabile din store (fără acțiuni). */
export function pickGameData(s: GameData): GameData {
  return {
    currentDay: s.currentDay,
    playerPromotionId: s.playerPromotionId,
    wrestlers: s.wrestlers,
    promotions: s.promotions,
    chemistry: s.chemistry,
    contracts: s.contracts,
    titles: s.titles,
    feuds: s.feuds,
    booking: s.booking,
    showHistory: s.showHistory,
    lastShowChanges: s.lastShowChanges,
  };
}

/** Săptămâna absolută curentă (derivată din zi). */
export function selectCurrentWeek(s: GameData): number {
  return weekOfDay(s.currentDay);
}

/** Show-ul rulat în săptămâna curentă, dacă există. */
export function selectWeekShow(s: GameData): Show | undefined {
  const week = selectCurrentWeek(s);
  return s.showHistory.find((show) => show.week === week);
}

export function selectPlayerPromotion(s: GameData) {
  return s.promotions.find((p) => p.id === s.playerPromotionId);
}

/** localStorage cu același format și aceeași validare ca la Export/Import. */
const saveStorage: PersistStorage<GameData> = {
  getItem: (name) => {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(name);
    if (!raw) return null;
    try {
      return { state: parseSaveGame(raw), version: SAVE_VERSION };
    } catch (err) {
      console.warn('Ignoring invalid saved game:', err);
      return null;
    }
  },
  setItem: (name, value) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(name, serializeGame(value.state));
  },
  removeItem: (name) => {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(name);
  },
};

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => {
      const updateSegments = (fn: (segments: Segment[]) => Segment[]) =>
        set((s) => ({ booking: { ...s.booking, segments: fn(s.booking.segments) } }));

      return {
        ...createInitialGameData(),

        setShowName: (showName) => set((s) => ({ booking: { ...s.booking, showName } })),

        addSegment: (type) => updateSegments((segs) => [...segs, newSegment(type)]),

        updateSegment: (id, patch) =>
          updateSegments((segs) =>
            segs.map((seg) => {
              if (seg.id !== id) return seg;
              const next: Segment = { ...seg, ...patch };
              // Un angle nu are câștigător, Road Agent Notes de meci sau titlu în joc.
              if (next.type === 'Angle') {
                next.winnerId = undefined;
                next.roadAgentNotes = [];
                next.titleId = undefined;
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

        clearCard: () => set((s) => ({ booking: { showName: defaultShowName(s.currentDay), segments: [] } })),

        runShow: () => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (
            !promotion ||
            !isShowDay(s.currentDay) ||
            selectWeekShow(s) ||
            !isCardValid(s.booking.segments, s.wrestlers, s.titles)
          ) {
            return null;
          }

          const draft: Show = {
            id: crypto.randomUUID(),
            name: s.booking.showName.trim() || defaultShowName(s.currentDay),
            week: selectCurrentWeek(s),
            promotionId: promotion.id,
            segments: s.booking.segments,
          };
          const rated = simulateShow(draft, {
            wrestlers: s.wrestlers,
            promotion,
            chemistry: s.chemistry,
            titles: s.titles,
            feuds: s.feuds,
          });
          const withTitles = processTitleMatches(rated, s.titles, s.wrestlers);
          const withHeat = applyShowHeat(withTitles.show, s.feuds, s.wrestlers);
          const outcome = processShow({
            show: withHeat.show,
            wrestlers: s.wrestlers,
            promotion,
            contracts: s.contracts,
          });

          set({
            titles: withTitles.titles,
            feuds: withHeat.feuds,
            wrestlers: outcome.wrestlers,
            promotions: s.promotions.map((p) => (p.id === promotion.id ? outcome.promotion : p)),
            showHistory: [...s.showHistory, outcome.show],
            lastShowChanges: outcome.changes,
          });
          return outcome.show;
        },

        advanceDay: () => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return { weekEnded: false, payroll: 0 };
          const outcome = advanceDayEngine({
            currentDay: s.currentDay,
            wrestlers: s.wrestlers,
            promotion,
            contracts: s.contracts,
            weekShow: selectWeekShow(s),
          });
          if (!outcome.weekEnded) {
            set({ currentDay: outcome.currentDay });
          } else {
            // Cardul se golește doar dacă a fost folosit; un card nerulat rămâne pentru săptămâna nouă.
            const ranShow = selectWeekShow(s) !== undefined;
            const keepName = !ranShow && s.booking.showName !== defaultShowName(s.currentDay);
            set({
              currentDay: outcome.currentDay,
              wrestlers: outcome.wrestlers,
              promotions: s.promotions.map((p) => (p.id === promotion.id ? outcome.promotion : p)),
              feuds: weeklyFeudDecay(s.feuds, selectWeekShow(s), selectCurrentWeek(s)),
              booking: {
                showName: keepName ? s.booking.showName : defaultShowName(outcome.currentDay),
                segments: ranShow ? [] : s.booking.segments,
              },
            });
          }
          return { weekEnded: outcome.weekEnded, payroll: outcome.payroll };
        },

        startFeud: (wrestlerIds) => {
          const s = get();
          const errors = validateNewFeud(wrestlerIds, s.feuds, s.wrestlers);
          if (errors.length > 0) return errors;
          const feud = createFeud(crypto.randomUUID(), s.playerPromotionId, wrestlerIds, selectCurrentWeek(s));
          set({ feuds: [...s.feuds, feud] });
          return [];
        },

        endFeud: (id) =>
          set((s) => ({ feuds: s.feuds.map((f) => (f.id === id ? endFeudEngine(f, selectCurrentWeek(s)) : f)) })),

        resetSave: () => {
          useGameStore.persist.clearStorage();
          set(createInitialGameData());
        },

        importSave: (json) => set(parseSaveGame(json)),

        exportSave: () => serializeGame(pickGameData(get())),
      };
    },
    {
      name: SAVE_STORAGE_KEY,
      version: SAVE_VERSION,
      storage: saveStorage,
      partialize: (s) => pickGameData(s),
    },
  ),
);
