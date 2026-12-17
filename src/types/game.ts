import type { Weekday } from './progression';
export type Alignment = 'Face' | 'Heel' | 'Tweener';
export type PushLevel = 'Main Event' | 'Upper Midcard' | 'Midcard' | 'Opener' | 'Jobber';
export type RoadAgentNote =
  | 'AllOut'
  | 'SlowBuild'
  | 'CallInRing'
  | 'Scripted'
  | 'CleanFinish'
  | 'DirtyFinish';

export const ALIGNMENTS: readonly Alignment[] = ['Face', 'Heel', 'Tweener'];
export const PUSH_LEVELS: readonly PushLevel[] = [
  'Main Event',
  'Upper Midcard',
  'Midcard',
  'Opener',
  'Jobber',
];
export const ROAD_AGENT_NOTES: readonly RoadAgentNote[] = [
  'AllOut',
  'SlowBuild',
  'CallInRing',
  'Scripted',
  'CleanFinish',
  'DirtyFinish',
];

export interface Wrestler {
  id: string;
  name: string;
  age: number;
  alignment: Alignment;
  push: PushLevel;

  // Atribute pe scară 0 - 100
  inRing: {
    brawling: number;
    technical: number;
    aerial: number;
    psychology: number; // Structurarea unui meci
    selling: number;    // Credibilitatea adversarului
    stamina: number;    // Rezistența la meciuri lungi
  };
  entertainment: {
    mic: number;
    charisma: number;
    starQuality: number; // Aura de star
  };

  popularity: number;   // 0 - 100
  momentum: number;     // 0 - 100
  fatigue: number;      // 0 - 100
  morale: number;       // 0 - 100
  wear: number;         // 0 - 100: uzura pe termen lung (crește riscul de accidentare, scade stamina efectivă)
  injury?: Injury;      // Lipsește = sănătos
  managerId?: string;   // Alt wrestler care îl însoțește la ring (Faza 10)
  gimmick: Gimmick;     // Faza 11
  personality?: Personality; // Faza 12; lipsește = se deduce din id (personalityOf)
  /** Faza 15: popularitatea pe regiuni; o regiune lipsă = `popularity`. `popularity` = media ponderată. */
  regionalPopularity?: Partial<Record<RegionId, number>>;
  retired?: boolean;    // Faza 18: s-a retras (nu mai poate fi semnat sau programat)
  benchedWeeks?: number; // Săptămâni la rând sănătos, sub contract, nefolosit în show-urile promoției (lipsă = 0)
  timeOffUntil?: number; // Timp liber dat de companie: ultima săptămână liberă (banca și moralul de bancă stau pe loc)
  freeWeeks?: number;   // Săptămâni la rând fără niciun contract (agent liber); lipsă = 0
  lastPerkWeek?: number; // Ultima săptămână în care a primit o primă sau timp liber (o dată la 8 săptămâni)
  /** Abilități extinse (după TEW IX); o valoare lipsă se deduce (`skillsOf`). */
  skills?: Partial<ExtraSkills>;
  /** Plafonul abilităților de ring (0-100) până la care pot crește prin învățare; lipsă = dedus (`potentialOf`). */
  potential?: number;
  /** Școala de antrenament care l-a format (absolvenții generați în joc). */
  trainedAt?: string;
}

/** Abilitățile extinse (0-100). */
/** Faza W7: pe ce se concentrează antrenamentul unui tânăr de la filială. */
export type DevFocus = 'brawling' | 'technical' | 'aerial' | 'psychology' | 'selling' | 'stamina' | 'mic' | 'basics' | 'experience';
export const DEV_FOCUSES: readonly DevFocus[] = ['brawling', 'technical', 'aerial', 'psychology', 'selling', 'stamina', 'mic', 'basics', 'experience'];
/** Faza W7: un punct câștigat din antrenament (sau din apariții, la experiență). */
export interface DevGain {
  week: number;
  attr: DevFocus;
}

