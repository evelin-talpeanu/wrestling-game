/**
 * Constantele de balans ale simulării, într-un singur loc (formulele din CLAUDE.md §6 și deciziile din §8).
 * Motoarele le importă de aici și le re-exportă pentru compatibilitate. Fișierul nu importă nimic din engine,
 * ca un pachet de mod să-l poată suprascrie mai târziu.
 */
import type { ContractLength, ContractType } from '@/types/contract';
import type { PushLevel, Stipulation } from '@/types/game';

/** Constantele din CLAUDE.md §6.1 — păstrate într-un singur loc. */
export const MATCH = {
  primaryWeight: 0.45,
  psychologyWeight: 0.35,
  sellingWeight: 0.2,
  fatigueThreshold: 60,
  fatiguePenaltyPerPoint: 0.3,
  staminaMinutesDivisor: 4,
  overtimePenaltyPerMinute: 1.5,
  psychologyCapThreshold: 60,
  psychologyCapMinMinutes: 15,
  psychologyCapPenalty: 8,
  chemistryMin: -10,
  chemistryMax: 10,
  chemistryNoteThreshold: 5,
  allOutBonus: 5,
  slowBuildBonus: 4,
  slowBuildMinMinutes: 15,
  slowBuildMinPsychology: 70,
  dirtyFinishPenalty: 3,
  varianceRange: 3,
} as const;

/** Constantele din CLAUDE.md §6.2. */
export const ANGLE = {
  micWeight: 0.4,
  charismaWeight: 0.3,
  starQualityWeight: 0.15,
  popularityWeight: 0.15,
  /** Ponderea celui mai bun vorbitor când segmentul are mai mulți participanți. */
  bestSpeakerWeight: 0.7,
  varianceRange: 3,
} as const;

/** Ponderile din CLAUDE.md §6.3. */
export const SHOW = {
  mainEvent: 0.55,
  coMainEvent: 0.2,
  undercard: 0.25,
  twoSegmentMain: 0.7,
  twoSegmentCoMain: 0.3,
  /**
   * Plafon moale: peste 80, fiecare punct al unui segment (după toate bonusurile) contează doar pe jumătate,
   * ca bonusurile adunate peste vedete foarte populare să nu ducă orice show la 100 (90 brut → 85, 100 → 90).
   */
  softCapFrom: 80,
  softCapFactor: 0.5,
} as const;

/** Constantele din CLAUDE.md §6.4 (+ deciziile din §8). */
export const PROGRESSION = {
  popularityGainMargin: 5,
  winnerPopularityGain: 2,
  otherPopularityGain: 1,
  upsetPopularityGap: 15,
  upsetPopularityLoss: 2,
  winMomentum: 5,
  dirtyWinMomentum: 2,
  lossMomentum: 5,
  dirtyLossMomentum: 1,
  fatiguePerMinute: 0.8,
  allOutFatigue: 15,
  restRecovery: 10,
  revenuePerPrestige: 100,
  revenuePerRating: 50,
  prestigeMargin: 10,
  prestigeStep: 1,
  /** Scară reală: prestigiul urcă cel mult o dată la 4 săptămâni și doar cât vedetele (top 5) sunt cel puțin la nivelul lui. */
  prestigeGainWeeks: 4,
  prestigeStars: 5,
} as const;

/** Constantele pentru titluri (CLAUDE.md §8, Faza 4). */
export const TITLES = {
  /** Bonus de rating = (prestige - 50) / 10 → între -5 și +5. */
  prestigeBaseline: 50,
  prestigeDivisor: 10,
  /** Prestigiul titlului se mișcă cu ±1 dacă meciul e cu 10+ puncte peste/sub prestigiu. */
  prestigeMargin: 10,
  prestigeStep: 1,
} as const;

/** Constantele pentru feud-uri (CLAUDE.md §8, Faza 4). */
export const FEUDS = {
  startHeat: 20,
  /** Bonus de rating = heat / 10 → între 0 și +10. */
  bonusDivisor: 10,
  /** Angle cu ambii rivali: +10 heat, plus încă +5 dacă angle-ul are nota >= 70. */
  angleHeat: 10,
  goodAngleRating: 70,
  goodAngleBonus: 5,
  /** Meci între rivali: +5 heat dacă nota >= 60, -5 dacă nota < 40. */
  goodMatchRating: 60,
  goodMatchHeat: 5,
  badMatchRating: 40,
  badMatchHeat: -5,
  /** La final de săptămână, un feud absent din show pierde 5 heat; la 0 se încheie. */
  weeklyDecay: 5,
} as const;

/** Constantele pentru negocieri (CLAUDE.md §8, Faza 4). */
export const CONTRACTS = {
  /**
   * Cererea lunară de bază (scară reală): 114 × e^(scor / 18), scor = popularity + starQuality × 0.15 + momentum × 0.1,
   * apoi multiplicatori. Piața: × e^((prestige - 50) / 40), deci o companie mare plătește mult mai mult pentru același om.
   * Exemple (midcard, exclusiv): popularitate 50 la o companie de 45 ~$3,500 pe lună; un main eventer de 80 la AEW (72)
   * ~$80,000; o vedetă de 95 la o companie de 90 ~$320,000 (~$3.9M pe an); un jobber indie ~$800 (minimul).
   */
  wageScale: 114,
  wageDivisor: 18,
  starQualityWeight: 0.15,
  momentumWeight: 0.1,
  push: {
    'Main Event': 1.5,
    'Upper Midcard': 1.25,
    Midcard: 1,
    Opener: 0.8,
    Jobber: 0.6,
  } satisfies Record<PushLevel, number>,
  /** PayPerAppearance cere mai mult pe lună (e plătit doar când apare). */
  type: { Exclusive: 1, PayPerAppearance: 1.3 } satisfies Record<ContractType, number>,
  /** Contractele lungi oferă siguranță: wrestlerul acceptă mai puțin. */
  length: { 13: 1.1, 26: 1, 52: 0.95, 104: 0.9 } satisfies Record<ContractLength, number>,
  /** Piața: cererea × e^((prestige - 50) / 40) (o companie de 20 plătește ×0.47, una de 90 ×2.7). */
  marketDivisor: 40,
  lowMorale: 40,
  lowMoraleMultiplier: 1.15,
  highMorale: 80,
  highMoraleMultiplier: 0.95,
  roundTo: 50,
  minWage: 800,
  /** Oferta / cerere: >= 1 acceptat, >= 0.85 contraofertă, >= 0.7 refuz, sub 0.7 insultă. */
  counterRatio: 0.85,
  insultRatio: 0.7,
  /** După o insultă: nu mai negociază 2 săptămâni, morala scade cu 5. */
  insultLockWeeks: 2,
  insultMorale: -5,
  /** Intervalul afișat jucătorului în jurul cererii reale. */
  rumourSpread: 0.1,
  /** Sub atâtea săptămâni rămase, contractul e marcat „expiră curând”. */
  expiringSoonWeeks: 8,
} as const;

