import { knowledgeOf, SCOUTING, scoutsOf, weeklyScouting } from '@/engine/scoutingEngine';
import { answerPitch, applyPitchEffects, expirePitches, generatePitches, resolvePitches, trustMorale, trustOf, trustWageFactor } from '@/engine/pitchEngine';
import { clampEnergy, CREATIVE, showCreativeCost, weeklyCreativeRegen, writersQuality } from '@/engine/creativeEngine';
import { reviveFeuds, rivalRespect, rivalryNews, updateRivalries } from '@/engine/rivalryEngine';
import { archiveFeuds, archiveShows, crownLegends, emptyHistory, trackPeakHeat } from '@/engine/historyEngine';
import { assistantBook as assistantBookEngine, type AssistantMode } from '@/engine/assistantEngine';
import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import {
  PLAYER_PROMOTION_ID,
  seedChemistry,
  seedContracts,
  seedStaff,
  seedSchools,
  seedRelationships,
  seedWorld,
  seedPromotions,
  seedTagTeams,
  seedTitles,
  seedWrestlers,
} from '@/data';
import { aiDepartures, playHouseShow, runAiSigning, runAiWeek, tagTitleOf, titlesOfPromotion } from '@/engine/aiEngine';
import { isActive } from '@/engine/feudEngine';
import { activeTagTeams, aiFormTagTeams } from '@/engine/tagTeamEngine';
import { angleHasWinner } from '@/engine/angleEngine';
import { applyWeeklyMorale } from '@/engine/backstageEngine';
import { freeAgentCareers, givePerk as perkFor, type Perk, refuseRelease, releaseRequests, trackBench } from '@/engine/releaseEngine';
import { newGimmick, validateNewStable } from '@/engine/storylineEngine';
import { isCardValid } from '@/engine/bookingValidation';
import { dateOfDay, dayOfDate, firstDayOfWeek, formatShortDay, isLastDayOfWeek, MAX_TV_DAYS, parseIsoDate, scheduleOf, showSlotOn, WEEKDAYS, weekOfDay } from '@/engine/calendar';
import type { ShowSlot } from '@/engine/calendar';
import {
  CONTRACTS,
  evaluateOffer,
  expireContracts,
  isLocked,
  signContract,
  signedIds,
  chargeAiClauseCosts,
  travelCosts,
  winBonuses,
} from '@/engine/contractEngine';
import {
  createFeud,
  endFeud as endFeudEngine,
  validateAlly,
  validateNewFeud,
  weeklyFeudDecay,
} from '@/engine/feudEngine';
import { injuryNews, returnNews } from '@/engine/injuryEngine';
import { advanceDay as advanceDayEngine, appearedIds, calculateWeeklyPayroll } from '@/engine/progressionEngine';
import { randomSeed, seededRng } from '@/engine/rng';
import { copyCard, playShow } from '@/engine/showPipeline';
import { homeRegion, seedRegions } from '@/engine/regionEngine';
import { aiDividends, applyDebt, clampPrice, ECONOMY, ledgerForShow } from '@/engine/economyEngine';
import { aiBroadcastDeals, signMediaDeal, signSponsor, weeklyBroadcasting } from '@/engine/broadcastEngine';
import { titleInactivity } from '@/engine/titleEngine';
import { applyRosterMinimum } from '@/engine/sizeEngine';
import { COMPANIES, SCHOOLS } from '@/engine/balance';
import { adjustRelation, aiDiplomacy, aiLoans, aiTrades, chargeSigningBonuses, evaluateTrade, relationOf, swapContracts, loanedIds, loanQuote, relationKey, warRival, weeklyRelations } from '@/engine/companyEngine';

const relationKeyOf = (a: string, b: string, promotions: readonly { id: string; parentId?: string }[]) =>
  relationKey(promotions.find((p) => p.id === a)?.parentId ?? a, promotions.find((p) => p.id === b)?.parentId ?? b);
import { aiMerchMoves, changeMerchLevel, merchInfo, weeklyMerch } from '@/engine/merchEngine';
import { canMentor, cleanRelationships, evolveRelationships, mentorTraining, setMentor } from '@/engine/relationshipEngine';
import { cleanSchools, graduateYear, newDojo, paySchools, pruneFirstRefusal, reservedFor, setAffiliation } from '@/engine/schoolEngine';
import { ageStaff, aiHireStaff, bestIn, crewOf, fireStaff, freeOrphans, hireStaff, payStaff } from '@/engine/staffEngine';
import { aiDevelopmentMoves, developmentTraining, familyContract, logGains, moveContract, settleChildFinances } from '@/engine/developmentEngine';
import { bookingStyleOf, plannedAiShows, rivalShow, rumourNews, showNews } from '@/engine/worldEngine';
import {
  applyNewYear,
  availability,
  bestRivalOffer,
  departuresOf,
  endDepartedFeuds,
  pruneStablesByContract,
  releaseContract,
  releaseManagersByContract,
  runBidding,
  aiFillRoster,
  signExpiringWithRivals,
  vacateDeparted,
} from '@/engine/careerEngine';
import type { ContractOffer, OfferOutcome } from '@/types/contract';
import type { DealMonths, DevFocus, Feud, MediaPartnerId, RegionId, Segment, Show, ShowSchedule, ShowType, SponsorId, Title, VenueId } from '@/types/game';
import type { DataPack } from '@/types/pack';
import type { GameData } from '@/types/save';
import { parseSaveGame, SAVE_STORAGE_KEY, SAVE_VERSION, serializeGame } from './saveGame';

export type { BookingCard, GameData } from '@/types/save';

type SegmentPatch = Partial<Omit<Segment, 'id' | 'rating' | 'notes'>>;

interface GameActions {
  setShowName: (name: string) => void;
  /** Faza 16: sala și prețul biletului pentru show-ul în lucru (undefined = automat). */
  setVenue: (venueId: VenueId | undefined) => void;
  setTicketPrice: (price: number | undefined) => void;
  /** Faza 17: semnează un contract TV / un sponsor; returnează eroarea sau null. */
  signMediaDeal: (partnerId: MediaPartnerId, regions: RegionId[], months: DealMonths) => string | null;
  signSponsor: (sponsorId: SponsorId) => string | null;
  addSegment: (type: Segment['type']) => void;
  updateSegment: (id: string, patch: SegmentPatch) => void;
  /** Atașează un manager (alt wrestler din roster) sau îl scoate (`undefined`). */
  setManager: (wrestlerId: string, managerId: string | undefined) => void;
  /** Schimbă programul de show-uri al jucătorului (Faza 14). */
  setSchedule: (schedule: ShowSchedule) => void;
  /** Programează un PPV la o dată (`YYYY-MM-DD`, azi sau mai târziu). Returnează eroarea sau `null`. */
  addPpv: (name: string, date: string, region?: RegionId) => string | null;
  /** Anulează un PPV viitor. */
  removePpv: (id: string) => void;
  /** Schimbă gimmick-ul unui wrestler: unul nou pornește de la 40. */
  changeGimmick: (wrestlerId: string, name: string) => void;
  /** Creează o facțiune a jucătorului; returnează erorile (listă goală = creată). */
  createStable: (name: string, memberIds: string[]) => string[];
  disbandStable: (stableId: string) => void;
  /** Adaugă un aliat în tabăra `side` a unui storyline; returnează erorile. */
  addAlly: (feudId: string, side: 0 | 1, wrestlerId: string) => string[];
  removeAlly: (feudId: string, wrestlerId: string) => void;
  removeSegment: (id: string) => void;
  moveSegment: (id: string, direction: -1 | 1) => void;
  clearCard: () => void;
  /** Faza 20: copiază cardul ultimului show al jucătorului; returnează câte segmente au intrat. */
  copyLastCard: () => number;
  /** Faza W3: ascunde o sugestie a asistentului (revine după câteva săptămâni dacă e încă valabilă). */
  hideSuggestion: (id: string) => void;
  /** Faza W6: pune sau scoate un wrestler de pe lista scoutilor (cel mult 3 pe scout). */
  toggleScoutTarget: (wrestlerId: string) => string | null;
  /** Răspunsul la cererea de plecare a unui wrestler: îl lași să plece fără compensație sau refuzi. */
  answerReleaseRequest: (wrestlerId: string, grant: boolean) => void;
  /** O primă (un salariu lunar) sau timp liber pentru un wrestler din familia jucătorului; răspunde și unei cereri de plecare. Eroare = text. */
  givePerk: (wrestlerId: string, perk: Perk) => string | null;
  /** Faza W7: focusul antrenamentului unui wrestler al jucătorului (null = fără focus). */
  setDevFocus: (wrestlerId: string, focus: DevFocus | null) => void;
  /** Faza W6: regiunea în care lucrează un scout al jucătorului. */
  setScoutRegion: (staffId: string, region: RegionId) => void;
  /** Faza W5: răspunsul la propunerea unui wrestler; la acceptare, ideea intră în joc (feud pornit sau segment pe card). */
  answerPitch: (id: string, accept: boolean) => string[];
  /** Faza W3: adaugă pe card un meci propus de asistent (câștigătorul îl alege jucătorul). */
  addSuggestedMatch: (wrestlerIds: [string, string], titleId?: string) => void;
  /** Assistant bookerul face tot cardul, îl completează sau adaugă un meci / un angle (eroare sau null). */
  assistantBook: (mode: AssistantMode, type: ShowType) => string | null;
  /** Simulează cardul, aplică progresia și venitul. Returnează show-ul sau null dacă nu se poate rula. */
  runShow: () => Show | null;
  /**
   * Ziua următoare. La final de săptămână: show-uri AI, odihnă, salarii, contracte expirate,
   * semnări AI, card nou. `aiSigned` = agenții liberi semnați de AI („Promoție: Wrestler”).
   */
  advanceDay: () => AdvanceDayResult;
  /** Face o ofertă de contract. La acceptare semnează imediat. */
  negotiate: (wrestlerId: string, offer: ContractOffer) => NegotiationResult;
  /** Faza 18: concediază un wrestler (compensație pentru exclusivi). Returnează compensația plătită. */
  /** Concedierea; ree = fără compensație (plecare cerută de wrestler). */
  releaseWrestler: (wrestlerId: string, free?: boolean) => number;
  /** Developmental: trimite un wrestler la o filială a jucătorului sau îl aduce în rosterul principal (	o = promoția). */
  moveDevelopmental: (wrestlerId: string, to: string) => string | null;
  /** Schimb: un wrestler exclusiv al jucătorului pentru unul exclusiv al altei companii (dacă acceptă). */
  tradeWrestlers: (myId: string, theirId: string) => string | null;
  /** Personalul: angajează un membru liber pentru promoția jucătorului sau o filială a lui (eroare sau null). */
  hireStaffMember: (staffId: string, promotionId: string) => string | null;
  /** Școli: afiliere (25% din costuri, drept de prim refuz) sau încheierea ei. */
  setSchoolAffiliation: (schoolId: string, on: boolean) => string | null;
  /** Relații: un mentor pentru un tânăr din roster (sau încheierea mentoratului). */
  setMentorship: (mentorId: string, protegeId: string, on: boolean) => string | null;
  /** Merchandising: nivelul jucătorului (urcarea costă pornirea). */
  setMerchLevel: (level: number) => string | null;
  /** Relații între companii: împrumută un wrestler pentru show-urile săptămânii (taxa merge la compania lui). */
  borrowWrestler: (wrestlerId: string) => string | null;
  /** Un gest de bunăvoință: 10.000 de dolari pentru +10 la relație. */
  companyGoodwill: (otherId: string) => string | null;
  /** Relația coboară la război (-60). */
  declareWar: (otherId: string) => void;
  /** Școli: un dojo propriu (unul singur). */
  buildDojo: (region: RegionId, name: string) => string | null;
  upgradeDojo: (schoolId: string, what: 'facility' | 'training') => string | null;
  /** Închide dojo-ul jucătorului: devine o școală independentă. */
  closeDojo: (schoolId: string) => void;
  /** Concediază un membru al personalului jucătorului; returnează compensația plătită. */
  fireStaffMember: (staffId: string) => number;
  /** Pornește un feud între doi wrestleri. Returnează erorile (listă goală = pornit). */
  startFeud: (wrestlerIds: [string, string]) => string[];
  endFeud: (id: string) => void;
  /** Șterge salvarea și pornește un joc nou. */
  resetSave: () => void;
  /** Faza 21: joc nou dintr-un pachet de date (șterge salvarea curentă). */
  newGameFromPack: (pack: DataPack) => void;
  /** Încarcă un fișier de salvare. Aruncă eroare dacă e invalid. */
  importSave: (json: string) => void;
  exportSave: () => string;
}