export interface ExtraSkills {
  basics: number;      // Fundamentele: sub 40 meciul arată neglijent
  consistency: number; // Cât de rar are o seară proastă
  safety: number;      // Cât de rar își accidentează adversarii
  toughness: number;   // Rezistența la accidentări
  acting: number;      // Angle-uri dramatice (Interview, Turn)
  experience: number;  // Crește cu fiecare meci, nu scade
  respect: number;     // Respectul din vestiar
}
export const EXTRA_SKILLS: readonly (keyof ExtraSkills)[] = ['basics', 'consistency', 'safety', 'toughness', 'acting', 'experience', 'respect'];

/** Sălile în care se poate ține un show (Faza 16). */
export type VenueId = 'Hall' | 'Theater' | 'Arena' | 'Stadium';
export const VENUE_IDS: readonly VenueId[] = ['Hall', 'Theater', 'Arena', 'Stadium'];

/** Banii unui show (Faza 16). `Show.revenue` = tickets + merch + broadcast; costurile se plătesc la show. */
/** Show-ul concurent (Faza 19): altă promoție, în aceeași zi și regiune. */
export interface ShowRival {
  promotionId: string;
  prestige: number;
}

export interface ShowFinance {
  venueId: VenueId;
  ticketPrice: number;
  capacity: number;
  demand: number;      // Câți ar fi vrut să vină la prețul ales
  attendance: number;  // min(capacitate, cerere)
  tickets: number;
  merch: number;
  broadcast: number;
  broadcastSource?: BroadcastSource; // Faza 17
  ppvBuys?: number;                  // Faza 17: cumpărările PPV
  lostToRival?: number;              // Faza 19: spectatori pierduți în favoarea show-ului concurent
  production: number;
  venueRent: number;
}

/** O intrare în registrul financiar al jucătorului (Faza 16). Sumele negative sunt cheltuieli. */
export type LedgerCategory = 'Tickets' | 'Merchandise' | 'Broadcast' | 'Sponsors' | 'Production' | 'Venue' | 'Wages' | 'Developmental' | 'Training';
export const LEDGER_CATEGORIES: readonly LedgerCategory[] = ['Tickets', 'Merchandise', 'Broadcast', 'Sponsors', 'Production', 'Venue', 'Wages', 'Developmental', 'Training'];
export interface LedgerEntry {
  day: number;
  category: LedgerCategory;
  amount: number;
  label: string;
}

/** Regiunile lumii (Faza 15), pe continente. */
export type RegionId = 'NorthAmerica' | 'LatinAmerica' | 'Europe' | 'Asia' | 'Oceania';
export const REGION_IDS: readonly RegionId[] = ['NorthAmerica', 'LatinAmerica', 'Europe', 'Asia', 'Oceania'];

/** Personalitatea backstage (Faza 12). */
export type Personality = 'Professional' | 'Leader' | 'PrimaDonna' | 'Troublemaker' | 'Loyal' | 'MoneyDriven';
export const PERSONALITIES: readonly Personality[] = ['Professional', 'Leader', 'PrimaDonna', 'Troublemaker', 'Loyal', 'MoneyDriven'];

/** O accidentare: wrestlerul nu poate fi programat până se vindecă. */
export interface Injury {
  weeksLeft: number;  // Săptămâni rămase (scade la fiecare final de săptămână; la 0 revine)
  weeks: number;      // Durata totală
  sinceWeek: number;  // Săptămâna în care s-a accidentat
}

/** Stipulația unui meci: alte abilități contează mai mult, iar riscul de accidentare crește. */
export type Stipulation = 'Cage' | 'Ladder' | 'NoDQ' | 'Hardcore' | 'SubmissionMatch';
export const STIPULATIONS: readonly Stipulation[] = ['Cage', 'Ladder', 'NoDQ', 'Hardcore', 'SubmissionMatch'];

/** Obiectivul dat de booker unui meci (Faza 9): schimbă nota, oboseala și momentum-ul. */
export type MatchAim = 'StealTheShow' | 'Protect' | 'Story' | 'ShortAndSweet';
export const MATCH_AIMS: readonly MatchAim[] = ['StealTheShow', 'Protect', 'Story', 'ShortAndSweet'];