/** Constantele pentru promoțiile AI (CLAUDE.md §8, Faza 5). */
export const AI = {
  /** Rosterul minim: câți agenți liberi semnează pe săptămână o promoție AI sub minim. */
  fillPerWeek: 2,
  /** Wrestlerii cu oboseală peste prag nu sunt programați în meciuri (se odihnesc o săptămână). */
  maxFatigue: 50,
  durations: { mainEvent: 15, coMainEvent: 12, undercard: 8, angle: 6 },
  /** Reînnoiește contractele cu atâtea săptămâni rămase (sau mai puține). */
  renewWithinWeeks: 4,
  /** Nu reînnoiește wrestlerii cu popularitate sub prag: îi lasă să plece. */
  releaseBelowPopularity: 20,
  /** Semnează / reînnoiește doar dacă are în cont cel puțin atâtea luni din noul salariu. */
  affordMonths: 6,
  /** Contractele AI: exclusive, pe 52 de săptămâni, la cererea wrestlerului. */
  contractLength: 52,
  /** Un feud AI se încheie după atâtea săptămâni, iar promoția pornește altul. */
  feudMaxWeeks: 8,
  /** În meciurile pentru titlu, scorul campionului (popularity + momentum) se înmulțește cu atât. */
  championEdge: 2,
  /**
   * Câți wrestleri folosește un card AI în meciuri (cât trei meciuri singles). Un meci tag intră doar
   * dacă încape: altfel rosterul ar fi folosit tot într-o săptămână și ar fi obosit tot în următoarea.
   */
  maxMatchWrestlers: 6,
} as const;

/** Stipulațiile (Faza 8): abilitatea pusă în valoare, bonusul de spectacol și costul fizic. */
export const STIPULATION_RULES: Record<
  Stipulation,
  { featured: 'brawling' | 'technical' | 'aerial'; ratingBonus: number; injuryChance: number; extraFatigue: number; extraWear: number }
> = {
  Cage: { featured: 'brawling', ratingBonus: 3, injuryChance: 0.02, extraFatigue: 5, extraWear: 3 },
  Ladder: { featured: 'aerial', ratingBonus: 4, injuryChance: 0.04, extraFatigue: 8, extraWear: 5 },
  NoDQ: { featured: 'brawling', ratingBonus: 1, injuryChance: 0.015, extraFatigue: 3, extraWear: 2 },
  Hardcore: { featured: 'brawling', ratingBonus: 2, injuryChance: 0.04, extraFatigue: 8, extraWear: 5 },
  SubmissionMatch: { featured: 'technical', ratingBonus: 0, injuryChance: 0.01, extraFatigue: 0, extraWear: 1 },
};

/** Ponderea abilității puse în valoare de stipulație în `primarySkill` (restul = cea mai bună abilitate). */
export const FEATURED_SKILL_WEIGHT = 0.5;

/** Accidentări și uzură (Faza 8). Șansele sunt pe participant, pe meci. */
export const INJURY = {
  baseChance: 0.01,
  allOutChance: 0.02,
  /** Peste pragul de oboseală: șansă în plus pe fiecare punct. */
  fatigueThreshold: 60,
  fatigueChancePerPoint: 0.001,
  /** Uzura maximă (100) adaugă atât. */
  maxWearChance: 0.04,
  /** Peste această vârstă: șansă în plus pe fiecare an. */
  ageThreshold: 35,
  ageChancePerYear: 0.002,
  minWeeks: 1,
  maxWeeks: 8,
  /** Un campion accidentat cel puțin atâtea săptămâni își lasă titlurile vacante. */
  vacateTitleWeeks: 4,
} as const;

export const WEAR = {
  perMatchMinute: 0.3,
  allOut: 2,
  /** Uzura scade doar în săptămânile fără meci; mai repede când wrestlerul e accidentat (pauză forțată). */
  weeklyRecovery: 1,
  injuredRecovery: 3,
  /** Stamina efectivă scade cu uzura: stamina - wear * factor. */
  staminaPenaltyFactor: 0.2,
} as const;

/** Obiectivele de meci (Faza 9). Oboseala: multiplicator pe oboseala de durată, plus un extra fix. */
export const AIMS = {
  StealTheShow: { ratingBonus: 4, fatigueMultiplier: 1, extraFatigue: 10, injuryChance: 0.01 },
  Protect: { ratingBonus: -3, fatigueMultiplier: 0.5, extraFatigue: 0, injuryChance: 0 },
  Story: { ratingBonus: 0, fatigueMultiplier: 1, extraFatigue: 0, injuryChance: 0 },
  ShortAndSweet: { ratingBonus: 2, fatigueMultiplier: 0.5, extraFatigue: 0, injuryChance: 0 },
} as const;

/** Story: bonus doar cu meci lung și un wrestler care știe să-l structureze; altfel penalizare. */
export const STORY = { minMinutes: 12, minPsychology: 65, bonus: 2, loserMomentum: 3 } as const;
/** Short and Sweet: meci de cel mult 8 minute. */
export const SHORT_AND_SWEET_MAX_MINUTES = 8;

/** Publicul (Faza 9). */
export const CROWD = {
  // Face vs Heel
  faceHeelBonus: 2,
  sameAlignmentPenalty: 2,
  // Crowd heat: pornește din prestigiu, bonus = (heat - 50) / divisor (limitat), apoi se apropie de nota segmentului.
  heatDivisor: 10,
  heatMaxModifier: 3,
  heatFollow: 0.3,
  // Burnout: perechi de adversari repetate în ultimele `burnoutWeeks` săptămâni (rivalii din feud sunt scutiți).
  burnoutWeeks: 4,
  burnoutPerRepeat: 3,
  burnoutMax: 9,
} as const;
/**
 * Tipurile de angle (Faza 10): ponderile skill-urilor (suma = 1). `brawling` vine din inRing, restul din entertainment
 * sau popularitate. Promo = formula din §6.2.
 */
export const ANGLE_WEIGHTS = {
  Promo: { mic: 0.4, charisma: 0.3, starQuality: 0.15, popularity: 0.15, brawling: 0, acting: 0 },
  Interview: { mic: 0.3, charisma: 0.25, starQuality: 0.15, popularity: 0.15, brawling: 0, acting: 0.15 },
  Brawl: { mic: 0, charisma: 0.3, starQuality: 0.15, popularity: 0.15, brawling: 0.4, acting: 0 },
  Attack: { mic: 0, charisma: 0.3, starQuality: 0.2, popularity: 0.2, brawling: 0.3, acting: 0 },
  Challenge: { mic: 0.35, charisma: 0.25, starQuality: 0.2, popularity: 0.2, brawling: 0, acting: 0 },
  Turn: { mic: 0.3, charisma: 0.25, starQuality: 0.15, popularity: 0.15, brawling: 0, acting: 0.15 },
} as const;

