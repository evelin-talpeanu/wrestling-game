import type { Chemistry, Contract, Feud, Promotion, Segment, Show, Stable, TagTeam, Title, Wrestler } from './game';
import type { StatChanges } from './progression';
import type { WorldEvent } from './world';

/** Cardul în lucru din Booker. */
export interface BookingCard {
  showName: string;
  segments: Segment[]; // Ordinea de pe card: ultimul = Main Event
}

/** Starea serializabilă a jocului (se salvează în localStorage și la Export JSON). */
export interface GameData {
  currentDay: number; // Ziua absolută (1 = luni, Week 1, Year 1); săptămâna se derivă din ea
  playerPromotionId: string;
  wrestlers: Wrestler[];
  promotions: Promotion[];
  chemistry: Chemistry[];
  contracts: Contract[];
  titles: Title[];
  tagTeams: TagTeam[];
  stables: Stable[]; // Facțiunile (Faza 11), ale tuturor promoțiilor
  feuds: Feud[];
  /** wrestlerId → săptămâna până la care refuză să negocieze (după o ofertă insultătoare). */
  negotiationLocks: Record<string, number>;
  booking: BookingCard;
  showHistory: Show[]; // Show-urile jucătorului, în ordine cronologică
  worldShows: Show[]; // Show-urile promoțiilor AI, în ordine cronologică (ultimele WORLD_SHOWS_KEPT)
  worldNews: WorldEvent[]; // Mișcările de contracte ale promoțiilor AI, în ordine cronologică (ultimele WORLD_NEWS_KEPT)
  lastShowChanges: StatChanges; // Schimbările aplicate de ultimul show rulat
  rngState: number; // Starea generatorului aleatoriu (uint32): același joc salvat continuă identic
}

/** Formatul fișierului de salvare. */
export interface SaveFile {
  version: number;
  savedAt: string; // ISO date
  data: GameData;
}