/**
 * Tipul unui angle (Faza 10). Fiecare tip are propriile skill-uri; Brawl, Attack și Challenge au un câștigător
 * (cine iese deasupra), Challenge pornește un feud, Turn schimbă alinierea unui wrestler.
 */
export type AngleType = 'Promo' | 'Interview' | 'Brawl' | 'Attack' | 'Challenge' | 'Turn';
export const ANGLE_TYPES: readonly AngleType[] = ['Promo', 'Interview', 'Brawl', 'Attack', 'Challenge', 'Turn'];

export interface Promotion {
  id: string;
  name: string;
  money: number;
  prestige: number;     // 0 - 100
  // Suma ponderilor trebuie să fie 1.0
  product: {
    inRingWeight: number;     // ex: 0.7 (stil workrate)
    popularityWeight: number; // ex: 0.3 (stil sports entertainment)
  };
  schedule?: ShowSchedule; // Faza 14; lipsește = programul implicit (DEFAULT_SCHEDULE)
  region?: RegionId;       // Faza 15: regiunea de bază (TV, house shows, AI); lipsește = NorthAmerica
  mediaDeals?: MediaDeal[]; // Faza 17: contractele cu parteneri media (TV, streaming, PPV)
  sponsors?: Sponsorship[]; // Faza 17
  bookingStyle?: BookingStyle; // Faza 19: stilul de booking al AI-ului (lipsă = dedus din product)
  parentId?: string;
  /** Nivelul de merchandising 0-4 (None, Basic, Standard, Premium, Global); lipsă = 1 (Basic). */
  lastPrestigeGain?: number; // Săptămâna ultimei creșteri de prestigiu (cel mult una la 4 săptămâni)
  merchLevel?: number; // Developmental: filiala unei alte promoții (fără bani proprii, rosterul îl gestionează mama)
}

/** Stilul de booking al unei promoții AI (Faza 19): meciuri bune, povești sau staruri. */
export type BookingStyle = 'Workrate' | 'Story' | 'Stars';
export const BOOKING_STYLES: readonly BookingStyle[] = ['Workrate', 'Story', 'Stars'];

/** Tipul unui partener media (Faza 17): canal TV, platformă de streaming sau distribuitor de PPV. */
export type MediaType = 'TV' | 'Streaming' | 'PPV';
export const MEDIA_TYPES: readonly MediaType[] = ['TV', 'Streaming', 'PPV'];

/** Partenerii media (Faza 17), fictivi; fiecare e prezent în anumite regiuni (`MEDIA_PARTNERS` în `balance.ts`). */
export type MediaPartnerId =
  | 'StreamVault'
  | 'PlayWave'
  | 'KaijuPlus'
  | 'Vortex'
  | 'Summit'
  | 'Continental'
  | 'PacificNine'
  | 'Metro'
  | 'GlobeCast'
  | 'SkyBox'
  | 'RingsideDirect';
export const MEDIA_PARTNER_IDS: readonly MediaPartnerId[] = [
  'StreamVault',
  'PlayWave',
  'KaijuPlus',
  'Vortex',
  'Summit',
  'Continental',
  'PacificNine',
  'Metro',
  'GlobeCast',
  'SkyBox',
  'RingsideDirect',
];

/** Duratele posibile ale unui contract media, în luni. */
export const DEAL_MONTHS = [1, 3, 6, 12, 24, 36, 48, 60] as const;
export type DealMonths = (typeof DEAL_MONTHS)[number];

/**
 * Un contract media negociat pe regiuni. TV și streaming plătesc `fee` la fiecare show TV; PPV plătește `fee` pe
 * cumpărare la fiecare PPV. Un show TV sub `minRating` e un avertisment (doar TV și streaming).
 */
export interface MediaDeal {
  id: string;
  partnerId: MediaPartnerId;
  regions: RegionId[];
  months: DealMonths;
  fee: number;
  minRating: number;
  startWeek: number;
  endWeek: number;   // Ultima săptămână acoperită
  strikes: number;   // La MEDIA.maxStrikes partenerul rupe contractul
}
/** Sponsorii (Faza 17), fictivi. Un sponsor plătește o singură promoție odată. */
export type SponsorId = 'Ironclad' | 'Redline' | 'PeakProtein' | 'Nimbus';
export const SPONSOR_IDS: readonly SponsorId[] = ['Ironclad', 'Redline', 'PeakProtein', 'Nimbus'];
export interface Sponsorship {
  sponsorId: SponsorId;
  weeklyPay: number;
  endWeek: number;
}