/** Rezultatele angle-urilor (Faza 10). */
export const ANGLE_OUTCOMES = {
  // Brawl / Attack / Challenge: cine iese deasupra
  winnerMomentum: 3,
  loserMomentum: 2,
  // Challenge: feud nou cu heat de start mai mare decât unul pornit din meniu
  challengeFeudHeat: 30,
  // Turn: popularitatea se schimbă după charisma, momentum-ul după nota angle-ului
  turnCharismaPivot: 60,
  turnCharismaDivisor: 10,
  turnMaxPopularity: 4,
  turnGoodRating: 60,
  turnMomentum: 5,
} as const;

/** Managerii (Faza 10): bonus după mic-ul managerului când e la ring (nu în meci), cel mult +3. */
export const MANAGER = { micPivot: 50, micDivisor: 10, maxBonus: 3 } as const;

/** Run-in (Faza 10): final murdar (protejează învinsul), plus o mică penalizare pentru întrerupere. */
export const RUN_IN = { ratingPenalty: 1, runnerMomentum: 2 } as const;
/** Storylines (Faza 11): etapele după heat și blow-off-ul. */
export const STORYLINE = {
  risingHeat: 40,
  climaxHeat: 70,
  blowOffBonus: 3,      // Blow-off în etapa Climax
  earlyBlowOffPenalty: 3, // Blow-off înainte de Climax
  maxAlliesPerSide: 2,
} as const;

/** Gimmick-uri (Faza 11). */
export const GIMMICK = {
  neutral: 50,
  divisor: 10,          // (rating - 50) / 10 pe segment, media participanților
  maxModifier: 3,
  follow: 0.1,          // După fiecare show, se apropie cu 10% de nota segmentelor wrestlerului
  staleAfterWeeks: 52,  // După un an, gimmick-ul pierde 1 punct la fiecare apariție
  stalePerShow: 1,
  newRating: 40,        // Un gimmick nou pornește sub neutru: publicul trebuie să-l accepte
} as const;

/** Stables (Faza 11). */
export const STABLES = { minMembers: 2, maxMembers: 5, bonusPerExtraMember: 1, maxBonus: 2 } as const;

