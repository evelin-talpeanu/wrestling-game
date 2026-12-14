import type { ShowType } from './game';

/** Un meci arhivat (Faza W1): ce rămâne după ce show-ul iese din istoricul scurt. */
export interface ArchivedMatch {
  promotionId: string;
  showId: string;
  showName: string;
  week: number;
  rating: number;
  participantIds: string[];
  winnerId?: string;
  titleId?: string;
}

/** Un show arhivat: nota, spectatorii și venitul. */
export interface ArchivedShow {
  id: string;
  promotionId: string;
  name: string;
  week: number;
  type: ShowType;
  rating: number;
  attendance: number;
  revenue: number;
}

/** Un storyline încheiat, cu scorul lui istoric. */
export interface ArchivedFeud {
  id: string;
  promotionId: string;
  wrestlerIds: [string, string];
  allies?: [string[], string[]];
  startedWeek: number;
  endedWeek: number;
  peakHeat: number;
  segments: number;
  avgRating: number;
  blowOff: boolean;
  titleIds: string[];
  score: number;
}

/** O legendă a unei promoții (statut câștigat în joc sau scris în pachet). */
export interface Legend {
  wrestlerId: string;
  promotionId: string;
  sinceWeek: number;
}

/** Arhiva istoriei (Faza W1): compactă, păstrată toată salvarea. */
export interface HistoryArchive {
  matches: ArchivedMatch[];
  shows: ArchivedShow[];
  feuds: ArchivedFeud[];
  legends: Legend[];
  rivalries?: Rivalry[]; // Faza W2
}

/**
 * O rivalitate (Faza W2): perechea de wrestleri care s-au înfruntat des și bine. Punctele vin din meciuri bune,
 * titluri puse în joc și angle-uri; peste prag, rivalitatea e recunoscută și rămâne în istorie.
 */
export interface Rivalry {
  aId: string; // id-urile sortate
  bId: string;
  points: number;
  matches: number;
  ratingSum: number; // suma notelor meciurilor dintre ei (media = ratingSum / matches)
  bestRating: number;
  titleMatches: number;
  firstWeek: number;
  lastWeek: number;
  recognizedWeek?: number;
  revivals?: number; // de câte ori a fost reluată
  lastRevivalWeek?: number;
}