/** De unde vin banii de difuzare ai unui show (Faza 17). */
export type BroadcastSource = 'Deals' | 'Own' | 'None'; // Contracte media / streaming propriu / nimic

/** Tipul unui show (Faza 14). */
export type ShowType = 'TV' | 'PPV' | 'House';
export const SHOW_TYPES: readonly ShowType[] = ['TV', 'PPV', 'House'];

/**
 * Programul unei promoții (Faza 14): 1-3 show-uri TV pe săptămână (`tvDays`), plus PPV-urile programate
 * la date alese (`ppvs`; un PPV dintr-o zi TV ține locul show-ului TV din ziua aceea). `houseShows` = un
 * house show rulat automat la final de săptămână.
 */
export interface ShowSchedule {
  tvDays: Weekday[];
  houseShows: boolean;
  ppvs?: PpvEvent[];
}

/** Un PPV programat la o dată reală (`YYYY-MM-DD`). */
export interface PpvEvent {
  id: string;
  name: string;
  date: string;
  region?: RegionId; // Faza 15; lipsește = regiunea promoției
}

export interface Contract {
  id: string;
  wrestlerId: string;
  promotionId: string;
  type: 'Exclusive' | 'PayPerAppearance';
  wagePerMonth: number;
  expiresWeek: number;
  clauses?: ContractClauses; // Clauzele negociate (după TEW IX); lipsă = niciuna
}

/** Clauze de contract: creative control, iron clad (nu poate fi concediat ieftin), prima de semnare. */
export interface ContractClauses {
  creativeControl?: boolean; // Refuză să piardă în fața celor mai puțin populari: altfel -5 moral
  ironClad?: boolean;        // Concedierea costă tot salariul rămas
  signingBonus?: number;     // Plătită o dată, la semnare
  winBonus?: number;         // Plătit la final de săptămână pentru fiecare victorie în show-urile promoției
  travel?: boolean;          // Compania plătește drumul la fiecare apariție într-un show principal
}

export interface Chemistry {
  wrestlerAId: string;
  wrestlerBId: string;
  type: 'Opponent' | 'TagTeam';
  modifier: number; // între -10 și +10
}

/** Nivelul unui titlu (Faza 13). */
export type TitleTier = 'World' | 'Secondary' | 'Midcard' | 'Tag';
export const TITLE_TIERS: readonly TitleTier[] = ['World', 'Secondary', 'Midcard', 'Tag'];

export interface TitleReign {
  holderIds: string[]; // Campionul (sau echipa campioană la un titlu Tag)
  wonWeek: number;     // Săptămâna absolută; 0 = campion de dinainte de începutul jocului
  lostWeek?: number;   // Lipsește cât timp domnia e în curs
  defenses: number;    // Apărări reușite
}

export interface Title {
  id: string;
  name: string;
  promotionId: string;
  prestige: number;    // 0 - 100
  tier: TitleTier;     // Faza 13
  holderIds: string[]; // Gol = titlu vacant; doi wrestleri la un titlu Tag
  lastDefendedWeek?: number; // Ultima săptămână în care a fost pus în joc (activitate)
  history: TitleReign[]; // Cronologic; ultima domnie fără lostWeek = campionul curent
}

export interface Feud {
  id: string;
  promotionId: string;
  wrestlerIds: [string, string];
  heat: number;         // 0 - 100
  startedWeek: number;  // Săptămâna absolută
  endedWeek?: number;   // Lipsește cât timp feud-ul e activ
  allies?: [string[], string[]]; // Storyline (Faza 11): aliații fiecărui rival (cel mult 2 de fiecare parte)
  peakHeat?: number;    // Faza W1: cel mai mare heat atins (lipsă = heat-ul curent)
  expectation?: number; // Faza W2: reluarea unei rivalități; nota pe care o așteaptă publicul de la meciurile rivalilor
}

