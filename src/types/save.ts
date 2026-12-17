import type { Pitch } from './pitch';
import type { HistoryArchive } from './history';
import type { Chemistry, Contract, DevFocus, DevGain, Feud, LedgerEntry, Promotion, Relationship, Segment, Show, TalentLoan, Stable, StaffMember, TagTeam, Title, TrainingSchool, VenueId, Wrestler } from './game';
import type { StatChanges } from './progression';
import type { RivalOffer } from './contract';
import type { WorldEvent } from './world';

/** Cardul în lucru din Booker. */
export interface BookingCard {
  showName: string;
  segments: Segment[]; // Ordinea de pe card: ultimul = Main Event
  venueId?: VenueId;    // Faza 16; lipsă = sala recomandată
  ticketPrice?: number; // Faza 16; lipsă = prețul de referință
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
  rivalOffers?: RivalOffer[]; // Faza 18: ofertele AI în curs (licitații)
  staff?: StaffMember[];      // Personalul (arbitri, comentatori, road agents); lipsă = cel din seed
  schools?: TrainingSchool[]; // Școlile de antrenament; lipsă = cele din seed
  relationships?: Relationship[]; // Relațiile dintre wrestleri; lipsă = cele din seed
  /** Relațiile dintre companii: cheia `a|b` (id-uri sortate) → -100..100; lipsă = cele din seed. */
  companyRelations?: Record<string, number>;
  history?: HistoryArchive; // Faza W1: arhiva istoriei (meciuri și show-uri record, storyline-uri, legende)
  loans?: TalentLoan[]; // Împrumuturile jucătorului (doar săptămâna curentă contează)
  /** Dreptul de prim refuz: absolvent → { promoția, săptămâna până la care AI-ul nu-l poate semna }. */
  firstRefusal?: Record<string, { promotionId: string; untilWeek: number }>;
  ledger?: LedgerEntry[]; // Faza 16: registrul financiar al jucătorului (ultimele LEDGER_KEPT intrări)
  hiddenSuggestions?: Record<string, number>; // Faza W3: sugestiile ascunse → săptămâna în care au fost ascunse
  creativeEnergy?: number; // Faza W4: energia creativă a promoției jucătorului (0-100; lipsă = 100)
  pitches?: Pitch[]; // Faza W5: propunerile wrestlerilor
  trust?: Record<string, number>; // Faza W5: încrederea fiecărui wrestler în jucător (0-100; lipsă = 50)
  scouting?: Record<string, number>; // Faza W6: cât știe jucătorul despre fiecare wrestler (0-100)
  scoutTargets?: string[]; // Faza W6: wrestlerii urmăriți de scouti
  releaseRequests?: Record<string, number>; // Cererile de plecare fără răspuns din familia jucătorului: wrestlerId → săptămâna cererii
  devFocus?: Record<string, DevFocus>; // Faza W7: pe ce se concentrează antrenamentul fiecărui tânăr al jucătorului
  devGains?: Record<string, DevGain[]>; // Faza W7: progresul din antrenament pe ultimele 52 de săptămâni
  startWeek?: number; // Săptămâna în care a început jocul (domniile de dinainte de start se numără de aici); lipsă = dedusă la încărcare
  rngState: number; // Starea generatorului aleatoriu (uint32): același joc salvat continuă identic
}

/** Formatul fișierului de salvare. */
export interface SaveFile {
  version: number;
  savedAt: string; // ISO date
  data: GameData;
}
