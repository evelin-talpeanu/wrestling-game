import type { Crew } from './simulation';
import type { Chemistry, Contract, Feud, Promotion, Show, Stable, TagTeam, Title, Wrestler, Relationship } from './game';

/** Diferența aplicată atributelor unui wrestler (după clamp). */
export interface StatChange {
  popularity: number;
  momentum: number;
  fatigue: number;
}

/** Schimbările per wrestler, indexate după id. Lipsa unei chei = nicio schimbare. */
export type StatChanges = Record<string, StatChange>;

export type Weekday = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export interface DayAdvanceInput {
  currentDay: number; // Ziua absolută (1 = luni, Week 1, Year 1)
  wrestlers: readonly Wrestler[];
  promotion: Promotion;
  contracts: readonly Contract[];
  weekShow: Show | undefined; // Show-ul rulat în săptămâna curentă, dacă există
  otherShows?: readonly Show[]; // Show-urile AI din aceeași săptămână (pentru odihnă)
  moreShows?: readonly Show[]; // Celelalte show-uri principale ale jucătorului din săptămână (Faza 14)
}

export interface DayAdvanceOutcome {
  currentDay: number;
  wrestlers: Wrestler[];
  promotion: Promotion;
  /** true dacă s-a încheiat săptămâna (duminică → luni): odihnă + salarii. */
  weekEnded: boolean;
  payroll: number; // 0 dacă săptămâna nu s-a încheiat
  healedIds: string[]; // Wrestlerii care s-au vindecat la finalul săptămânii (gol dacă nu s-a încheiat)
}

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

/** Intrarea pipeline-ului complet al unui show (jucător sau AI). */
export interface ShowPipelineInput {
  draft: Show; // Cardul, fără rating-uri
  wrestlers: readonly Wrestler[];
  promotion: Promotion;
  contracts: readonly Contract[];
  chemistry: readonly Chemistry[];
  titles: readonly Title[];
  feuds: readonly Feud[];
  recentShows?: readonly Show[]; // Show-urile anterioare (burnout); pot include și alte promoții
  tagTeams?: readonly TagTeam[]; // Experiența echipelor (Faza 11)
  stables?: readonly Stable[];   // Bonusul facțiunilor (Faza 11)
  crew?: Crew;                   // Personalul show-ului (arbitru, road agent, comentatori); lipsă = fără efect
  creativeEnergy?: number;       // Faza W4: energia creativă a promoției (0-100); lipsă = fără efect
  relationships?: readonly Relationship[]; // Relațiile dintre wrestleri; lipsă = fără efect
}

/** O accidentare nouă dintr-un show. */
export interface NewInjury {
  wrestlerId: string;
  weeks: number;
  segmentId: string;
}

/** Rezultatul pipeline-ului: show-ul rulat și toată starea pe care o schimbă. */
export interface ShowPipelineOutcome extends ShowOutcome {
  titles: Title[];
  feuds: Feud[];
  injuries: NewInjury[];
  chemistry: Chemistry[]; // Chimia după show (evoluează cu meciurile, Faza 11)
  tagTeams: TagTeam[];    // Experiența echipelor după show
}

export interface WeekAdvanceInput {
  currentWeek: number;
  wrestlers: readonly Wrestler[];
  promotion: Promotion;
  contracts: readonly Contract[];
  weekShow: Show | undefined; // Show-ul rulat în săptămâna care se încheie, dacă există
  otherShows?: readonly Show[]; // Show-urile AI din aceeași săptămână (pentru odihnă)
  moreShows?: readonly Show[]; // Celelalte show-uri principale ale jucătorului din săptămână (Faza 14)
}

export interface WeekAdvanceOutcome {
  currentWeek: number;
  wrestlers: Wrestler[];
  promotion: Promotion;
  payroll: number;
  healedIds: string[];
}