/** Etapa unui storyline, derivată din heat (Faza 11). */
export type FeudStage = 'Build' | 'Rising' | 'Climax';

/** O echipă de tag team cu nume, la o promoție. Activă cât timp ambii membri au contract cu promoția. */
export interface TagTeam {
  id: string;
  name: string;
  promotionId: string;
  wrestlerIds: [string, string];
  experience?: number; // 0 - 100 (Faza 11): crește cu fiecare meci împreună; lipsă = 0
}

/** Gimmick-ul unui wrestler (Faza 11): cât de bine funcționează personajul. */
export interface Gimmick {
  name: string;
  rating: number;     // 0 - 100; 50 = neutru
  sinceWeek: number;  // Săptămâna din care îl folosește (0 = dinainte de Week 1)
}

/** O facțiune (Faza 11): 2-5 wrestleri de la aceeași promoție. */
export interface Stable {
  id: string;
  name: string;
  promotionId: string;
  memberIds: string[];
}

/** Cum se termină un meci. DQ și count-out: titlul nu își schimbă deținătorul. */
export type MatchFinish = 'Pinfall' | 'Submission' | 'DQ' | 'CountOut';
export const MATCH_FINISHES: readonly MatchFinish[] = ['Pinfall', 'Submission', 'DQ', 'CountOut'];

/** Tipul unui meci, derivat din laturi (`matchTypeOf`). */
export type MatchType =
  | 'Singles'
  | 'TripleThreat'
  | 'FatalFourWay'
  | 'MultiMan'
  | 'Tag'
  | 'SixManTag'
  | 'MultiTeamTag'
  | 'Handicap';

export interface Segment {
  id: string;
  type: 'Match' | 'Angle';
  participantIds: string[];
  /**
   * Doar pentru meciuri: laturile (fiecare = un wrestler sau o echipă de 2-3).
   * `participantIds` = laturile concatenate; `winnerId` = cel care câștigă căderea, toată latura lui câștigă.
   * Lipsește = fiecare participant e propria latură (singles sau free-for-all).
   */
  sides?: string[][];
  finish?: MatchFinish; // Doar pentru meciuri; lipsește = Pinfall
  stipulation?: Stipulation; // Doar pentru meciuri; lipsește = meci normal
  aim?: MatchAim; // Doar pentru meciuri; lipsește = fără obiectiv
  runInId?: string; // Doar pentru meciuri: un wrestler din afara meciului intervine (final murdar)
  angleType?: AngleType; // Doar pentru angle-uri; lipsește = Promo
  angleWinnerId?: string; // Brawl / Attack / Challenge: cine iese deasupra (participant)
  turnId?: string; // Turn: wrestlerul care își schimbă alinierea (participant)
  blowOff?: boolean; // Doar la meciuri între rivalii unui feud: meciul care încheie storyline-ul
  crowdHeat?: number; // Entuziasmul publicului după segment (0-100, calculat la Run Show)
  winnerId?: string;
  titleId?: string;  // Doar pentru meciuri: titlul pus în joc
  durationMinutes: number;
  roadAgentNotes: RoadAgentNote[];
  rating?: number;   // 0 - 100 (calculat la Run Show)
  notes?: string[];  // Feedback text pentru jucător
}

export interface Show {
  id: string;
  name: string;
  week: number;
  promotionId: string;
  segments: Segment[]; // Ultimul segment este Main Event, penultimul Co-Main Event
  type?: ShowType;      // Faza 14; lipsește = TV
  day?: number;         // Faza 14: ziua absolută în care a rulat (lipsă = salvare veche: orice zi din săptămână)
  region?: RegionId;    // Faza 15: unde are loc; lipsește = regiunea promoției
  venueId?: VenueId;    // Faza 16: sala aleasă (lipsă = aleasă automat)
  ticketPrice?: number; // Faza 16: prețul biletului (lipsă = prețul de referință)
  finance?: ShowFinance; // Faza 16: detaliile financiare (după Run Show)
  rival?: ShowRival;     // Faza 19: show-ul concurent din aceeași zi și regiune
  crew?: ShowCrew;       // Personalul: cine a lucrat la show și efectul comentariului
  overallRating?: number;
  revenue?: number;
  expenses?: number;
}