/** Experiența tag team-urilor și chimia care evoluează (Faza 11). */
export const TEAMWORK = {
  experiencePerMatch: 5,
  experienceDivisor: 25, // bonus = experience / 25 (0 - 4) când o latură e exact o echipă
  chemistryGoodRating: 70,
  chemistryBadRating: 40,
  chemistryStep: 1,
} as const;
/** Moral, personalități și backstage (Faza 12). */
export const MORALE = {
  appeared: 2,          // A apărut în show-ul promoției lui
  leftOff: -2,          // Sănătos, dar lăsat în afara show-ului
  win: 2,
  loss: -1,
  pushedLoss: -1,       // În plus pentru Main Event / Upper Midcard
  underpaidRatio: 0.8,  // Salariu < cerere × 0.8
  underpaid: -1,
  overpaidRatio: 1.2,
  overpaid: 1,
  leaderBonus: 1,       // Un Leader cu moral >= 60 ridică tot rosterul
  leaderMinMorale: 60,
  troublemakerPenalty: -1, // Un Troublemaker cu moral < 40 strică atmosfera
  troublemakerMaxMorale: 40,
  /** Efectul în ring: (moral mediu - 50) / 25, limitat la ±2. */
  performanceDivisor: 25,
  maxPerformance: 2,
  moneyDrivenWage: 1.1,  // MoneyDriven cere cu 10% mai mult
  incidentBase: 0.02,
  incidentTroublemaker: 0.06,
  incidentLowMorale: 0.05, // Moral < 30
  lowMoraleIncident: 30,
  incidentMorale: -5,
  incidentMomentum: -3,
  backstagePerLeader: 5,
  backstagePerTroublemaker: -5,
} as const;
/** Titluri II (Faza 13): prestigiul se mișcă după campion, domnii și activitate. */
export const TITLES_II = {
  championPull: 0.05,     // După un meci, prestigiul se apropie cu 5% de popularitatea medie a campionilor
  quickChangeWeeks: 2,    // O domnie mai scurtă de 2 săptămâni...
  quickChangePenalty: 1,  // ...costă 1 punct de prestigiu (titlul pare o „cartof fierbinte”)
  inactivityWeeks: 4,     // Fără apărare 4 săptămâni (la o promoție care a avut show)...
  inactivityPenalty: 1,   // ...pierde 1 punct pe săptămână
} as const;
/** Tipuri de show (Faza 14). */
export const SHOW_TYPE_RULES = {
  TV: { revenue: 1, crowdBonus: 0 },
  PPV: { revenue: 2.5, crowdBonus: 10 },   // Publicul de PPV pornește mai încins
  House: { revenue: 0.4, crowdBonus: -5 }, // Fără televiziune: bani puțini, fără popularitate / momentum
} as const;
export const PPV = {
  blowOffBonus: 2,  // Un blow-off în Climax la PPV: încă +2
  titleBonus: 1,    // Un meci pentru titlu la PPV: +1
} as const;
/** Regiuni (Faza 15): ponderea pieței în popularitatea globală și vecinii prin care se răspândește. */
export const REGIONS = {
  NorthAmerica: { name: 'North America', weight: 0.35, neighbors: ['LatinAmerica', 'Europe', 'Oceania'] },
  LatinAmerica: { name: 'Latin America', weight: 0.12, neighbors: ['NorthAmerica', 'Europe'] },
  Europe: { name: 'Europe', weight: 0.25, neighbors: ['NorthAmerica', 'LatinAmerica', 'Asia'] },
  Asia: { name: 'Asia', weight: 0.2, neighbors: ['Europe', 'Oceania'] },
  Oceania: { name: 'Oceania', weight: 0.08, neighbors: ['Asia', 'NorthAmerica'] },
} as const;
export const REGIONAL = {
  defaultRegion: 'NorthAmerica',
  spreadRate: 0.1,     // Pe săptămână, o regiune urcă cu 10% din diferența până la cel mai popular vecin
  seedHome: 8,         // Joc nou: acasă +8 față de popularitatea din seed,
  seedNeighbor: 0,     // la vecini la fel,
  seedFar: -12,        // în rest -12
} as const;
/** Economie (Faza 16). */
export const VENUES = {
  Hall: { name: 'Community Hall', capacity: 800, rent: 2_000 },
  Theater: { name: 'Theater', capacity: 3_000, rent: 12_000 },
  Arena: { name: 'Arena', capacity: 15_000, rent: 80_000 },
  Stadium: { name: 'Stadium', capacity: 50_000, rent: 400_000 },
} as const;
export const ECONOMY = {
  /**
   * Scară reală (calibrată pe 2024): un show TV al unei companii de prestigiu 20 are ~250 de spectatori (indie),
   * 45 ~1,000 (TNA), 72 ~4,000 (AEW), 90 ~11,000 (WWE). Cererea = 85 × e^(prestige / 18.5) × (0.6 + star / 125) × tip.
   */
  demandScale: 85,
  demandDivisor: 18.5,
  starBase: 0.6,
  starDivisor: 125,
  starCount: 4,
  demandMultiplier: { TV: 1, PPV: 2.5, House: 0.4 },
  /** Prețul de referință crește cu prestigiul: 15 + prestige × 0.6 (indie ~$25, TNA ~$42, AEW ~$58, WWE ~$70). */
  priceBase: 15,
  pricePerPrestige: 0.6,
  priceElasticity: 1.3,   // cerere × (referință / preț)^1.3
  minPrice: 5,
  maxPrice: 500,
  merchPerFan: 15,        // Merchandise la show: spectatori × $15 × (putere de star / 50)
  /** Multiplicatorul producției pe tip de show; suma în dolari vine din mărimea companiei (`SIZE.production`). */
  production: { TV: 1, PPV: 3, House: 0.1 },
  /** Datoria: la final de săptămână, o companie cu bani pe minus pierde 1 prestigiu, iar wrestlerii ei 1 moral. */
  debtPrestigeLoss: 1,
  debtMoraleLoss: 1,
  ledgerKept: 2000,
} as const;
/** Parteneri media (Faza 17), fictivi: tip, notorietate (0-100), regiuni, prestigiu și rating minim. */
export const MEDIA_PARTNERS = {
  StreamVault: { name: 'StreamVault', type: 'Streaming', fame: 90, minPrestige: 55, minRating: 50, regions: ['NorthAmerica', 'LatinAmerica', 'Europe', 'Asia', 'Oceania'] },
  PlayWave: { name: 'PlayWave', type: 'Streaming', fame: 70, minPrestige: 40, minRating: 42, regions: ['NorthAmerica', 'LatinAmerica', 'Europe'] },
  KaijuPlus: { name: 'Kaiju+', type: 'Streaming', fame: 60, minPrestige: 30, minRating: 38, regions: ['Asia', 'Oceania'] },
  Vortex: { name: 'Vortex TV', type: 'TV', fame: 85, minPrestige: 60, minRating: 55, regions: ['NorthAmerica'] },
  Summit: { name: 'Summit Network', type: 'TV', fame: 65, minPrestige: 45, minRating: 48, regions: ['NorthAmerica', 'LatinAmerica'] },
  Continental: { name: 'Continental One', type: 'TV', fame: 75, minPrestige: 45, minRating: 48, regions: ['Europe'] },
  PacificNine: { name: 'Pacific Nine', type: 'TV', fame: 60, minPrestige: 35, minRating: 40, regions: ['Asia', 'Oceania'] },
  Metro: { name: 'Metro Sports Channel', type: 'TV', fame: 30, minPrestige: 0, minRating: 30, regions: ['NorthAmerica', 'Europe'] },
  GlobeCast: { name: 'GlobeCast PPV', type: 'PPV', fame: 80, minPrestige: 50, minRating: 0, regions: ['NorthAmerica', 'LatinAmerica', 'Europe', 'Asia', 'Oceania'] },
  SkyBox: { name: 'SkyBox PPV', type: 'PPV', fame: 70, minPrestige: 30, minRating: 0, regions: ['NorthAmerica', 'LatinAmerica'] },
  RingsideDirect: { name: 'Ringside Direct', type: 'PPV', fame: 40, minPrestige: 0, minRating: 0, regions: ['NorthAmerica'] },
} as const;
export const MEDIA = {
  /** Taxa pe show TV la notorietate 100, toată lumea (suma ponderilor regiunilor = 1) și prestigiu 50. */
  /** Scară reală: taxa crește cu prestige³ (o companie de 45 ~$250k pe show, AEW ~$1.5M, WWE ~$5M). */
  baseFee: { TV: 10_000_000, Streaming: 8_000_000 },
  /** PPV: $50 pe cumpărare (× notorietate / 100, minim $15) și cumpărări = cererea PPV × 8 × notorietate/100 × regiuni. */
  ppvShare: 50,
  ppvBuysPerReach: 8,
  /** Multiplicatorul de prestigiu: (prestige / 100)^3. */
  prestigeExponent: 3,
  /** Pe termen scurt partenerul plătește mai mult pe show; pe termen lung mai puțin, dar e sigur. */
  durationFactor: { 1: 1.15, 3: 1.1, 6: 1.05, 12: 1, 24: 0.97, 36: 0.95, 48: 0.93, 60: 0.9 },
  maxStrikes: 3,
} as const;
/** Fără contracte: TV-ul pe streamingul propriu (200 × (prestige / 10)³ + rating × 100), PPV-ul vândut singur. */
export const OWN_MEDIA = {
  /** Streamingul propriu: 200 × (prestige / 10)^3 + rating × 100 pe show. */
  perPrestigeCube: 200,
  perRating: 100,
  ppvBuysFactor: 2, // Cumpărări = cererea PPV × 2
  ppvShare: 30,
} as const;export const SPONSORS = {
  Ironclad: { name: 'Ironclad Energy Drink', minPrestige: 30, weeklyPay: 60_000 },
  Redline: { name: 'Redline Auto Parts', minPrestige: 45, weeklyPay: 120_000 },
  PeakProtein: { name: 'Peak Protein', minPrestige: 20, weeklyPay: 25_000 },
  Nimbus: { name: 'Nimbus Mobile', minPrestige: 60, weeklyPay: 250_000 },
} as const;
export const SPONSORSHIP = {
  weeks: 26,
  maxPerPromotion: 2,
  leaveMargin: 5,       // Sponsorul pleacă dacă prestigiul scade cu 5 sub minimul lui
} as const;
/** Contracte II (Faza 18). */
export const CONTRACTS_II = {
  severanceWeeks: 4,       // Concedierea unui exclusiv costă salariul pe cel mult 4 săptămâni rămase
  poachWithinWeeks: 4,     // AI-ul face oferte wrestlerilor altor promoții cu <= 4 săptămâni rămase
  poachMinPopularity: 45,  // ...dacă au popularitate >= 45
  premium: 1.1,            // Ofertele AI: cererea × 1.1
  biddingWeeks: 2,         // Un agent liber primește oferte 2 săptămâni, apoi semnează cu cea mai bună
} as const;
/** Îmbătrânire și retrageri (Faza 18), la fiecare an nou. */
export const AGING = {
  growUntil: 25,       // Până la 25 de ani: +1..3 la fiecare abilitate de ring, cu șansa 60%
  growChance: 0.6,
  growMax: 3,
  primeUntil: 30,      // 26-30: +1 cu șansa 30%
  primeChance: 0.3,
  declineFrom: 35,     // De la 35: -1..3 la stamina, aerial și brawling (cu șansa 60%), apoi la tot de la 40
  declineChance: 0.6,
  declineMax: 3,
  declineAllFrom: 40,
  retireFrom: 38,      // De la 38: șansa de retragere = (vârsta - 37) × 8% + uzura/100 × 20%
  retirePerYear: 0.08,
  retireWear: 0.2,
  retireAt: 50,        // La 50 se retrage sigur
} as const;
/** Lumea AI II (Faza 19). */
export const WORLD_II = {
  /** Show-urile din aceeași zi și regiune își împart publicul: cererea scade cu până la 40%, după prestigiul rivalului. */
  rivalDemandCut: 0.4,
  /** Stilul dedus din product: inRingWeight >= 0.6 → Workrate, <= 0.4 → Stars, altfel Story. */
  workrateFrom: 0.6,
  starsUntil: 0.4,
  /** Stilul Workrate lungește Main Event-ul cu atâtea minute. */
  workrateExtraMinutes: 3,
} as const;
/** Developmental (filiale, ca în TEW IX). */
export const DEVELOPMENT = {
  /** Antrenamentul săptămânal la filială: șansa de +1 la o abilitate de ring, după vârstă. */
  youngUntil: 23,
  youngChance: 0.25,
  midUntil: 28,
  midChance: 0.12,
  /** Antrenamentul nu duce o abilitate peste atât (restul vine din meciuri mari și din ani). */
  trainingCap: 80,
  /** AI-ul mamă aduce în rosterul principal un wrestler al filialei cu popularitate >= 45 (cel mult unul pe săptămână). */
  callUpPopularity: 45,
  /** ...și trimite la filială un wrestler de cel mult 25 de ani cu popularitate < 30, cât timp filiala are sub 10. */
  sendDownMaxAge: 25,
  sendDownPopularity: 30,
  childRosterTarget: 10,
  /** Faza W7: focusul dublează șansa la abilitatea aleasă și o înjumătățește la celelalte. */
  focusFactor: 2,
  otherFactor: 0.5,
  /** Cel mai bun antrenor al filialei înmulțește șansele cu 1 + skill / 200 (de exemplu 60 → ×1.3). */
  trainerDivisor: 200,
  /** Un tânăr apărut în show-ul filialei în săptămâna aceea: +1 experiență cu șansa 30%. */
  appearanceExperience: 0.3,
  /** Progresul ținut minte în profil: ultimele 52 de săptămâni. */
  gainsWeeks: 52,
} as const;
/** Abilități extinse și învățare (după TEW IX). */
export const SKILLS = {
  /** Fundamentele sub prag: `-(prag - basics) × 0.2` la performanța din meci. */
  basicsThreshold: 40,
  basicsPenaltyPerPoint: 0.2,
  /** Experiența: `(experience - 50) / 25` la performanța din meci (±2). */
  experiencePivot: 50,
  experienceDivisor: 25,
  /** O seară proastă: șansa `(100 - consistency) × 0.002` pe meci, `-8` la performanță. */
  offNightChancePerPoint: 0.002,
  offNightPenalty: 8,
  /** Siguranța adversarilor: `+0.04%` risc de accidentare pe punct sub 50, pentru fiecare adversar. */
  safetyThreshold: 50,
  safetyChancePerPoint: 0.0004,
  /** Duritatea înmulțește riscul de accidentare cu `1.2 - toughness / 250` (50 → 1, 100 → 0.8). */
  toughnessBase: 1.2,
  toughnessDivisor: 250,
  /** Ponderea actoriei în angle-urile Interview și Turn (luată din charisma). */
  actingWeight: 0.15,
  /** Învățarea: un meci de cel puțin 5 minute aduce experiență (șansa 25%, 50% de la 10 minute). */
  learnMinMinutes: 5,
  learnLongMinutes: 10,
  experienceChanceShort: 0.25,
  experienceChanceLong: 0.5,
  /** ...și, dacă un adversar e mai bun cu cel puțin 5 la o abilitate de ring, șansa de +1 la cea cu diferența cea mai mare. */
  learnGap: 5,
  learnChance: 0.15,
  /** Un angle de cel puțin 3 minute cu un partener mai bun cu 5 la mic sau actorie: șansa de +1. */
  angleMinMinutes: 3,
  angleLearnChance: 0.08,
  /** Vârsta înmulțește șansele de învățare. */
  ageFactors: [
    { maxAge: 25, factor: 1.5 },
    { maxAge: 30, factor: 1 },
    { maxAge: 34, factor: 0.5 },
    { maxAge: 200, factor: 0.2 },
  ],
  /** Respectul se apropie la anul nou cu 3 puncte de `30 + experience × 0.3 + popularity × 0.3`. */
  respectStep: 3,
} as const;
/** Personalul (după TEW IX). */
export const STAFF = {
  /** Anul nou: personalul îmbătrânește; până la 35 de ani skill +0..2, de la 55 -0..2; de la 62 de ani se retrage cu șansa `(vârsta - 60) × 10%`, la 75 sigur. */
  growUntil: 35,
  declineFrom: 55,
  retireFrom: 62,
  retirePerYear: 0.1,
  retireAt: 75,
  /** Arbitrul: `(skill - 50) / 25` la fiecare meci (±2); fără arbitru `-5`. Sub 30 apare o notă. */
  refereeDivisor: 25,
  noReferee: -5,
  badRefereeBelow: 30,
  /** Road agent: scor = skill + (respect - 50) / 5; aduce `(scor - 50) / 25` la fiecare segment (±2). */
  agentRespectDivisor: 5,
  agentDivisor: 25,
  /** Comentariul (TV / PPV): calitate = media play-by-play și colour (fără colour: play-by-play × 0.8);
   *  nota show-ului primește `(calitate - 50) / 10` (±5). Fără comentator: `-20%` din notă. */
  commentaryDivisor: 10,
  noColourFactor: 0.8,
  noCommentaryFactor: 0.8,
  /** Salariul cerut pe lună: `1000 + skill × 100`, rotunjit la $50. Concedierea: 4 săptămâni de salariu. */
  wageBase: 1_000,      // Scară reală: un arbitru sau road agent de skill 60 cere ~$7,000 pe lună
  wagePerSkill: 100,
  severanceWeeks: 4,
  /** AI-ul angajează un rol lipsă dacă are `>= 6` salarii lunare în bani. */
  affordMonths: 6,
} as const;
/** Mărimea companiei și percepția (după TEW IX). */
export const SIZE = {
  /** Prestigiul minim al fiecărei mărimi (Insignificant de la 0). */
  minPrestige: { Insignificant: 0, Tiny: 10, Small: 20, Medium: 35, Big: 50, Huge: 65, Titanic: 80 },
  /** Costul de producție al unui show se înmulțește cu mărimea. */
  /** Producția unui show TV în dolari, după mărime (PPV ×3, house show ×0.1): de la un indie la WWE. */
  production: { Insignificant: 1_500, Tiny: 3_000, Small: 8_000, Medium: 25_000, Big: 60_000, Huge: 150_000, Titanic: 400_000 },
  /** AI: rezerva de bani după mărime; din ce trece peste ea, 25% pleacă în fiecare săptămână (dividende, investiții). */
  aiReserve: { Insignificant: 250_000, Tiny: 500_000, Small: 2_000_000, Medium: 10_000_000, Big: 30_000_000, Huge: 80_000_000, Titanic: 250_000_000 },
  aiDividendShare: 0.25,
  /** Rosterul minim (wrestleri cu contract la promoție și filialele ei); sub el, prestigiul scade cu 1 pe săptămână. */
  rosterMinimum: { Insignificant: 0, Tiny: 4, Small: 6, Medium: 8, Big: 10, Huge: 12, Titanic: 14 },
  /** Percepția: Major Star peste prestigiu + 6; Star >= 90% din prestigiu; Well Known >= 75%; Recognisable >= 50%. */
  majorStarAbove: 6,
  starRatio: 0.9,
  wellKnownRatio: 0.75,
  recognisableRatio: 0.5,
  /** Cererea salarială după percepție. */
  wage: { MajorStar: 1.2, Star: 1, WellKnown: 1, Recognisable: 1, Unknown: 0.9 },
  /** Un Major Star ținut sub Upper Midcard pierde moral în fiecare săptămână. */
  underusedMorale: -2,
  /** Main Event-ul unui show cu participanți în medie Unknown pentru companie: `-3`. */
  unknownMainEvent: -3,
} as const;
/** Școli de antrenament (după TEW IX). */
export const SCHOOLS = {
  /** Absolvenți pe an = facility × 2; vârsta 18-23. */
  graduatesPerFacility: 2,
  minAge: 18,
  maxAge: 23,
  /** Abilitățile de ring: `20 + training × 6 ± 10`; restul (entertainment) `25 + training × 4 ± 12`. */
  ringBase: 20,
  ringPerTraining: 6,
  ringSpread: 10,
  entBase: 25,
  entPerTraining: 4,
  entSpread: 12,
  /** Potențialul: `45 + training × 6 + 0..20`, cel mult 95. */
  potentialBase: 45,
  potentialPerTraining: 6,
  potentialSpread: 20,
  /** Popularitatea de start: 3-12 acasă (regiunea școlii), restul jumătate. */
  popularityMin: 3,
  popularitySpread: 9,
  /** Costul săptămânal al unei școli: `5,000 + facility × 2,000 + training × 3,000`. Afiliații plătesc 25%. */
  costBase: 5_000,
  costPerFacility: 2_000,
  costPerTraining: 3_000,
  affiliateShare: 0.25,
  /** Dreptul de prim refuz: AI-ul nu poate semna absolventul 8 săptămâni. */
  firstRefusalWeeks: 8,
  /** Un dojo nou costă $1,000,000 (facility 3, training 2) și se poate îmbunătăți: +1 facility $400,000, +1 training $600,000. */
  dojoCost: 1_000_000,
  facilityUpgrade: 400_000,
  trainingUpgrade: 600_000,
  maxFacility: 6,
  maxTraining: 5,
} as const;
/** Relațiile dintre wrestleri (după TEW IX). */
export const RELATIONSHIPS = {
  /** Moral săptămânal, cu oamenii din aceeași promoție: fiecare relație bună +1 (cel mult +2), fiecare rea `level` (cel mult -3). */
  moralePositiveMax: 2,
  moraleNegativeMax: -3,
  /** Izolare: 2+ relații rele și niciuna bună în promoție → încă -2. */
  isolationMinNegative: 2,
  isolationPenalty: -2,
  /** Parteneri pe aceeași latură: prieteni / familie / cuplu +1, antipatie -2 (cel mult ±2 pe segment). */
  partnersGood: 1,
  partnersBad: -2,
  segmentMax: 2,
  /** Mentorat săptămânal (aceeași promoție): șansa `12% × factorul de vârstă` de +1 la abilitatea unde mentorul îl întrece cel mai mult. */
  mentorChance: 0.12,
  /** Un mentor trebuie să aibă cel puțin 30 de ani și experiență 60; protejatul cel mult 25 de ani. */
  mentorMinAge: 30,
  mentorMinExperience: 60,
  protegeMaxAge: 25,
  /** Evoluție săptămânală: o pereche nouă la întâmplare per promoție (10% șansă să devină prieteni sau să nu se placă),
   *  iar fiecare relație personală are 3% șansă să se schimbe cu 1 după moralul celor doi. */
  newPairChance: 0.1,
  driftChance: 0.03,
  goodMorale: 60,
  badMorale: 35,
  /** Cupluri noi: o prietenie de nivel 2+ între doi colegi de 20-45 de ani, fără alt cuplu, are 1% șansă pe săptămână să devină cuplu. */
  romanceChance: 0.01,
  romanceMinLevel: 2,
  romanceMinAge: 20,
  romanceMaxAge: 45,
  /** Rude noi: un absolvent are 10% șansă să fie ruda unui wrestler activ (îi ia numele de familie). */
  graduateFamilyChance: 0.1,
} as const;
/** Clauze de contract (după TEW IX). */
export const CLAUSES = {
  /** Cererea salarială se înmulțește cu factorul fiecărei clauze acordate (wrestlerul cere mai puțin în schimbul ei). */
  creativeControlFactor: 0.85,
  ironCladFactor: 0.9,
  /** Creative control: o înfrângere în fața unui adversar mai puțin popular (pe latura câștigătoare) costă 5 moral. */
  creativeControlMorale: -5,
  /** Prima de semnare se împarte pe lunile contractului și se adaugă la valoarea ofertei, cu 10% în plus (banii acum valorează mai mult). */
  signingBonusPremium: 1.1,
  /** AI: iron clad pentru wrestlerii cu popularitate de cel puțin 70; creative control pentru un Major Star. */
  aiIronCladPopularity: 70,
  /** AI: prima de semnare = 2 salarii lunare pentru wrestlerii cu popularitate de cel puțin 60 (salariul lunar scade cu cât valorează). */
  aiBonusPopularity: 60,
  aiBonusMonths: 2,
  /** Bonus pe victorii: în negociere, fiecare dolar pe victorie valorează 1.5 dolari pe lună (cam 1.5 victorii pe lună). */
  winBonusWinsPerMonth: 1.5,
  /** AI: bonus pe victorii de 3% din salariul lunar (rotunjit la $100) pentru wrestlerii cu popularitate de cel puțin 55; salariul scade cu cât valorează. */
  aiWinBonusPopularity: 55,
  aiWinBonusShare: 0.03,
  /** Travel: compania plătește drumul la fiecare apariție într-un show principal ($500, $2,000 în afara regiunii de bază); cererea ×0.95. */
  travelFactor: 0.95,
  travelCost: 500,
  travelAbroadCost: 2_000,
} as const;
/**
 * Merchandising pe niveluri (după TEW IX). Fiecare nivel înmulțește vânzările de la show-uri, are un cost săptămânal,
 * un prestigiu minim și (de la Standard) vânzări online săptămânale: `media popularității celor mai populari 5 × prestige × online`.
 * Factorii online sunt aleși ca fiecare nivel să aibă etapa lui: Standard la prestigiu ~45, Premium de la ~55, Global de la ~65.
 */