export type GameState = GameData & GameActions;

export type NegotiationResult =
  | OfferOutcome
  | { kind: 'locked'; lockedUntilWeek: number }
  | { kind: 'unavailable' } // Are contract exclusiv cu altă promoție (sau s-a retras)
  | { kind: 'ppaOnly' } // Are contract per apariție în altă parte: acceptă doar tot per apariție
  | { kind: 'cantAfford' }; // Prima de semnare e mai mare decât banii promoției

export interface AdvanceDayResult {
  weekEnded: boolean;
  payroll: number;
  expired: string[];
  aiSigned: string[];
}

/** Câte show-uri AI se păstrează în salvare. */
export const WORLD_SHOWS_KEPT = 60;
/** Câte știri AI se păstrează în salvare. */
export const WORLD_NEWS_KEPT = 100;

export function defaultShowName(absoluteDay: number): string {
  return `Show · ${formatShortDay(absoluteDay)}`;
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

/** Un joc nou. `seed` = starea inițială a generatorului aleatoriu (implicit aleatorie). */
/** Numele implicit al show-ului dintr-o zi: numele PPV-ului programat atunci, altfel „Show · 14 Dec 2026”. */
function defaultNameOn(s: GameData, day: number): string {
  return showSlotOn(selectSchedule(s), day)?.ppv?.name ?? defaultShowName(day);
}

/** Numele show-ului: cel scris de jucător; altfel numele PPV-ului (dacă e unul) sau numele implicit. */
function showNameFor(typed: string, day: number, ppvName: string | undefined): string {
  const name = typed.trim();
  if (name && name !== defaultShowName(day) && name !== ppvName) return name;
  return ppvName ?? (name || defaultShowName(day));
}

export function createInitialGameData(
  seed: number = randomSeed(),
  startDate: string = seedWorld.startDate,
  pack?: DataPack,
): GameData {
  // Faza 21: un joc nou pornește dintr-un pachet de date (implicit: baza de date a jocului).
  const world = pack ?? {
    playerPromotionId: PLAYER_PROMOTION_ID,
    wrestlers: seedWrestlers,
    promotions: seedPromotions,
    contracts: seedContracts,
    titles: seedTitles,
    tagTeams: seedTagTeams,
    chemistry: seedChemistry,
  };
  // Jocul pornește la data din baza de date; săptămânile din seed (ex. expirarea contractelor) sunt relative la start.
  const startDay = dayOfDate(pack?.startDate ?? startDate);
  const shift = weekOfDay(startDay) - 1;
  return {
    startWeek: weekOfDay(startDay),
    rngState: seed,
    currentDay: startDay,
    playerPromotionId: world.playerPromotionId,
    wrestlers: seedRegions(structuredClone(world.wrestlers), world.contracts, world.promotions),
    // Faza 17: promoțiile AI pornesc cu cea mai bună rețea liberă și un sponsor.
    promotions: aiBroadcastDeals(structuredClone(world.promotions), world.playerPromotionId, weekOfDay(startDay)),
    chemistry: structuredClone(world.chemistry),
    contracts: world.contracts.map((c) => ({ ...c, expiresWeek: c.expiresWeek + shift })),
    titles: structuredClone(world.titles),
    tagTeams: structuredClone(world.tagTeams),
    feuds: [],
    negotiationLocks: {},
    booking: { showName: defaultShowName(startDay), segments: [] },
    stables: [],
    showHistory: [],
    worldShows: [],
    worldNews: [],
    lastShowChanges: {},
    ledger: [],
    rivalOffers: [],
    // Personalul: un membru al unei promoții care nu există în pachet devine liber.
    staff: freeOrphans(structuredClone(pack?.staff ?? seedStaff), world.promotions),
    schools: cleanSchools(structuredClone(pack?.schools ?? seedSchools), world.promotions),
    firstRefusal: {},
    relationships: cleanRelationships(structuredClone(pack?.relationships ?? seedRelationships), world.wrestlers),
    // Mereu prezentă: un joc nou nu moștenește arhiva jocului anterior (setState face merge).
    history: pack?.history ? structuredClone(pack.history) : emptyHistory(),
    // Fazele W3-W5: tot ce ține de jocul vechi pornește de la zero.
    hiddenSuggestions: {},
    creativeEnergy: CREATIVE.start,
    pitches: [],
    trust: {},
    scouting: {},
    scoutTargets: [],
    releaseRequests: {},
    devFocus: {},
    devGains: {},
    companyRelations: pack ? {} : { ...COMPANIES.seed },
    loans: [],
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
    tagTeams: s.tagTeams,
    feuds: s.feuds,
    negotiationLocks: s.negotiationLocks,
    booking: s.booking,
    stables: s.stables,
    showHistory: s.showHistory,
    worldShows: s.worldShows,
    worldNews: s.worldNews,
    lastShowChanges: s.lastShowChanges,
    ...(s.ledger ? { ledger: s.ledger } : {}),
    ...(s.rivalOffers ? { rivalOffers: s.rivalOffers } : {}),
    ...(s.staff ? { staff: s.staff } : {}),
    ...(s.schools ? { schools: s.schools } : {}),
    ...(s.relationships ? { relationships: s.relationships } : {}),
    ...(s.history ? { history: s.history } : {}),
    ...(s.startWeek !== undefined ? { startWeek: s.startWeek } : {}),
    ...(s.hiddenSuggestions ? { hiddenSuggestions: s.hiddenSuggestions } : {}),
    ...(s.creativeEnergy !== undefined ? { creativeEnergy: s.creativeEnergy } : {}),
    ...(s.pitches ? { pitches: s.pitches } : {}),
    ...(s.trust ? { trust: s.trust } : {}),
    ...(s.scouting ? { scouting: s.scouting } : {}),
    ...(s.scoutTargets ? { scoutTargets: s.scoutTargets } : {}),
    ...(s.releaseRequests ? { releaseRequests: s.releaseRequests } : {}),
    ...(s.devFocus ? { devFocus: s.devFocus } : {}),
    ...(s.devGains ? { devGains: s.devGains } : {}),
    ...(s.companyRelations ? { companyRelations: s.companyRelations } : {}),
    ...(s.loans ? { loans: s.loans } : {}),
    ...(s.firstRefusal ? { firstRefusal: s.firstRefusal } : {}),
    rngState: s.rngState,
  };
}

/** Săptămâna absolută curentă (derivată din zi). */
export function selectCurrentWeek(s: GameData): number {
  return weekOfDay(s.currentDay);
}

/** Programul de show-uri al jucătorului. */
export function selectSchedule(s: GameData): ShowSchedule {
  return scheduleOf(selectPlayerPromotion(s));
}

/** Show-ul programat azi (TV sau PPV), dacă există. */
export function selectTodaySlot(s: GameData): ShowSlot | undefined {
  return showSlotOn(selectSchedule(s), s.currentDay);
}

/** Show-urile principale (TV / PPV) rulate de jucător în săptămâna curentă; house show-urile nu contează. */
function weekShowsOf(s: GameData): Show[] {
  const week = selectCurrentWeek(s);
  return s.showHistory.filter((show) => show.week === week && show.type !== 'House');
}

function appearedInShows(shows: readonly Show[]): Set<string> {
  return new Set(shows.flatMap((show) => [...appearedIds(show)]));
}

/** Show-ul principal rulat azi. O salvare veche (fără `day`) are un singur show, care ține toată săptămâna. */
/** Faza W4: energia creativă a jucătorului (lipsă = plină). */
export function selectCreativeEnergy(s: GameData): number {
  return s.creativeEnergy ?? CREATIVE.start;
}

/** Faza W6: cât știe jucătorul despre un wrestler (familia lui: tot). */
export function selectKnowledge(s: GameData, wrestlerId: string): number {
  const w = s.wrestlers.find((x) => x.id === wrestlerId);
  if (!w) return 0;
  const family = new Set(s.promotions.filter((p) => p.id === s.playerPromotionId || p.parentId === s.playerPromotionId).map((p) => p.id));
  return knowledgeOf(w, s.scouting, s.contracts.some((c) => c.wrestlerId === wrestlerId && family.has(c.promotionId)));
}

export function selectTodayShow(s: GameData): Show | undefined {
  return weekShowsOf(s).find((show) => show.day === undefined || show.day === s.currentDay);
}

export function selectPlayerPromotion(s: GameData) {
  return s.promotions.find((p) => p.id === s.playerPromotionId);
}

/** Wrestlerii cu contract la promoția jucătorului. Set nou la fiecare apel: în componente, folosește cu useMemo. */
export function signedIdsOf(s: GameData): Set<string> {
  // Relații între companii: wrestlerii împrumutați săptămâna asta se pot programa.
  return new Set([...signedIds(s.contracts, s.playerPromotionId), ...loanedIds(s.loans, weekOfDay(s.currentDay))]);
}

const NO_LOANS: string[] = [];
let loanCache: { loans: GameData['loans']; week: number; ids: string[] } | undefined;
/** Id-urile împrumuturilor din săptămâna curentă (referință stabilă pentru React). */
export function selectBookableIds(s: GameData): string[] {
  const week = weekOfDay(s.currentDay);
  if (!s.loans || s.loans.length === 0) return NO_LOANS;
  if (loanCache && loanCache.loans === s.loans && loanCache.week === week) return loanCache.ids;
  loanCache = { loans: s.loans, week, ids: [...loanedIds(s.loans, week)] };
  return loanCache.ids;
}

/** Săptămâna de start a jocului (domniile de dinainte de start se numără de aici). */
export function selectStartWeek(s: GameData): number {
  return s.startWeek ?? 0;
}

/** Titlurile promoției jucătorului. Listă nouă la fiecare apel: în componente, folosește cu useMemo. */
export function playerTitlesOf(s: Pick<GameData, 'titles' | 'playerPromotionId'>): Title[] {
  return s.titles.filter((t) => t.promotionId === s.playerPromotionId);
}

/** Feud-urile promoției jucătorului. Listă nouă la fiecare apel: în componente, folosește cu useMemo. */
export function playerFeudsOf(s: Pick<GameData, 'feuds' | 'playerPromotionId'>): Feud[] {
  return s.feuds.filter((f) => f.promotionId === s.playerPromotionId);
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

        signMediaDeal: (partnerId, regions, months) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          const result = signMediaDeal(promotion, s.promotions, partnerId, regions, months, selectCurrentWeek(s));
          if (typeof result === 'string') return result;
          set({ promotions: s.promotions.map((p) => (p.id === promotion.id ? result : p)) });
          return null;
        },

        signSponsor: (sponsorId) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          const result = signSponsor(promotion, s.promotions, sponsorId, selectCurrentWeek(s));
          if (typeof result === 'string') return result;
          set({ promotions: s.promotions.map((p) => (p.id === promotion.id ? result : p)) });
          return null;
        },

        setVenue: (venueId) =>
          set((s) => {
            const { venueId: _old, ...rest } = s.booking;
            return { booking: venueId ? { ...rest, venueId } : rest };
          }),

        setTicketPrice: (price) =>
          set((s) => {
            const { ticketPrice: _old, ...rest } = s.booking;
            return { booking: price === undefined ? rest : { ...rest, ticketPrice: clampPrice(price) } };
          }),

        addSegment: (type) => updateSegments((segs) => [...segs, newSegment(type)]),

        setSchedule: (schedule) => {

          const tvDays = WEEKDAYS.filter((d) => schedule.tvDays.includes(d));
          if (tvDays.length < 1 || tvDays.length > MAX_TV_DAYS) return;
          set((s) => ({
            promotions: s.promotions.map((p) =>
              p.id === s.playerPromotionId ? { ...p, schedule: { ...schedule, tvDays } } : p,
            ),
          }));
        },

        addPpv: (name, date, region) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          const day = parseIsoDate(date);
          const trimmed = name.trim();
          if (!promotion || !trimmed) return 'Give the PPV a name.';
          if (day === undefined) return 'Pick a valid date.';
          if (day < s.currentDay) return 'The date has already passed.';
          if (day === s.currentDay && selectTodayShow(s)) return "Today's show has already run.";
          const schedule = scheduleOf(promotion);
          if ((schedule.ppvs ?? []).some((e) => e.date === date)) return 'There is already a PPV on that date.';
          const ppvs = [...(schedule.ppvs ?? []), { id: crypto.randomUUID(), name: trimmed, date, ...(region ? { region } : {}) }].sort((a, b) =>
            a.date.localeCompare(b.date),
          );
          set({ promotions: s.promotions.map((p) => (p.id === promotion.id ? { ...p, schedule: { ...schedule, ppvs } } : p)) });
          return null;
        },

        removePpv: (id) =>
          set((s) => ({
            promotions: s.promotions.map((p) => {
              if (p.id !== s.playerPromotionId) return p;
              const schedule = scheduleOf(p);
              // PPV-urile trecute rămân în program (istoric); se pot anula doar cele viitoare.
              const ppvs = (schedule.ppvs ?? []).filter((e) => e.id !== id || dayOfDate(e.date) < s.currentDay);
              return { ...p, schedule: { ...schedule, ppvs } };
            }),
          })),

        changeGimmick: (wrestlerId, name) => {
          if (name.trim() === '') return;
          const week = selectCurrentWeek(get());
          set((s) => ({
            wrestlers: s.wrestlers.map((w) => (w.id === wrestlerId ? { ...w, gimmick: newGimmick(name, week) } : w)),
          }));
        },

        createStable: (name, memberIds) => {
          const s = get();
          const signed = signedIds(s.contracts, s.playerPromotionId);
          const errors = validateNewStable(name, memberIds, s.stables);
          if (memberIds.some((id) => !signed.has(id))) errors.push('Every member must be on your roster.');
          if (errors.length > 0) return errors;
          const stable = { id: `stable-${Date.now().toString(36)}`, name: name.trim(), promotionId: s.playerPromotionId, memberIds };
          set({ stables: [...s.stables, stable] });
          return [];
        },

        disbandStable: (stableId) => set((s) => ({ stables: s.stables.filter((x) => x.id !== stableId) })),

        addAlly: (feudId, side, wrestlerId) => {
          const s = get();
          const feud = s.feuds.find((f) => f.id === feudId);
          if (!feud) return ['Unknown storyline.'];
          if (!signedIds(s.contracts, s.playerPromotionId).has(wrestlerId)) return ['The ally must be on your roster.'];
          const errors = validateAlly(feud, side, wrestlerId, s.feuds);
          if (errors.length > 0) return errors;
          const [a, b] = feud.allies ?? [[], []];
          const allies: [string[], string[]] = side === 0 ? [[...a, wrestlerId], b] : [a, [...b, wrestlerId]];
          set({ feuds: s.feuds.map((f) => (f.id === feudId ? { ...f, allies } : f)) });
          return [];
        },

        removeAlly: (feudId, wrestlerId) =>
          set((s) => ({
            feuds: s.feuds.map((f) => {
              if (f.id !== feudId || !f.allies) return f;
              const [a, b] = f.allies;
              return { ...f, allies: [a.filter((id) => id !== wrestlerId), b.filter((id) => id !== wrestlerId)] };
            }),
          })),

        setManager: (wrestlerId, managerId) =>
          set((s) => ({
            wrestlers: s.wrestlers.map((w) => {
              if (w.id !== wrestlerId) return w;
              // Un wrestler nu își poate fi propriul manager.
              if (managerId === undefined || managerId === wrestlerId) {
                const { managerId: _removed, ...rest } = w;
                return rest;
              }
              return { ...w, managerId };
            }),
          })),

        updateSegment: (id, patch) =>
          updateSegments((segs) =>
            segs.map((seg) => {
              if (seg.id !== id) return seg;
              const next: Segment = { ...seg, ...patch };
              // Un angle nu are câștigător, Road Agent Notes de meci, titlu în joc, laturi sau final.
              if (next.type === 'Angle') {
                next.winnerId = undefined;
                next.roadAgentNotes = [];
                next.titleId = undefined;
                next.sides = undefined;
                next.finish = undefined;
                next.stipulation = undefined;
                next.aim = undefined;
                next.runInId = undefined;
              } else {
                next.angleType = undefined;
                next.angleWinnerId = undefined;
                next.turnId = undefined;
              }
              // Cine iese deasupra / cine se întoarce rămân doar dacă tipul de angle îi are și sunt în segment.
              if (next.angleWinnerId !== undefined && (!angleHasWinner(next.angleType) || !next.participantIds.includes(next.angleWinnerId))) {
                next.angleWinnerId = undefined;
              }
              if (next.turnId !== undefined && (next.angleType !== 'Turn' || !next.participantIds.includes(next.turnId))) {
                next.turnId = undefined;
              }
              // Participanții sunt mereu laturile concatenate; titlul rămâne doar dacă se potrivește formatului
              // (titlu tag ↔ meci cu echipe, titlu individual ↔ fiecare latură un wrestler).
              if (next.sides) {
                next.participantIds = next.sides.flat();
                const teams = next.sides.some((side) => side.length > 1);
                const title = get().titles.find((t) => t.id === next.titleId);
                if (title && (title.tier === 'Tag') !== teams) next.titleId = undefined;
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

        clearCard: () => set((s) => ({ booking: { showName: defaultNameOn(s, s.currentDay), segments: [] } })),

        runShow: () => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (
            !promotion ||
            !showSlotOn(scheduleOf(promotion), s.currentDay) ||
            selectTodayShow(s) ||
            !isCardValid(s.booking.segments, s.wrestlers, playerTitlesOf(s), signedIdsOf(s))
          ) {
            return null;
          }

          const region = showSlotOn(scheduleOf(promotion), s.currentDay)?.ppv?.region ?? homeRegion(promotion);
          // Faza 19: un show AI în aceeași zi și regiune ia o parte din public.
          // Relații între companii: în război, show-ul concurent al dușmanului ia mai mult public.
          const rival = warRival(
            rivalShow(promotion.id, s.currentDay, region, plannedAiShows(s.promotions, s.playerPromotionId, selectCurrentWeek(s)), s.promotions),
            promotion.id,
            s.companyRelations,
            s.promotions,
          );
          const draft: Show = {
            id: crypto.randomUUID(),
            name: showNameFor(s.booking.showName, s.currentDay, showSlotOn(scheduleOf(promotion), s.currentDay)?.ppv?.name),
            week: selectCurrentWeek(s),
            promotionId: promotion.id,
            segments: s.booking.segments,
            type: showSlotOn(scheduleOf(promotion), s.currentDay)?.type ?? 'TV',
            day: s.currentDay,
            region,
            ...(rival ? { rival } : {}),
            ...(s.booking.venueId ? { venueId: s.booking.venueId } : {}),
            ...(s.booking.ticketPrice !== undefined ? { ticketPrice: s.booking.ticketPrice } : {}),
          };
          const rng = seededRng(s.rngState);
          const outcome = playShow(
            {
              draft,
              wrestlers: s.wrestlers,
              promotion,
              contracts: s.contracts,
              chemistry: s.chemistry,
              titles: s.titles,
              feuds: s.feuds,
              recentShows: s.showHistory,
              tagTeams: s.tagTeams,
              stables: s.stables,
              crew: crewOf(s.staff ?? [], promotion.id),
              relationships: s.relationships ?? [],
              creativeEnergy: selectCreativeEnergy(s),
            },
            rng.next,
          );

          // Salariile săptămânii apar o singură dată: un show de după altul din aceeași săptămână arată doar
          // salariile per apariție noi (wrestlerii care n-au mai apărut săptămâna asta).
          const earlier = weekShowsOf(s);
          const show =
            earlier.length === 0
              ? outcome.show
              : {
                  ...outcome.show,
                  expenses:
                    calculateWeeklyPayroll(s.contracts, promotion.id, appearedInShows([...earlier, outcome.show])) -
                    calculateWeeklyPayroll(s.contracts, promotion.id, appearedInShows(earlier)),
                };
          // Faza W1: show-ul și storyline-urile încheiate (blow-off) intră în arhivă.
          const peaked = trackPeakHeat(outcome.feuds);
          const archivedShow = archiveFeuds(archiveShows(s.history ?? emptyHistory(), [show]), s.feuds, peaked, [...s.showHistory, show]);
          // Faza W2: rivalitățile cresc din show; un feud pornit dintr-o provocare poate fi o reluare.
          const rivalsOfShow = updateRivalries(archivedShow.rivalries ?? [], [show], outcome.feuds, draft.week);
          const revivedShow = reviveFeuds(s.feuds, peaked, rivalsOfShow.rivalries, archivedShow.feuds, s.relationships ?? [], draft.week);
          const feudsAfter = revivedShow.feuds;
          const history = { ...archivedShow, rivalries: revivedShow.rivalries };
          set({
            history,
            titles: outcome.titles,
            feuds: feudsAfter,
            // Faza W5: propunerile promise livrate în show se închid (încredere și moral).
            ...((): Pick<GameData, 'wrestlers' | 'trust' | 'pitches'> => {
              const done = resolvePitches(s.pitches ?? [], show);
              const applied = applyPitchEffects(s.trust, outcome.wrestlers, done.effects);
              return { wrestlers: applied.wrestlers, trust: applied.trust, pitches: done.pitches };
            })(),
            chemistry: outcome.chemistry,
            tagTeams: outcome.tagTeams,
            promotions: s.promotions.map((p) => (p.id === promotion.id ? outcome.promotion : p)),
            showHistory: [...s.showHistory, show],
            ledger: [...(s.ledger ?? []), ...ledgerForShow(show, s.currentDay)].slice(-ECONOMY.ledgerKept),
            lastShowChanges: outcome.changes,
            worldNews: [
              ...s.worldNews,
              ...showNews(show, s.titles, outcome.titles),
              ...injuryNews(outcome.injuries, promotion.id, draft.week),
              ...rivalryNews(rivalsOfShow.recognized, revivedShow.revivals, promotion.id, draft.week),
            ].slice(-WORLD_NEWS_KEPT),
            relationships: rivalRespect(s.relationships ?? [], rivalsOfShow.recognized, outcome.wrestlers),
            // Faza W4: show-ul consumă din energia creativă (mai mult când se repetă).
            creativeEnergy: clampEnergy(selectCreativeEnergy(s) - showCreativeCost(show, s.showHistory).cost),
            rngState: rng.state(),
            // Cardul se golește după fiecare show, pentru următorul show din program.
            booking: { showName: defaultNameOn(s, s.currentDay + 1), segments: [] },
          });
          return show;
        },

        advanceDay: () => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return { weekEnded: false, payroll: 0, expired: [], aiSigned: [] };
          const rng = seededRng(s.rngState);
          const lastDay = isLastDayOfWeek(s.currentDay);
          // House show-ul jucătorului (Faza 14), dacă e în program: rulat automat la final de săptămână, primul.
          const house =
            lastDay && scheduleOf(promotion).houseShows
              ? playHouseShow(
                  {
                    week: selectCurrentWeek(s),
                    promotion,
                    wrestlers: s.wrestlers,
                    contracts: s.contracts,
                    chemistry: s.chemistry,
                    tagTeams: s.tagTeams,
                    stables: s.stables,
                    recentShows: s.showHistory,
                    staff: s.staff ?? [],
                    relationships: s.relationships ?? [],
                  },
                  rng.next,
                )
              : undefined;
          const base = house
            ? { wrestlers: house.wrestlers, chemistry: house.chemistry, tagTeams: house.tagTeams }
            : { wrestlers: s.wrestlers, chemistry: s.chemistry, tagTeams: s.tagTeams };
          const playerPromotion = house?.promotion ?? promotion;
          // Relații între companii: promoțiile AI cu roster subțire împrumută de la companii prietene.
          const borrowed = lastDay
            ? aiLoans(
                s.promotions.map((p) => (p.id === promotion.id ? playerPromotion : p)),
                s.playerPromotionId,
                base.wrestlers,
                s.contracts,
                s.companyRelations,
                s.loans ?? [],
                selectCurrentWeek(s),
              )
            : undefined;
          const weekLoans = [...(s.loans ?? []), ...(borrowed?.loans ?? [])];
          // Promoțiile AI își rulează show-urile la final de săptămână, înainte de odihnă și expirări.
          const ai = lastDay
            ? runAiWeek(
                {
                  week: selectCurrentWeek(s),
                  playerPromotionId: s.playerPromotionId,
                  promotions: borrowed?.promotions ?? s.promotions.map((p) => (p.id === promotion.id ? playerPromotion : p)),
                  wrestlers: base.wrestlers,
                  contracts: s.contracts,
                  chemistry: base.chemistry,
                  titles: s.titles,
                  feuds: s.feuds,
                  tagTeams: base.tagTeams,
                  stables: s.stables,
                  recentShows: s.worldShows,
                  otherShows: weekShowsOf(s),
                  staff: s.staff ?? [],
                  relationships: s.relationships ?? [],
                  companyRelations: s.companyRelations ?? {},
                  loans: weekLoans,
                },
                rng.next,
              )
            : undefined;
          // Moralul și incidentele backstage, după toate show-urile săptămânii (Faza 12).
          const weekShows = weekShowsOf(s);
          const backstage = ai
            ? applyWeeklyMorale(
                {
                  week: selectCurrentWeek(s),
                  wrestlers: ai.wrestlers,
                  contracts: s.contracts,
                  promotions: ai.promotions,
                  shows: [...weekShows, ...(house ? [house.show] : []), ...ai.shows],
                  relationships: s.relationships ?? [],
                },
                rng.next,
              )
            : undefined;
          const outcome = advanceDayEngine({
            currentDay: s.currentDay,
            wrestlers: backstage?.wrestlers ?? ai?.wrestlers ?? base.wrestlers,
            promotion: playerPromotion,
            contracts: s.contracts,
            weekShow: weekShows[0],
            moreShows: weekShows.slice(1),
            ...(ai ? { otherShows: [...ai.shows, ...(house ? [house.show] : [])] } : {}),
          });
          if (!outcome.weekEnded) {
            // Numele implicit al show-ului urmează ziua (și devine numele PPV-ului în ziua lui); unul scris de jucător rămâne.
            const typed = s.booking.showName.trim() !== '' && s.booking.showName !== defaultNameOn(s, s.currentDay);
            set({
              currentDay: outcome.currentDay,
              booking: { ...s.booking, showName: typed ? s.booking.showName : defaultNameOn(s, outcome.currentDay) },
            });
            return { weekEnded: false, payroll: 0, expired: [], aiSigned: [] };
          }

          // Cardul nerulat rămâne pentru săptămâna nouă (după fiecare show rulat, cardul e deja gol).
          const finishedWeek = selectCurrentWeek(s);
          const keepName = s.booking.showName.trim() !== '' && s.booking.showName !== defaultNameOn(s, s.currentDay);
          // Salariile pe săptămâna încheiată s-au plătit; apoi expiră contractele ajunse la final.
          const nextWeek = finishedWeek + 1;
          const expiry = expireContracts(s.contracts, finishedWeek);
          const expired = expiry.expired;
          // Faza 18: cine pleacă și are o ofertă rivală semnează imediat cu cea mai bună.
          const rivals = signExpiringWithRivals(expired, expiry.contracts, s.rivalOffers ?? [], nextWeek);
          const afterShows = (ai?.promotions ?? s.promotions).map((p) => (p.id === promotion.id ? outcome.promotion : p));
          // Faza 17: sponsorii plătesc, contractele media expirate se încheie; apoi AI-ul își caută parteneri și sponsori.
          const weekly = afterShows.map((p) => weeklyBroadcasting(p, finishedWeek));
          const sponsorIncome = weekly.find((w) => w.promotion.id === promotion.id)?.sponsorIncome ?? 0;
          // Developmental: soldul săptămânii al fiecărei filiale trece la mamă.
          // Personalul: salariile săptămânii (toate promoțiile), apoi AI-ul își completează rolurile lipsă.
          const staffPaid = payStaff(weekly.map((w) => w.promotion), s.staff ?? []);
          const playerFamilyIds = new Set([promotion.id, ...s.promotions.filter((p) => p.parentId === promotion.id).map((p) => p.id)]);
          const staffWages = Object.entries(staffPaid.paid).reduce((sum, [id, amount]) => (playerFamilyIds.has(id) ? sum + amount : sum), 0);
          // Școlile: dojo-urile și afilierile se plătesc săptămânal.
          const schoolPaid = paySchools(staffPaid.promotions, s.schools ?? []);
          // Clauze: bonusurile pe victorii ale jucătorului, pentru toate show-urile săptămânii (inclusiv house show).
          const winPay = winBonuses(s.contracts, promotion.id, [...weekShows, ...(house ? [house.show] : [])]);
          const travelPay = travelCosts(s.contracts, promotion, weekShows);
          const schoolCost = Object.entries(schoolPaid.paid).reduce((sum, [id, amount]) => (playerFamilyIds.has(id) ? sum + amount : sum), 0);
          // Merchandising: vânzările online minus costul nivelului; AI-ul își alege apoi nivelul.
          const merch = weeklyMerch(
            schoolPaid.promotions.map((p) => (p.id === promotion.id && winPay + travelPay > 0 ? { ...p, money: p.money - winPay - travelPay } : p)),
            outcome.wrestlers,
            s.contracts,
          );
          const playerMerch = merch.results[promotion.id];
          const merchPromotions = aiMerchMoves(merch.promotions, s.playerPromotionId, outcome.wrestlers, s.contracts);
          const settled = settleChildFinances(aiBroadcastDeals(merchPromotions, s.playerPromotionId, nextWeek));
          // Personalul îmbătrânește la anul nou (cei retrași dispar), apoi AI-ul își completează rolurile.
          const yearTurns = dateOfDay(firstDayOfWeek(nextWeek)).year !== dateOfDay(firstDayOfWeek(finishedWeek)).year;
          const agedStaff = yearTurns ? ageStaff(s.staff ?? [], rng.next).staff : (s.staff ?? []);
          const staff = aiHireStaff(settled.promotions, agedStaff, s.playerPromotionId);
          // Mărimea companiei: sub rosterul minim, prestigiul scade cu 1.
          const minimum = applyRosterMinimum(settled.promotions, rivals.contracts, outcome.wrestlers).promotions;
          // Datoria: o companie cu bani pe minus pierde prestigiu, iar wrestlerii ei moral.
          const debt = applyDebt(aiDividends(minimum, s.playerPromotionId), outcome.wrestlers, rivals.contracts);
          const promotions = debt.promotions;
          const devIncome = settled.transfers[promotion.id] ?? 0;
          // Developmental: antrenamentul săptămânal al wrestlerilor de la filiale.
          // Faza W7: focusul ales de jucător, antrenorii filialelor și experiența din aparițiile la filială.
          const childIds = new Set(promotions.filter((p) => p.parentId !== undefined).map((p) => p.id));
          const appeared = new Set((ai?.shows ?? []).filter((x) => childIds.has(x.promotionId)).flatMap((x) => x.segments.flatMap((seg) => seg.participantIds)));
          const training = developmentTraining(debt.wrestlers, rivals.contracts, promotions, rng.next, { focus: s.devFocus ?? {}, staff, appeared });
          const developed = training.wrestlers;
          const playerFamily = new Set(promotions.filter((p) => p.id === s.playerPromotionId || p.parentId === s.playerPromotionId).map((p) => p.id));
          const playerOwn = new Set(rivals.contracts.filter((c) => playerFamily.has(c.promotionId)).map((c) => c.wrestlerId));
          const devGains = logGains(s.devGains, training.gains, finishedWeek, playerOwn);
          // Relațiile: mentorii își învață protejații, apoi relațiile dintre colegi evoluează.
          const trained = mentorTraining(developed, rivals.contracts, s.relationships ?? [], rng.next).wrestlers;
          const relationships = evolveRelationships(trained, rivals.contracts, s.relationships ?? [], rng.next).relationships;
          // Banca: cine n-a fost folosit în niciun show al promoției lui săptămâna asta.
          const benched = trackBench(trained, rivals.contracts, [...weekShows, ...(ai?.shows ?? []), ...(house ? [house.show] : [])], finishedWeek);
          // Promoțiile AI reînnoiesc (și concediază când sunt pe minus) la începutul săptămânii noi, după expirări.
          const signing = runAiSigning({
            week: nextWeek,
            playerPromotionId: s.playerPromotionId,
            promotions,
            wrestlers: benched,
            contracts: rivals.contracts,
          });
          // Cererile de plecare: AI-ul îi lasă să plece pe loc, jucătorul primește cererea.
          const requested = releaseRequests({
            week: nextWeek,
            playerPromotionId: s.playerPromotionId,
            wrestlers: benched,
            contracts: signing.contracts,
            promotions,
            requests: s.releaseRequests ?? {},
          }, rng.next);
          // Primele date de AI ca să-și păstreze oamenii ies din bani.
          const keptPromotions = requested.promotions;
          // Faza 18: anul nou (îmbătrânire, dezvoltare, retrageri), înaintea licitațiilor.
          const newYear =
            dateOfDay(firstDayOfWeek(nextWeek)).year !== dateOfDay(firstDayOfWeek(finishedWeek)).year
              ? applyNewYear(requested.wrestlers, rng.next)
              : undefined;
          const retired = new Set(newYear?.retiredIds ?? []);
          const yearWrestlers = newYear?.wrestlers ?? requested.wrestlers;
          // Școlile: absolvenții anului (o dată pe an), înaintea licitațiilor.
          const graduation = newYear
            ? graduateYear(
                {
                  schools: s.schools ?? [],
                  promotions: keptPromotions,
                  playerPromotionId: s.playerPromotionId,
                  wrestlers: yearWrestlers,
                  contracts: requested.contracts.filter((c) => !retired.has(c.wrestlerId)),
                  year: dateOfDay(firstDayOfWeek(nextWeek)).year,
                  week: nextWeek,
                },
                rng.next,
              )
            : undefined;
          const worldWrestlers = graduation?.wrestlers ?? yearWrestlers;
          const firstRefusal = pruneFirstRefusal({ ...s.firstRefusal, ...graduation?.firstRefusal }, nextWeek);
          const retirementNews = requested.contracts
            .filter((c) => retired.has(c.wrestlerId))
            .map((c) => ({ week: finishedWeek, promotionId: c.promotionId, wrestlerId: c.wrestlerId, kind: 'retired' as const }));
          const bidding = runBidding({
            week: nextWeek,
            playerPromotionId: s.playerPromotionId,
            promotions: keptPromotions,
            wrestlers: worldWrestlers,
            contracts: graduation?.contracts ?? requested.contracts.filter((c) => !retired.has(c.wrestlerId)),
            offers: rivals.offers,
            reserved: reservedFor(firstRefusal, nextWeek),
          });
          // Mărimea companiei: promoțiile AI sub rosterul minim semnează direct agenți liberi.
          const filled = aiFillRoster({
            week: nextWeek,
            playerPromotionId: s.playerPromotionId,
            promotions: keptPromotions,
            wrestlers: worldWrestlers,
            contracts: bidding.contracts,
            offers: bidding.offers,
            reserved: reservedFor(firstRefusal, nextWeek),
          });
          // Developmental: promoțiile AI își aduc sus vedetele filialei și trimit jos tinerii nepopulari.
          const dev = aiDevelopmentMoves(keptPromotions, s.playerPromotionId, worldWrestlers, filled.contracts, nextWeek);
          // Relații între companii: wrestlerii luați de la alții, show-urile concurente, împrumuturile și apropierea de 0.
          const drifted = weeklyRelations(
            {
              relations: s.companyRelations,
              promotions: keptPromotions,
              contractsBefore: s.contracts,
              contractsAfter: dev.contracts,
              shows: [...weekShows, ...(ai?.shows ?? [])],
              loans: weekLoans,
              week: finishedWeek,
            },
            rng.next,
          );
          // AI-ul declară războaie și face alianțe când relațiile ajung la extreme.
          const diplomacy = aiDiplomacy(drifted, keptPromotions, s.playerPromotionId, finishedWeek, rng.next);
          // Schimburi între companii AI prietene (fără campioni și fără wrestleri în storyline-uri).
          const protectedIds = new Set([
            ...(ai?.titles ?? s.titles).flatMap((x) => x.holderIds),
            ...(ai?.feuds ?? s.feuds).filter((f) => f.endedWeek === undefined).flatMap((f) => [...f.wrestlerIds, ...(f.allies ?? []).flat()]),
          ]);
          const trades = aiTrades(keptPromotions, s.playerPromotionId, worldWrestlers, dev.contracts, diplomacy.relations, protectedIds, finishedWeek, rng.next);
          const contracts = trades.contracts;
          const companyRelations = trades.relations;
          // Toate plecările săptămânii (expirări, concedieri AI, retrageri): titluri vacante, storyline-uri încheiate.
          const remaining = new Set(contracts.map((c) => `${c.wrestlerId}|${c.promotionId}`));
          const departures = departuresOf(
            s.contracts.filter((c) => !remaining.has(`${c.wrestlerId}|${c.promotionId}`)),
            contracts,
          );
          const leftIds = new Set(departures.filter((d) => d.promotionId === promotion.id).map((d) => d.wrestlerId));
          // Titlurile care n-au mai fost puse în joc de 4 săptămâni pierd prestigiu (doar la promoțiile cu show).
          const showed = new Set([...weekShows, ...(ai?.shows ?? [])].map((x) => x.promotionId));
          const titles = titleInactivity(vacateDeparted(ai?.titles ?? s.titles, departures, finishedWeek), showed, finishedWeek, selectStartWeek(s));
          const feuds = endDepartedFeuds(
            weeklyFeudDecay(trackPeakHeat(ai?.feuds ?? s.feuds), weekShows, finishedWeek, promotion.id),
            departures,
            finishedWeek,
          );
          // Faza W1: show-urile AI și storyline-urile încheiate săptămâna asta intră în arhivă; la anul nou, legendele.
          const archived = archiveFeuds(
            archiveShows(s.history ?? emptyHistory(), ai?.shows ?? []),
            s.feuds,
            feuds,
            [...s.showHistory, ...s.worldShows, ...(ai?.shows ?? [])],
          );
          // Faza W2: rivalitățile din show-urile AI; feud-urile AI noi pot fi reluări.
          const rivalWeek = updateRivalries(archived.rivalries ?? [], ai?.shows ?? [], ai?.feuds ?? s.feuds, finishedWeek);
          const revived = reviveFeuds(s.feuds, feuds, rivalWeek.rivalries, archived.feuds, s.relationships ?? [], finishedWeek);
          const withRivals = { ...archived, rivalries: revived.rivalries };
          const legends = newYear
            ? crownLegends(withRivals, worldWrestlers, contracts.filter((c) => !s.promotions.find((p) => p.id === c.promotionId)?.parentId), titles, finishedWeek)
            : { history: withRivals, wrestlers: worldWrestlers, crowned: [] };
          const news = [
            ...(ai?.news ?? []),
            ...rivalryNews(rivalWeek.recognized, revived.revivals, undefined, finishedWeek, contracts),
            ...legends.crowned.map((l) => ({ week: finishedWeek, promotionId: l.promotionId, wrestlerId: l.wrestlerId, kind: 'legend' as const })),
            ...(backstage?.news ?? []),
            ...(house ? injuryNews(house.injuries, promotion.id, finishedWeek) : []),
            ...aiDepartures(expired, s.playerPromotionId, finishedWeek),
            ...rivals.events,
            ...returnNews(outcome.healedIds, contracts, nextWeek),
            ...signing.events,
            ...requested.events,
            ...retirementNews,
            ...bidding.events,
            ...filled.events,
            ...dev.events,
            ...(graduation?.events ?? []),
            ...(borrowed?.events ?? []),
            ...diplomacy.events,
            ...trades.events,
            // Faza 19: ofertele noi ale săptămânii apar ca zvonuri.
            ...rumourNews(rivals.offers, bidding.offers, contracts, nextWeek),
          ];
          // Faza W5: propunerile expiră sau se încalcă; încrederea mișcă moralul; apar propuneri noi.
          const rosterIds = new Set(contracts.filter((c) => c.promotionId === s.playerPromotionId).map((c) => c.wrestlerId));
          const expiredPitches = expirePitches(s.pitches ?? [], finishedWeek, rosterIds);
          const pitchApplied = applyPitchEffects(s.trust, legends.wrestlers, expiredPitches.effects);
          const trustedWrestlers = trustMorale(pitchApplied.trust, pitchApplied.wrestlers, rosterIds);
          // Agenții liberi nesemnați un an, cu popularitate mică, se lasă de wrestling.
          const careers = freeAgentCareers(trustedWrestlers, contracts, finishedWeek, new Set(Object.keys(firstRefusal)));
          news.push(...careers.events);
          // AI-ul își formează echipe noi, ca titlurile tag să aibă cine să le dispute.
          const teams = aiFormTagTeams(
            {
              week: finishedWeek,
              playerPromotionId: s.playerPromotionId,
              promotions: diplomacy.promotions,
              wrestlers: careers.wrestlers,
              contracts,
              tagTeams: ai?.tagTeams ?? base.tagTeams,
              titles,
              chemistry: ai?.chemistry ?? base.chemistry,
            },
            rng.next,
          );
          news.push(...teams.events);
          const newPitches = generatePitches(
            {
              week: nextWeek,
              roster: trustedWrestlers.filter((w) => rosterIds.has(w.id) && !w.retired),
              feuds: revived.feuds,
              titles: titles.filter((t) => t.promotionId === s.playerPromotionId),
              pitches: expiredPitches.pitches,
              rivals: new Set((withRivals.rivalries ?? []).filter((r) => r.recognizedWeek !== undefined).map((r) => `${r.aId}|${r.bId}`)),
            },
            rng.next,
          );
          // Faza W6: scoutii jucătorului află mai multe despre wrestlerii din afara familiei lui.
          const familyIds = new Set(s.promotions.filter((p) => p.id === s.playerPromotionId || p.parentId === s.playerPromotionId).map((p) => p.id));
          const scouted = weeklyScouting(
            {
              wrestlers: trustedWrestlers,
              contracts,
              promotions: s.promotions,
              staff: s.staff ?? [],
              playerPromotionId: s.playerPromotionId,
              ownIds: new Set(contracts.filter((c) => familyIds.has(c.promotionId)).map((c) => c.wrestlerId)),
              scouting: s.scouting,
              targets: s.scoutTargets ?? [],
              week: nextWeek,
            },
            rng.next,
          );
          news.push(...scouted.events);
          set({
            currentDay: outcome.currentDay,
            // Plecările și semnările săptămânii rup legăturile manager–client dintre promoții diferite.
            wrestlers: releaseManagersByContract(careers.wrestlers, contracts),
            scouting: scouted.scouting,
            devGains,
            devFocus: Object.fromEntries(Object.entries(s.devFocus ?? {}).filter(([id]) => playerOwn.has(id))),
            scoutTargets: scouted.targets,
            releaseRequests: requested.requests,
            trust: pitchApplied.trust,
            pitches: [...expiredPitches.pitches, ...newPitches],
            // Bunăvoința AI și primele de semnare ale contractelor AI noi ies din banii promoțiilor.
            promotions: chargeAiClauseCosts(
              chargeSigningBonuses(s.contracts, contracts, diplomacy.promotions, s.playerPromotionId),
              s.contracts,
              ai?.shows ?? [],
              s.playerPromotionId,
            ),
            worldShows: [...s.worldShows, ...(ai?.shows ?? [])].slice(-WORLD_SHOWS_KEPT),
            worldNews: [...s.worldNews, ...news].slice(-WORLD_NEWS_KEPT),
            contracts,
            rivalOffers: filled.offers,
            staff,
            schools: graduation?.schools ?? s.schools ?? [],
            relationships: rivalRespect([...relationships, ...(graduation?.relationships ?? [])], rivalWeek.recognized, legends.wrestlers),
            history: legends.history,
            companyRelations,
            // Împrumuturile țin doar o săptămână.
            loans: [],
            firstRefusal,
            chemistry: teams.chemistry,
            tagTeams: teams.tagTeams,
            showHistory: house ? [...s.showHistory, house.show] : s.showHistory,
            // Registrul: house show-ul și salariile săptămânii (Faza 16).
            ledger: [
              ...(s.ledger ?? []),
              ...(house ? ledgerForShow(house.show, s.currentDay) : []),
              ...(sponsorIncome !== 0
                ? [{ day: s.currentDay, category: 'Sponsors' as const, amount: sponsorIncome, label: 'Sponsors' }]
                : []),
              ...(outcome.payroll !== 0
                ? [{ day: s.currentDay, category: 'Wages' as const, amount: -outcome.payroll, label: 'Weekly wages' }]
                : []),
              ...(playerMerch && playerMerch.online > 0
                ? [{ day: s.currentDay, category: 'Merchandise' as const, amount: playerMerch.online, label: 'Online store' }]
                : []),
              ...(playerMerch && playerMerch.cost > 0
                ? [{ day: s.currentDay, category: 'Merchandise' as const, amount: -playerMerch.cost, label: 'Merchandise line' }]
                : []),
              ...(winPay > 0 ? [{ day: s.currentDay, category: 'Wages' as const, amount: -winPay, label: 'Win bonuses' }] : []),
              ...(travelPay > 0 ? [{ day: s.currentDay, category: 'Production' as const, amount: -travelPay, label: 'Travel' }] : []),
              ...(schoolCost !== 0
                ? [{ day: s.currentDay, category: 'Training' as const, amount: -schoolCost, label: 'Training schools' }]
                : []),
              ...(staffWages !== 0
                ? [{ day: s.currentDay, category: 'Wages' as const, amount: -staffWages, label: 'Staff wages' }]
                : []),
              ...(devIncome !== 0
                ? [{ day: s.currentDay, category: 'Developmental' as const, amount: devIncome, label: 'Developmental week' }]
                : []),
            ].slice(-ECONOMY.ledgerKept),
            // Membrii plecați ies din facțiuni; facțiunile rămase cu un singur membru se desființează.
            stables: pruneStablesByContract(s.stables, contracts),
            titles,
            feuds: revived.feuds,
            // Faza W4: echipa creativă își reface energia.
            creativeEnergy: clampEnergy(selectCreativeEnergy(s) + weeklyCreativeRegen(writersQuality(s.staff ?? [], s.playerPromotionId))),
            rngState: rng.state(),
            booking: {
              ...s.booking,
              showName: keepName ? s.booking.showName : defaultNameOn(s, outcome.currentDay),
            },
          });
          const nameOf = (id: string) => s.wrestlers.find((w) => w.id === id)?.name ?? id;
          const promoName = (id: string) => s.promotions.find((p) => p.id === id)?.name ?? id;
          const aiSigned = [...signing.events, ...bidding.events, ...filled.events]
            .filter((e) => e.kind === 'signed')
            .map((e) => `${promoName(e.promotionId)}: ${nameOf(e.wrestlerId)}`);
          return { weekEnded: true, payroll: outcome.payroll, expired: [...leftIds].map(nameOf), aiSigned };
        },

        negotiate: (wrestlerId, offer) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          const wrestler = s.wrestlers.find((w) => w.id === wrestlerId);
          const week = selectCurrentWeek(s);
          if (!promotion || !wrestler) return { kind: 'rejected', asking: 0 };
          // Developmental: un wrestler de la filiala jucătorului se reînnoiește tot acolo.
          const at = familyContract(s.contracts, s.promotions, wrestlerId, promotion.id)?.promotionId ?? promotion.id;
          // Faza 18: un contract exclusiv în altă parte blochează; unul per apariție permite doar tot per apariție.
          const open = availability(wrestler, s.contracts, at);
          if (!open.available) return { kind: 'unavailable' };
          if (open.ppaOnly && offer.type !== 'PayPerAppearance') return { kind: 'ppaOnly' };
          const bonus = Math.max(0, Math.round(offer.clauses?.signingBonus ?? 0));
          // Doar prima de semnare cere bani pe loc; fără primă, o promoție pe minus poate totuși semna și reînnoi.
          if (bonus > 0 && bonus > promotion.money) return { kind: 'cantAfford' };
          const lockedUntil = s.negotiationLocks[wrestlerId];
          if (lockedUntil !== undefined && isLocked(lockedUntil, week)) {
            return { kind: 'locked', lockedUntilWeek: lockedUntil };
          }

          const rival = bestRivalOffer(s.rivalOffers ?? [], wrestlerId, promotion.id);
          const outcome = evaluateOffer(offer, wrestler, promotion, week, rival?.wagePerMonth ?? 0, trustWageFactor(trustOf(s.trust, wrestlerId)));
          if (outcome.kind === 'accepted') {
            set({
              contracts: signContract(s.contracts, wrestlerId, at, offer, week),
              // A semnat: ofertele rivale pentru el dispar.
              rivalOffers: (s.rivalOffers ?? []).filter((o) => o.wrestlerId !== wrestlerId),
              // Clauze: prima de semnare se plătește pe loc.
              ...(bonus > 0
                ? {
                    promotions: s.promotions.map((p) => (p.id === promotion.id ? { ...p, money: p.money - bonus } : p)),
                    ledger: [
                      ...(s.ledger ?? []),
                      { day: s.currentDay, category: 'Wages' as const, amount: -bonus, label: `Signing bonus: ${wrestler.name}` },
                    ].slice(-ECONOMY.ledgerKept),
                  }
                : {}),
            });
          } else if (outcome.kind === 'insulted') {
            set({
              negotiationLocks: { ...s.negotiationLocks, [wrestlerId]: outcome.lockedUntilWeek },
              wrestlers: s.wrestlers.map((w) =>
                w.id === wrestlerId ? { ...w, morale: Math.max(0, w.morale + CONTRACTS.insultMorale) } : w,
              ),
            });
          }
          return outcome;
        },

        borrowWrestler: (wrestlerId) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          const wrestler = s.wrestlers.find((w) => w.id === wrestlerId);
          if (!promotion || !wrestler) return 'Unknown wrestler.';
          if (wrestler.injury || wrestler.retired) return `${wrestler.name} can't work right now.`;
          const week = selectCurrentWeek(s);
          const quote = loanQuote(wrestlerId, promotion.id, s.contracts, s.promotions, s.companyRelations, s.loans ?? [], week);
          if (typeof quote === 'string') return quote;
          if (quote.fee > promotion.money) return 'Not enough money for the fee.';
          set({
            loans: [...(s.loans ?? []), { wrestlerId, fromPromotionId: quote.fromPromotionId, week, fee: quote.fee }],
            promotions: s.promotions.map((p) =>
              p.id === promotion.id ? { ...p, money: p.money - quote.fee } : p.id === quote.fromPromotionId ? { ...p, money: p.money + quote.fee } : p,
            ),
            ...(quote.fee > 0
              ? {
                  ledger: [...(s.ledger ?? []), { day: s.currentDay, category: 'Wages' as const, amount: -quote.fee, label: `Loan: ${wrestler.name}` }].slice(
                    -ECONOMY.ledgerKept,
                  ),
                }
              : {}),
          });
          return null;
        },

        companyGoodwill: (otherId) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion || otherId === promotion.id) return 'Pick another company.';
          if (promotion.money < COMPANIES.goodwillCost) return 'Not enough money.';
          set({
            companyRelations: adjustRelation(s.companyRelations, s.promotions, promotion.id, otherId, COMPANIES.goodwillGain),
            promotions: s.promotions.map((p) => (p.id === promotion.id ? { ...p, money: p.money - COMPANIES.goodwillCost } : p)),
            ledger: [...(s.ledger ?? []), { day: s.currentDay, category: 'Production' as const, amount: -COMPANIES.goodwillCost, label: 'Goodwill gesture' }].slice(
              -ECONOMY.ledgerKept,
            ),
          });
          return null;
        },

        declareWar: (otherId) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion || otherId === promotion.id) return;
          const current = s.companyRelations?.[relationKeyOf(promotion.id, otherId, s.promotions)] ?? 0;
          set({ companyRelations: adjustRelation(s.companyRelations, s.promotions, promotion.id, otherId, Math.min(0, COMPANIES.war - current)) });
        },

        setMerchLevel: (level) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          const out = changeMerchLevel(promotion, level);
          if (typeof out === 'string') return out;
          set({
            promotions: s.promotions.map((p) => (p.id === promotion.id ? out.promotion : p)),
            ...(out.cost > 0
              ? {
                  ledger: [
                    ...(s.ledger ?? []),
                    { day: s.currentDay, category: 'Merchandise' as const, amount: -out.cost, label: `${merchInfo(level).name} merchandise set-up` },
                  ].slice(-ECONOMY.ledgerKept),
                }
              : {}),
          });
          return null;
        },

        setMentorship: (mentorId, protegeId, on) => {
          const s = get();
          const mentor = s.wrestlers.find((w) => w.id === mentorId);
          const protege = s.wrestlers.find((w) => w.id === protegeId);
          if (!mentor || !protege) return 'Unknown wrestler.';
          if (on) {
            const mine = new Set(s.contracts.filter((c) => c.promotionId === s.playerPromotionId).map((c) => c.wrestlerId));
            if (!mine.has(mentorId) || !mine.has(protegeId)) return 'Both need a contract with you.';
            const why = canMentor(mentor, protege, s.relationships ?? []);
            if (why) return why;
          }
          set({ relationships: setMentor(s.relationships ?? [], mentorId, protegeId, on) });
          return null;
        },

        setSchoolAffiliation: (schoolId, on) => {
          const s = get();
          const school = (s.schools ?? []).find((x) => x.id === schoolId);
          if (!school || school.kind !== 'School') return 'Only independent schools take affiliates.';
          set({ schools: setAffiliation(s.schools ?? [], schoolId, s.playerPromotionId, on) });
          return null;
        },

        buildDojo: (region, name) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          if ((s.schools ?? []).some((x) => x.ownerId === promotion.id)) return 'You already have a dojo.';
          if (name.trim() === '') return 'Give the dojo a name.';
          if (promotion.money < SCHOOLS.dojoCost) return `A dojo costs ${SCHOOLS.dojoCost.toLocaleString('en-US')}.`;
          set({
            schools: newDojo(s.schools ?? [], promotion, region, name.trim()),
            promotions: s.promotions.map((p) => (p.id === promotion.id ? { ...p, money: p.money - SCHOOLS.dojoCost } : p)),
            ledger: [...(s.ledger ?? []), { day: s.currentDay, category: 'Training' as const, amount: -SCHOOLS.dojoCost, label: `Built ${name.trim()}` }].slice(-ECONOMY.ledgerKept),
          });
          return null;
        },

        upgradeDojo: (schoolId, what) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          const school = (s.schools ?? []).find((x) => x.id === schoolId);
          if (!promotion || !school || school.ownerId !== promotion.id) return 'That is not your dojo.';
          const level = what === 'facility' ? school.facility : school.training;
          const max = what === 'facility' ? SCHOOLS.maxFacility : SCHOOLS.maxTraining;
          const cost = what === 'facility' ? SCHOOLS.facilityUpgrade : SCHOOLS.trainingUpgrade;
          if (level >= max) return 'Already at the top level.';
          if (promotion.money < cost) return 'Not enough money.';
          set({
            schools: (s.schools ?? []).map((x) => (x.id === schoolId ? { ...x, [what]: level + 1 } : x)),
            promotions: s.promotions.map((p) => (p.id === promotion.id ? { ...p, money: p.money - cost } : p)),
            ledger: [...(s.ledger ?? []), { day: s.currentDay, category: 'Training' as const, amount: -cost, label: `${school.name}: ${what} upgrade` }].slice(-ECONOMY.ledgerKept),
          });
          return null;
        },

        closeDojo: (schoolId) => {
          const s = get();
          const school = (s.schools ?? []).find((x) => x.id === schoolId);
          if (!school || school.ownerId !== s.playerPromotionId) return;
          // Dojo-ul nu dispare: devine o școală independentă.
          set({ schools: (s.schools ?? []).map((x) => (x.id === schoolId ? cleanSchools([x], [])[0] ?? x : x)) });
        },

        hireStaffMember: (staffId, promotionId) => {
          const s = get();
          const family = [s.playerPromotionId, ...s.promotions.filter((p) => p.parentId === s.playerPromotionId).map((p) => p.id)];
          const member = (s.staff ?? []).find((x) => x.id === staffId);
          if (!family.includes(promotionId)) return 'You can only hire for your own promotions.';
          if (!member || member.promotionId !== undefined) return 'That person is not available.';
          set({ staff: hireStaff(s.staff ?? [], staffId, promotionId) });
          return null;
        },

        fireStaffMember: (staffId) => {
          const s = get();
          const family = new Set([s.playerPromotionId, ...s.promotions.filter((p) => p.parentId === s.playerPromotionId).map((p) => p.id)]);
          const member = (s.staff ?? []).find((x) => x.id === staffId);
          if (!member?.promotionId || !family.has(member.promotionId)) return 0;
          const out = fireStaff(s.staff ?? [], staffId);
          set({
            staff: out.staff,
            // Compensația o plătește promoția jucătorului (și pentru filiale).
            promotions: s.promotions.map((p) => (p.id === s.playerPromotionId ? { ...p, money: p.money - out.severance } : p)),
            ledger:
              out.severance > 0
                ? [
                    ...(s.ledger ?? []),
                    { day: s.currentDay, category: 'Wages' as const, amount: -out.severance, label: `Severance: ${member.name}` },
                  ].slice(-ECONOMY.ledgerKept)
                : (s.ledger ?? []),
          });
          return out.severance;
        },

        tradeWrestlers: (myId, theirId) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          const week = selectCurrentWeek(s);
          const mine = s.contracts.find((c) => c.wrestlerId === myId && c.promotionId === promotion.id && c.type === 'Exclusive');
          const theirs = s.contracts.find((c) => c.wrestlerId === theirId && c.type === 'Exclusive' && c.promotionId !== promotion.id);
          if (!mine) return 'Offer one of your own exclusive wrestlers.';
          if (!theirs) return 'Only exclusive wrestlers of another company can be traded for.';
          if (s.promotions.find((p) => p.id === theirs.promotionId)?.parentId === promotion.id) return 'They are already yours (developmental).';
          const offered = s.wrestlers.find((w) => w.id === myId);
          const requested = s.wrestlers.find((w) => w.id === theirId);
          if (!offered || !requested) return 'Unknown wrestler.';
          const relation = relationOf(s.companyRelations, s.promotions, promotion.id, theirs.promotionId);
          const verdict = evaluateTrade(offered, requested, relation);
          if (!verdict.accepted) return verdict.reason ?? 'Rejected.';
          const contracts = swapContracts(s.contracts, mine, theirs, week);
          const departures = [
            { wrestlerId: myId, promotionId: promotion.id },
            { wrestlerId: theirId, promotionId: theirs.promotionId },
          ];
          set({
            contracts,
            titles: vacateDeparted(s.titles, departures, week),
            feuds: endDepartedFeuds(s.feuds, departures, week),
            stables: pruneStablesByContract(s.stables, contracts),
            wrestlers: releaseManagersByContract(s.wrestlers, contracts),
            booking: {
              ...s.booking,
              segments: s.booking.segments.filter((seg) => !seg.participantIds.includes(myId) && seg.runInId !== myId),
            },
            companyRelations: adjustRelation(s.companyRelations, s.promotions, promotion.id, theirs.promotionId, COMPANIES.tradeGain),
            rivalOffers: (s.rivalOffers ?? []).filter((o) => o.wrestlerId !== myId && o.wrestlerId !== theirId),
            worldNews: [
              ...s.worldNews,
              { week, promotionId: promotion.id, wrestlerId: theirId, kind: 'traded' as const, otherPromotionId: theirs.promotionId },
              { week, promotionId: theirs.promotionId, wrestlerId: myId, kind: 'traded' as const, otherPromotionId: promotion.id },
            ].slice(-WORLD_NEWS_KEPT),
          });
          return null;
        },

        moveDevelopmental: (wrestlerId, to) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          const week = selectCurrentWeek(s);
          const contract = familyContract(s.contracts, s.promotions, wrestlerId, promotion.id);
          const family = [promotion.id, ...s.promotions.filter((p) => p.parentId === promotion.id).map((p) => p.id)];
          if (!contract || !family.includes(to)) return 'That wrestler is not under contract with you.';
          if (contract.promotionId === to) return null;
          const contracts = moveContract(s.contracts, wrestlerId, contract.promotionId, to);
          const departures = [{ wrestlerId, promotionId: contract.promotionId }];
          set({
            contracts,
            titles: vacateDeparted(s.titles, departures, week),
            feuds: endDepartedFeuds(s.feuds, departures, week),
            stables: pruneStablesByContract(s.stables, contracts),
            wrestlers: releaseManagersByContract(s.wrestlers, contracts),
            booking: {
              ...s.booking,
              segments: s.booking.segments.filter((seg) => !seg.participantIds.includes(wrestlerId) && seg.runInId !== wrestlerId),
            },
            worldNews: [
              ...s.worldNews,
              { week, promotionId: promotion.id, wrestlerId, kind: to === promotion.id ? ('calledUp' as const) : ('sentDown' as const) },
            ].slice(-WORLD_NEWS_KEPT),
          });
          return null;
        },

        releaseWrestler: (wrestlerId, free = false) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          const week = selectCurrentWeek(s);
          if (!promotion) return 0;
          // Developmental: și wrestlerii trimiși la filiala jucătorului (mama plătește compensația).
          const at = familyContract(s.contracts, s.promotions, wrestlerId, promotion.id)?.promotionId ?? promotion.id;
          const released = releaseContract(s.contracts, wrestlerId, at, week);
          if (!released.released) return 0;
          const out = free ? { ...released, severance: 0 } : released;
          const departures = departuresOf([released.released], out.contracts);
          const name = s.wrestlers.find((w) => w.id === wrestlerId)?.name ?? wrestlerId;
          set({
            contracts: out.contracts,
            promotions: s.promotions.map((p) => (p.id === promotion.id ? { ...p, money: p.money - out.severance } : p)),
            titles: vacateDeparted(s.titles, departures, week),
            feuds: endDepartedFeuds(s.feuds, departures, week),
            stables: pruneStablesByContract(s.stables, out.contracts),
            wrestlers: releaseManagersByContract(s.wrestlers, out.contracts),
            // Segmentele în care apărea ies de pe cardul în lucru.
            booking: {
              ...s.booking,
              segments: s.booking.segments.filter(
                (seg) => !seg.participantIds.includes(wrestlerId) && seg.runInId !== wrestlerId,
              ),
            },
            worldNews: [...s.worldNews, { week, promotionId: at, wrestlerId, kind: 'released' as const }].slice(
              -WORLD_NEWS_KEPT,
            ),
            ledger:
              out.severance > 0
                ? [
                    ...(s.ledger ?? []),
                    { day: s.currentDay, category: 'Wages' as const, amount: -out.severance, label: `Severance: ${name}` },
                  ].slice(-ECONOMY.ledgerKept)
                : (s.ledger ?? []),
          });
          return out.severance;
        },

        copyLastCard: () => {
          const s = get();
          const last = s.showHistory.findLast((x) => x.promotionId === s.playerPromotionId && x.type !== 'House');
          if (!last) return 0;
          const signed = signedIds(s.contracts, s.playerPromotionId);
          const available = new Set(s.wrestlers.filter((w) => signed.has(w.id) && !w.injury).map((w) => w.id));
          const titleIds = new Set(playerTitlesOf(s).map((t) => t.id));
          const segments = copyCard(last.segments, available, titleIds, () => crypto.randomUUID());
          set({ booking: { ...s.booking, segments } });
          return segments.length;
        },

        assistantBook: (mode, type) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          const bookable = signedIdsOf(s);
          const booker = bestIn(s.staff ?? [], promotion.id, 'Booker');
          const titles = [...titlesOfPromotion(s.titles, promotion.id), ...(tagTitleOf(s.titles, promotion.id) ? [tagTitleOf(s.titles, promotion.id) as Title] : [])];
          const feud = s.feuds.find((f) => f.promotionId === promotion.id && isActive(f));
          const out = assistantBookEngine({
            mode,
            booker,
            roster: s.wrestlers.filter((w) => bookable.has(w.id) && !w.injury),
            existing: s.booking.segments,
            titles,
            ...(feud ? { feud } : {}),
            tagTeams: activeTagTeams(s.tagTeams, s.contracts, promotion.id),
            style: bookingStyleOf(promotion),
            type,
            idPrefix: `asst-${crypto.randomUUID()}`,
          });
          if (!out.ok) return out.error;
          set({ booking: { ...s.booking, segments: out.segments } });
          return null;
        },

        answerPitch: (id, accept) => {
          const s = get();
          const week = selectCurrentWeek(s);
          const pitch = (s.pitches ?? []).find((p) => p.id === id && p.status === 'Open');
          if (!pitch) return ['This pitch is no longer open.'];
          if (accept) {
            // Ideea intră în joc imediat; livrarea vine din show-ul în care apare.
            if (pitch.kind === 'Feud' && pitch.targetId) {
              const errors = get().startFeud([pitch.wrestlerId, pitch.targetId]);
              if (errors.length > 0) return errors;
            } else if (pitch.kind === 'TitleShot' && pitch.targetId && pitch.titleId) {
              get().addSuggestedMatch([pitch.targetId, pitch.wrestlerId], pitch.titleId);
            } else if (pitch.kind === 'Stipulation' && pitch.targetId && pitch.stipulation) {
              const stipulation = pitch.stipulation;
              updateSegments((segs) => [
                ...segs,
                {
                  ...newSegment('Match'),
                  participantIds: [pitch.wrestlerId, pitch.targetId as string],
                  durationMinutes: 15,
                  stipulation,
                  ...(stipulation === 'SubmissionMatch' ? { finish: 'Submission' as const } : {}),
                },
              ]);
            } else if (pitch.kind === 'Turn') {
              updateSegments((segs) => [...segs, { ...newSegment('Angle'), participantIds: [pitch.wrestlerId], angleType: 'Turn', turnId: pitch.wrestlerId }]);
            }
          }
          const now = get();
          const answered = answerPitch(now.pitches ?? [], id, accept, week);
          const applied = applyPitchEffects(now.trust, now.wrestlers, answered.effect ? [answered.effect] : []);
          set({ pitches: answered.pitches, trust: applied.trust, wrestlers: applied.wrestlers });
          return [];
        },

        setDevFocus: (wrestlerId, focus) =>
          set((s) => {
            const next = { ...s.devFocus };
            if (focus === null) delete next[wrestlerId];
            else next[wrestlerId] = focus;
            return { devFocus: next };
          }),

        givePerk: (wrestlerId, perk) => {
          const s = get();
          const promotion = selectPlayerPromotion(s);
          if (!promotion) return 'No promotion.';
          const contract = familyContract(s.contracts, s.promotions, wrestlerId, promotion.id);
          const w = s.wrestlers.find((x) => x.id === wrestlerId);
          if (!contract || !w) return 'Only wrestlers under contract with you.';
          const out = perkFor(w, contract, perk, selectCurrentWeek(s));
          if (typeof out === 'string') return out;
          if (out.cost > promotion.money) return 'Not enough money for the bonus.';
          const { [wrestlerId]: _answered, ...rest } = s.releaseRequests ?? {};
          set({
            wrestlers: s.wrestlers.map((x) => (x.id === wrestlerId ? out.wrestler : x)),
            releaseRequests: rest,
            ...(out.cost > 0
              ? {
                  promotions: s.promotions.map((p) => (p.id === promotion.id ? { ...p, money: p.money - out.cost } : p)),
                  ledger: [
                    ...(s.ledger ?? []),
                    { day: s.currentDay, category: 'Wages' as const, amount: -out.cost, label: `Morale bonus: ${w.name}` },
                  ].slice(-ECONOMY.ledgerKept),
                }
              : {}),
          });
          return null;
        },

        answerReleaseRequest: (wrestlerId, grant) => {
          const s = get();
          if ((s.releaseRequests ?? {})[wrestlerId] === undefined) return;
          const { [wrestlerId]: _answered, ...rest } = s.releaseRequests ?? {};
          if (grant) {
            // Plecarea cerută de wrestler nu costă compensație.
            get().releaseWrestler(wrestlerId, true);
            set({ releaseRequests: rest });
            return;
          }
          const w = s.wrestlers.find((x) => x.id === wrestlerId);
          if (!w) return;
          const out = refuseRelease(w, s.trust?.[wrestlerId] ?? 50);
          set({
            releaseRequests: rest,
            wrestlers: s.wrestlers.map((x) => (x.id === wrestlerId ? out.wrestler : x)),
            trust: { ...s.trust, [wrestlerId]: out.trust },
          });
        },

        toggleScoutTarget: (wrestlerId) => {
          const s = get();
          const targets = s.scoutTargets ?? [];
          if (targets.includes(wrestlerId)) {
            set({ scoutTargets: targets.filter((id) => id !== wrestlerId) });
            return null;
          }
          const room = scoutsOf(s.staff ?? [], s.playerPromotionId).length * SCOUTING.targetsPerScout;
          if (room === 0) return 'Hire a scout first (Staff page).';
          if (targets.length >= room) return `Your scouts can follow ${room} wrestlers at a time.`;
          set({ scoutTargets: [...targets, wrestlerId] });
          return null;
        },

        setScoutRegion: (staffId, region) =>
          set((s) => ({
            staff: (s.staff ?? []).map((m) => (m.id === staffId && m.promotionId === s.playerPromotionId && m.role === 'Scout' ? { ...m, region } : m)),
          })),

        hideSuggestion: (id) => set((s) => ({ hiddenSuggestions: { ...s.hiddenSuggestions, [id]: selectCurrentWeek(s) } })),

        addSuggestedMatch: (wrestlerIds, titleId) =>
          updateSegments((segs) => [
            ...segs.filter((seg) => !titleId || seg.titleId !== titleId),
            { ...newSegment('Match'), participantIds: [...wrestlerIds], durationMinutes: titleId ? 15 : 10, ...(titleId ? { titleId } : {}) },
          ]),

        startFeud: (wrestlerIds) => {
          const s = get();
          const signed = signedIdsOf(s);
          const errors = validateNewFeud(
            wrestlerIds,
            s.feuds,
            s.wrestlers.filter((w) => signed.has(w.id)),
          );
          if (errors.length > 0) return errors;
          const week = selectCurrentWeek(s);
          const feud = createFeud(crypto.randomUUID(), s.playerPromotionId, wrestlerIds, week);
          // Faza W2: o rivalitate veche reluată pornește cu nostalgie și cu așteptări.
          const history = s.history ?? emptyHistory();
          const revived = reviveFeuds(s.feuds, [...s.feuds, feud], history.rivalries ?? [], history.feuds, s.relationships ?? [], week);
          set({
            feuds: revived.feuds,
            history: { ...history, rivalries: revived.rivalries },
            worldNews: [...s.worldNews, ...rivalryNews([], revived.revivals, s.playerPromotionId, week)].slice(-WORLD_NEWS_KEPT),
          });
          return [];
        },

        endFeud: (id) =>
          set((s) => ({
            feuds: s.feuds.map((f) =>
              f.id === id && f.promotionId === s.playerPromotionId ? endFeudEngine(f, selectCurrentWeek(s)) : f,
            ),
          })),

        resetSave: () => {
          useGameStore.persist.clearStorage();
          set(createInitialGameData());
        },

        newGameFromPack: (pack) => {
          useGameStore.persist.clearStorage();
          set(createInitialGameData(randomSeed(), pack.startDate, pack));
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