/** Personalul (după TEW IX): arbitri, comentatori și road agents. */
export type StaffRole = 'Referee' | 'PlayByPlay' | 'Colour' | 'RoadAgent' | 'Booker' | 'Writer' | 'Scout' | 'Trainer';
export const STAFF_ROLES: readonly StaffRole[] = ['Referee', 'PlayByPlay', 'Colour', 'RoadAgent', 'Booker', 'Writer', 'Scout', 'Trainer'];

export interface StaffMember {
  id: string;
  name: string;
  age: number;
  role: StaffRole;
  skill: number;          // 0-100: arbitraj, comentariu sau (road agent) psychology + experiență
  respect: number;        // 0-100: la road agents, ascultă wrestlerii de el
  promotionId?: string;   // Lipsă = liber
  wagePerMonth?: number;  // Doar cu promotionId; contract fără expirare (ca „ongoing” din TEW)
  region?: RegionId;      // Faza W6: regiunea pe care o cunoaște un scout (lipsă = regiunea promoției)
}

/** Echipa unui show, salvată pe show (id-uri) plus efectul comentariului asupra notei. */
export interface ShowCrew {
  refereeId?: string;
  roadAgentId?: string;
  playByPlayId?: string;
  colourId?: string;
  commentary: number;     // Puncte adăugate notei show-ului (negativ = penalizare)
}

/** Mărimea companiei (după TEW IX), derivată din prestigiu. */
export type CompanySize = 'Insignificant' | 'Tiny' | 'Small' | 'Medium' | 'Big' | 'Huge' | 'Titanic';
export const COMPANY_SIZES: readonly CompanySize[] = ['Insignificant', 'Tiny', 'Small', 'Medium', 'Big', 'Huge', 'Titanic'];

/** Percepția unui wrestler față de o companie (după TEW IX): popularitatea lui comparată cu prestigiul ei. */
export type Perception = 'MajorStar' | 'Star' | 'WellKnown' | 'Recognisable' | 'Unknown';

/** Școală de antrenament (după TEW IX). */
export type SchoolKind = 'School' | 'Dojo';
export interface TrainingSchool {
  id: string;
  name: string;
  region: RegionId;
  kind: SchoolKind;        // School = independentă; Dojo = a unei promoții (`ownerId`)
  facility: number;        // 1-6: câți absolvenți pe an (facility × 2)
  training: number;        // 1-5: calitatea absolvenților
  ownerId?: string;        // Dojo: promoția care o deține și plătește tot
  affiliateIds?: string[]; // School: promoțiile afiliate (plătesc 25% și au drept de prim refuz)
  /** Anul calendaristic al ultimei promoții de absolvenți. */
  lastGraduationYear?: number;
}

/**
 * Relațiile dintre wrestleri (după TEW IX):
 * - Family: rude (static);
 * - Personal: nivel -3..3 (Hatred, Hostility, Strong Dislike / Friendship, Deep Friendship, Like Family), fără 0;
 * - Romance: un cuplu;
 * - Mentor: `aId` e mentorul, `bId` protejatul (un protejat are un singur mentor).
 */
export type RelationshipType = 'Family' | 'Personal' | 'Romance' | 'Mentor';
export const RELATIONSHIP_TYPES: readonly RelationshipType[] = ['Family', 'Personal', 'Romance', 'Mentor'];
export interface Relationship {
  aId: string;
  bId: string;
  type: RelationshipType;
  level?: number; // Doar la Personal: -3..3, fără 0
}

/** Un wrestler împrumutat de jucător de la altă promoție pentru show-urile unei săptămâni (după TEW IX). */
export interface TalentLoan {
  wrestlerId: string;
  fromPromotionId: string;
  week: number;
  fee: number;
  /** Cine a împrumutat (lipsă = jucătorul). */
  borrowerId?: string;
}
