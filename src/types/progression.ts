import type { Contract, Promotion, Show, Wrestler } from './game';

/** Diferența aplicată atributelor unui wrestler (după clamp). */
export interface StatChange {
  popularity: number;
  momentum: number;
  fatigue: number;
}

/** Schimbările per wrestler, indexate după id. Lipsa unei chei = nicio schimbare. */
export type StatChanges = Record<string, StatChange>;

/** Data în calendarul jocului (derivată din numărul absolut al săptămânii). */
export interface CalendarDate {
  year: number;
  week: number; // Săptămâna din an, 1 - WEEKS_PER_YEAR
}

export interface ShowProcessingInput {
  show: Show; // Show deja simulat (segmente cu rating, overallRating)
  wrestlers: readonly Wrestler[];
  promotion: Promotion;
  contracts: readonly Contract[];
}

export interface ShowOutcome {
  show: Show; // Cu revenue și expenses completate
  wrestlers: Wrestler[];
  promotion: Promotion;
  changes: StatChanges;
}

export interface WeekAdvanceInput {
  currentWeek: number;
  wrestlers: readonly Wrestler[];
  promotion: Promotion;
  contracts: readonly Contract[];
  weekShow: Show | undefined; // Show-ul rulat în săptămâna care se încheie, dacă există
}

export interface WeekAdvanceOutcome {
  currentWeek: number;
  wrestlers: Wrestler[];
  promotion: Promotion;
  payroll: number;
}
