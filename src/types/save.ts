import type { Chemistry, Contract, Promotion, Segment, Show, Wrestler } from './game';
import type { StatChanges } from './progression';

/** Cardul în lucru din Booker. */
export interface BookingCard {
  showName: string;
  segments: Segment[]; // Ordinea de pe card: ultimul = Main Event
}

/** Starea serializabilă a jocului (se salvează în localStorage și la Export JSON). */
export interface GameData {
  currentWeek: number; // Numărul absolut al săptămânii (1, 2, 3, ...)
  playerPromotionId: string;
  wrestlers: Wrestler[];
  promotions: Promotion[];
  chemistry: Chemistry[];
  contracts: Contract[];
  booking: BookingCard;
  showHistory: Show[]; // În ordine cronologică
  lastShowChanges: StatChanges; // Schimbările aplicate de ultimul show rulat
}

/** Formatul fișierului de salvare. */
export interface SaveFile {
  version: number;
  savedAt: string; // ISO date
  data: GameData;
}
