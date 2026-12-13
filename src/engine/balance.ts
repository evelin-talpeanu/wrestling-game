/**
 * Constantele de balans ale simulării, într-un singur loc (formulele din CLAUDE.md §6 și deciziile din §8).
 * Motoarele le importă de aici și le re-exportă pentru compatibilitate. Fișierul nu importă nimic din engine,
 * ca un pachet de mod să-l poată suprascrie mai târziu.
 */
import type { ContractLength, ContractType } from '@/types/contract';
import type { PushLevel } from '@/types/game';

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
  /** Cererea lunară de bază: base + popularity*30 + starQuality*8 + momentum*5, apoi multiplicatori. */
  base: 200,
  popularityRate: 30,
  starQualityRate: 8,
  momentumRate: 5,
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
  /** Fiecare punct de prestigiu peste 50 scade cererea cu 0.3% (și invers). */
  prestigePerPoint: 0.003,
  lowMorale: 40,
  lowMoraleMultiplier: 1.15,
  highMorale: 80,
  highMoraleMultiplier: 0.95,
  roundTo: 50,
  minWage: 300,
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
