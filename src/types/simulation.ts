import type { ShowType } from './game';
import type { Chemistry, Feud, Promotion, Show, Stable, TagTeam, Title, Wrestler } from './game';

/** Funcție RNG injectabilă: returnează un număr în [0, 1). */
export type Rng = () => number;

/** Datele de care are nevoie motorul pentru a simula un segment / show. */
export interface SimulationContext {
  wrestlers: readonly Wrestler[];
  promotion: Promotion;
  chemistry: readonly Chemistry[];
  titles?: readonly Title[]; // Pentru bonusul meciurilor cu titlu în joc
  feuds?: readonly Feud[];   // Pentru bonusul segmentelor dintre rivali
  recentShows?: readonly Show[]; // Show-urile anterioare ale promoției, pentru burnout (perechi repetate)
  tagTeams?: readonly TagTeam[]; // Pentru bonusul de experiență al echipelor
  stables?: readonly Stable[];   // Pentru bonusul facțiunilor
  showType?: ShowType;           // Faza 14: bonusurile de PPV (setat de runShow)
}

/** Rezultatul simulării unui singur segment (meci sau angle). */
export interface SegmentResult {
  rating: number;   // 0 - 100, rotunjit
  notes: string[];  // Feedback text pentru jucător
}

/** Rezultatul performanței in-ring a unui wrestler într-un meci. */
export interface InRingPerformance {
  wrestlerId: string;
  value: number;    // Nerotunjit, poate fi sub 0 înainte de clamp-ul final
  notes: string[];
}