export const MERCH = {
  levels: [
    { name: 'None', showFactor: 0, weeklyCost: 0, minPrestige: 0, online: 0 },
    { name: 'Basic', showFactor: 1, weeklyCost: 0, minPrestige: 0, online: 0 },
    { name: 'Standard', showFactor: 1.6, weeklyCost: 90_000, minPrestige: 20, online: 30 },
    { name: 'Premium', showFactor: 2.3, weeklyCost: 240_000, minPrestige: 35, online: 60 },
    { name: 'Global', showFactor: 3, weeklyCost: 600_000, minPrestige: 60, online: 120 },
  ],
  defaultLevel: 1,
  topSellers: 5,
  /** Trecerea la un nivel mai mare costă `setupWeeks` săptămâni din costul lui; coborârea e gratuită. */
  setupWeeks: 2,
  /** AI-ul urcă doar dacă are de 3 ori costul de pornire. */
  aiMoneyCover: 3,
  /** Gimmick-ul contează la vânzări: 0.8 + rating / 250 (rating 0 → ×0.8, 50 → ×1, 100 → ×1.2). */
  gimmickBase: 0.8,
  gimmickDivisor: 250,
} as const;
/** Relațiile dintre companii (după TEW IX). Nivel -100..100. */
export const COMPANIES = {
  /** Etichetele: War <= -60, Hostile <= -20, Friendly >= 20, Alliance >= 60, altfel Neutral. */
  war: -60,
  hostile: -20,
  friendly: 20,
  alliance: 60,
  /** Relațiile de start (cheile cu id-uri sortate). */
  seed: {
    'p-apex-spectacle|p-crimson-harbor': -30,
    'p-crimson-harbor|p-undertow-pro': 30,
    'p-apex-spectacle|p-undertow-pro': -10,
  } as Record<string, number>,
  /** Război: un show concurent al dușmanului (aceeași zi și regiune) contează ca având prestigiu ×1.5. */
  warRivalFactor: 1.5,
  /** Împrumut: doar de la o companie Friendly sau mai bine (sau din familie, gratuit). Taxa = 2 salarii săptămânale, minim $5,000. */
  loanWeeks: 2,
  minLoanFee: 5_000,
  loanBonus: 3,          // Relația crește după un împrumut folosit
  poachPenalty: -10,     // Un wrestler semnat de la altă companie
  clashPenalty: -1,      // Show-uri în aceeași zi și regiune
  /** În fiecare săptămână, fiecare relație are 25% șansă să se apropie cu 1 de 0. */
  driftChance: 0.25,
  /** Jucătorul: un gest de bunăvoință costă $250,000 și aduce +10; declararea războiului coboară relația la -60. */
  goodwillCost: 250_000,
  goodwillGain: 10,
  /** AI: o promoție cu mai puțin de 6 wrestleri sănătoși împrumută de la cea mai prietenoasă companie AI (cel mult 2 pe săptămână). */
  aiLoanBelow: 6,
  aiLoansPerWeek: 2,
  /** AI: o relație <= -45 are 10% șansă pe săptămână să devină război (-70); una >= 45, alianță (70). */
  aiWarBelow: -45,
  aiAllianceAbove: 45,
  aiDiplomacyChance: 0.1,
  warLevel: -70,
  allianceLevel: 70,
  /** AI: o relație între -45 și 0 are 5% șansă pe săptămână de un gest de bunăvoință (+10) din partea unei companii AI cu cel puțin $2,500,000. */
  aiGoodwillChance: 0.05,
  aiGoodwillMinMoney: 2_500_000,
  /** Schimburi: AI-ul acceptă dacă relația e peste Hostile și valoarea primită >= valoarea dată × (1 - relație / 400); după schimb, +5. */
  tradeGain: 5,
  /** AI: două companii AI Friendly sau mai bine au 3% șansă pe săptămână să schimbe între ele doi wrestleri de valoare apropiată (cel mult 10 diferență). */
  aiTradeChance: 0.03,
  aiTradeMaxGap: 10,
} as const;

