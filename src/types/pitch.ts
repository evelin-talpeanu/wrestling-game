import type { Stipulation } from './game';

/** Faza W5: ce propune un wrestler. */
export type PitchKind = 'Feud' | 'TitleShot' | 'Turn' | 'Stipulation';

/**
 * Open = așteaptă răspunsul jucătorului; Accepted = promisă, trebuie livrată până la `dueWeek`;
 * Done / Flopped = livrată (bine / slab); Declined; Expired = ignorată; Broken = promisă și nelivrată.
 */
export type PitchStatus = 'Open' | 'Accepted' | 'Done' | 'Flopped' | 'Declined' | 'Expired' | 'Broken';

export interface Pitch {
  id: string;
  wrestlerId: string;
  kind: PitchKind;
  targetId?: string; // Feud / Stipulation: rivalul; TitleShot: campionul
  titleId?: string; // TitleShot
  stipulation?: Stipulation; // Stipulation
  week: number; // săptămâna propunerii
  expiresWeek: number; // ultima săptămână în care se poate răspunde
  status: PitchStatus;
  dueWeek?: number; // Accepted: ultima săptămână în care trebuie livrată
  rating?: number; // Done / Flopped: nota segmentului
}