/** Assistant booker (după TEW IX): de la ce skill folosește storyline-urile (feud, titluri secundare, tag) și stilul promoției. */
export const ASSISTANT = {
  storylineSkill: 40,
  styleSkill: 70,
} as const;

/** Arhiva istoriei (Faza W1): ce se păstrează și cum se câștigă statutul de legendă. */
export const HISTORY = {
  showsKept: 20,
  crowdsKept: 10,
  matchesKept: 50,
  /** Scorul unui storyline: heat maxim × 0.4 + nota medie × 0.4 + segmente (cel mult 15) + blow-off 8 + titlu 5. */
  feudHeatWeight: 0.4,
  feudRatingWeight: 0.4,
  feudSegmentsCap: 15,
  feudBlowOffBonus: 8,
  feudTitleBonus: 5,
  /** Un storyline „mare” are scorul de cel puțin 60. */
  greatFeudScore: 60,
  /** Legende: 10 pe domnie + 0.5 pe săptămână de campion (titlurile secundare la jumătate), 3 pe meci de top, 10 pe storyline mare. */
  legendPerReign: 10,
  legendPerTitleWeek: 0.5,
  legendMinorTitleShare: 0.5,
  legendPerMatch: 3,
  legendPerFeud: 10,
  legendScore: 100,
  legendPopularity: 60,
  legendRespect: 10,
} as const;

/** Rivalități (Faza W2): cum se recunosc și ce aduce reluarea lor. */
export const RIVALRY = {
  /** Un meci între ei (cel mult 4 wrestleri pe meci) aduce `(nota - 50) / 10` puncte dacă nota e cel puțin 55; titlu +2; un angle bun (60+) +1; în feud ×1.5. */
  minRating: 55,
  titleBonus: 2,
  angleRating: 60,
  anglePoints: 1,
  feudMultiplier: 1.5,
  maxMatchWrestlers: 4,
  /** Recunoscută de la 20 de puncte și 4 meciuri. */
  recognizePoints: 20,
  recognizeMatches: 4,
  /** Reluarea: după cel puțin 26 de săptămâni fără feud între ei, heat de start `+ min(30, puncte / 2) × 0.5^reluări`. */
  revivalGap: 26,
  revivalHeatCap: 30,
  nostalgiaFade: 0.5,
  /** Așteptarea = media notelor de atunci; un meci peste ea +5 heat, unul cu 10 sub ea -5 heat. */
  metBonus: 5,
  missedPenalty: 5,
  missMargin: 10,
  /** Recunoașterea aduce respect (prietenie, nivel 1) dacă nu au o relație și niciunul nu are moral sub 40. */
  respectMorale: 40,
} as const;

/** Asistentul cu sugestii (Faza W3). */
export const SUGGESTIONS = {
  /** De la ce skill al assistant bookerului apar toate sugestiile (altfel doar titluri, contracte, PPV). */
  fullSkill: 40,
  max: 6,
  ppvDays: 7,
  titleIdleWeeks: 3,
  expiringWeeks: 4,
  expiringPopularity: 40,
  stalledShows: 2,
  hotMomentum: 75,
  recentShows: 3,
  unusedShown: 2,
  hideWeeks: 4,
} as const;

/** Echipa creativă și energia creativă (Faza W4). */
export const CREATIVE = {
  start: 100,
  inspiredAt: 80,
  inspiredBonus: 1,
  tiredBelow: 40,
  burntBelow: 20,
  maxPenalty: 4,
  /** Costul unui show: 8 + repetările din ultimele 4 săptămâni, cel mult 30. */
  windowWeeks: 4,
  baseCost: 8,
  repeatPairCost: 3,
  repeatAngleCost: 2,
  repeatStipCost: 2,
  maxCost: 30,
  /** Refacerea pe săptămână: 6 + calitatea scriitorilor / 8; fără scriitori 4. */
  regenBase: 6,
  regenDivisor: 8,
  regenWithoutWriters: 4,
} as const;

/** Propunerile wrestlerilor și încrederea (Faza W5). */
export const PITCHES = {
  /** Șansa pe săptămână ca un wrestler sănătos din roster, cu moral >= 35, să vină cu o idee. */
  chance: 0.04,
  hotChance: 0.03, // în plus cu momentum >= 60
  hotMomentum: 60,
  minMorale: 35,
  maxNewPerWeek: 2,
  maxOpen: 4,
  answerWeeks: 2,
  deliverWeeks: 4,
  /** Șansa la titlu: popularitatea cel puțin cea a campionului minus 5. */
  titleShotGap: 5,
  /** Turn: momentum sub 40 sau gimmick sub 45. */
  turnMomentum: 40,
  turnGimmick: 45,
  /** Stipulație: în feud activ cu heat >= 40. */
  stipulationHeat: 40,
  goodRating: 60,
  trust: { start: 50, done: 10, flopped: -3, declined: -4, expired: -2, broken: -8 },
  morale: { done: 5, declined: -3, broken: -4 },
  /** Negocieri: cererea × (1 - (încredere - 50) × 0.002), deci ±10%. */
  wagePerTrust: 0.002,
  /** Moral săptămânal: +1 de la încredere 75, -1 sub 25. */
  highTrust: 75,
  lowTrust: 25,
} as const;

/** Scouting (Faza W6): cât știe jucătorul despre wrestlerii din afara rosterului. */
export const SCOUTING = {
  /** Un wrestler cunoscut public: cunoaștere de bază = popularitate × 0.8. */
  fameFactor: 0.8,
  /** De la 90 valorile se văd exact; sub 20 nu se văd deloc; potențialul de la 60. */
  exactAt: 90,
  unknownBelow: 20,
  potentialAt: 60,
  /** Lățimea intervalului afișat = (100 - cunoaștere) × 0.4. */
  rangePerPoint: 0.4,
  /** Pe săptămână: o țintă urmărită primește 6 + skill / 8 de la cel mai bun scout (×1.5 în regiunea lui). */
  targetBase: 6,
  targetSkillDivisor: 8,
  homeBonus: 1.5,
  targetsPerScout: 3,
  /** Fiecare scout mai observă la întâmplare 3 wrestleri din regiunea lui, cu jumătate din câștig. */
  sweepCount: 3,
  /** Un talent ascuns: potențial >= 75, cel mult 25 de ani. */
  gemPotential: 75,
  gemAge: 25,
} as const;

/**
 * Cereri de plecare: un wrestler sănătos, sub contract, nefolosit în show-urile promoției săptămâni la rând
 * (`benchedWeeks`), cu moral scăzut, cere să plece. AI-ul îl lasă să plece fără compensație; jucătorul decide.
 */
export const RELEASE = {
  /** Câte săptămâni la rând pe bancă până când poate cere plecarea. */
  benchedWeeks: 6,
  /** Moralul sub care cere plecarea. */
  maxMorale: 35,
  /** O cerere ignorată de jucător: moral în minus pe fiecare săptămână în care rămâne pe bancă. */
  ignoredMorale: -2,
  /** Refuzul jucătorului: moral și încredere în minus; contorul de bancă pornește de la 0. */
  refuseMorale: -5,
  refuseTrust: -5,
  /**
   * Nu toți cer plecarea: odată îndeplinite condițiile, șansa pe săptămână depinde de personalitate.
   */
  askChance: { Professional: 0.25, Leader: 0.3, PrimaDonna: 0.6, Troublemaker: 0.5, Loyal: 0.08, MoneyDriven: 0.4 },
  /** Prima de moral: un salariu lunar; moral +10 (MoneyDriven +20, PrimaDonna +5). */
  bonusMonths: 1,
  bonusMorale: 10,
  /** Timpul liber: 3 săptămâni în care banca nu crește și lipsa din show-uri nu scade moralul; moral +8 și banca de la 0. */
  timeOffWeeks: 3,
  timeOffMorale: 8,
  /** O primă sau timp liber cel mult o dată la 8 săptămâni pentru același wrestler. */
  perkCooldownWeeks: 8,
  /** AI: plătește prima celor cu popularitate >= 40 (dacă are 6 salarii lunare în bani), dă timp liber celor >= 25, restul pleacă. */
  aiBonusMinPopularity: 40,
  aiTimeOffMinPopularity: 25,
  aiAffordMonths: 6,
  /** Un agent liber nesemnat quitFreeWeeks săptămâni la rând, cu popularitate sub quitMaxPopularity, se lasă de wrestling. */
  quitFreeWeeks: 52,
  quitMaxPopularity: 20,
} as const;

/** Tag team-uri noi la AI: fiecare promoție AI își ține cel puțin atâtea echipe active, ca titlurile tag să trăiască. */
export const TAG_TEAMS = {
  aiMinTeams: 2,
  /** Cel mult o echipă nouă pe săptămână și promoție. */
  aiPerWeek: 1,
  /** Partenerii trebuie să aibă aceeași aliniere și popularitate apropiată (cel mult atâta diferență). */
  maxPopularityGap: 20,
  /** Chimia de start a echipei noi. */
  startChemistry: 2,
} as const;
