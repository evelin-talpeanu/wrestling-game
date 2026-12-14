import { warRival } from './companyEngine';
import { crewOf } from './staffEngine';
import type {
  Chemistry,
  Contract,
  Feud,
  Promotion,
  PushLevel,
  Segment,
  Show,
  ShowType,
  Stable,
  TagTeam,
  Title,
  StaffMember,
  Wrestler,
  Relationship,
  TalentLoan,
} from '@/types/game';
import type { ShowPipelineOutcome } from '@/types/progression';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { DAYS_PER_WEEK, firstDayOfWeek, formatShortDay, scheduleOf, showTypeOfWeek } from './calendar';
import { aiOffer, signContract, weeksRemaining } from './contractEngine';
import { homeRegion } from './regionEngine';
import { aiShowDay, bookingStyleOf, plannedAiShows, rivalShow, type ScheduledShow, showNews, styleAiCard } from './worldEngine';
import { activeFeudOf, createFeud, endFeud, isActive, weeklyFeudDecay } from './feudEngine';
import { injuryNews } from './injuryEngine';
import { calculateWeeklyPayroll } from './progressionEngine';
import { playShow } from './showPipeline';
import { activeTagTeams, TAG_TEAM_SIZE } from './tagTeamEngine';
import { byTier, isVacant, vacateTitles } from './titleEngine';
import { AI, DEVELOPMENT } from './balance';

export { AI } from './balance';

const PUSH_RANK: Record<PushLevel, number> = {
  'Main Event': 5,
  'Upper Midcard': 4,
  Midcard: 3,
  Opener: 2,
  Jobber: 1,
};

/** Ordinea în care AI-ul își folosește rosterul: push, apoi popularitate. */
export function aiRosterOrder(roster: readonly Wrestler[]): Wrestler[] {
  return roster.toSorted((a, b) => PUSH_RANK[b.push] - PUSH_RANK[a.push] || b.popularity - a.popularity);
}

/**
 * Câștigătorul unui meci AI: șansă proporțională cu popularity + momentum.
 * Într-un meci pentru titlu, scorul campionului (`championId`) se înmulțește cu `championEdge`.
 */
export function pickAiWinner(a: Wrestler, b: Wrestler, rng: Rng = Math.random, championId?: string): string {
  const edge = (w: Wrestler) => (w.id === championId ? AI.championEdge : 1);
  const scoreA = (a.popularity + a.momentum) * edge(a);
  const scoreB = (b.popularity + b.momentum) * edge(b);
  const total = scoreA + scoreB;
  if (total === 0) return a.id;
  return rng() < scoreA / total ? a.id : b.id;
}

/**
 * Câștigătorul unui meci tag AI: șansa echipei e proporțională cu suma `popularity + momentum`.
 * Pinul îl face membrul cel mai popular al echipei câștigătoare.
 */
export function pickAiTagWinner(teamA: readonly Wrestler[], teamB: readonly Wrestler[], rng: Rng = Math.random): string | undefined {
  const score = (team: readonly Wrestler[]) => team.reduce((sum, w) => sum + w.popularity + w.momentum, 0);
  const total = score(teamA) + score(teamB);
  const winners = total === 0 || rng() < score(teamA) / total ? teamA : teamB;
  return winners.toSorted((a, b) => b.popularity - a.popularity)[0]?.id;
}

/** Ce știe AI-ul despre poveștile promoției când face cardul. */
export interface AiStorylines {
  /** Titlul principal al promoției (cel mai prestigios), dacă are unul. */
  title?: Title;
  /** Titlul secundar (al doilea ca prestigiu), dacă are unul. */
  secondaryTitle?: Title;
  /** Feud-ul activ al promoției, dacă are unul. */
  feud?: Feud;
  /** Titlul tag al promoției (Faza 13): apărat când echipa campioană luptă în meciul tag. */
  tagTitle?: Title;
  /** Echipele active ale promoției (ambii membri cu contract). */
  tagTeams?: readonly TagTeam[];
}

/**
 * Cardul unei promoții AI (ultimul segment = Main Event). Rosterul odihnit (oboseală `<= maxFatigue`)
 * se ordonează după push, apoi popularitate:
 * - feud: dacă rivalii nu pot lupta amândoi (unul e obosit), sunt rezervați pentru angle, ca feud-ul
 *   să apară în fiecare săptămână;
 * - Main Event: dacă există titlu și campionul e disponibil, campionul vs rivalul lui din feud (dacă e
 *   disponibil) sau primul din ordine; titlu vacant → primii 2, pentru titlu; altfel primii 2, fără titlu;
 * - cele două meciuri din mijloc (Co-Main, apoi Undercard) se ocupă în ordinea:
 *   1. rivalii feud-ului, dacă pot lupta și nu sunt deja în Main Event;
 *   2. titlul secundar: campionul secundar (dacă e disponibil) vs primul wrestler liber care nu e Main Event
 *      (sau oricine, dacă nu există); titlu secundar vacant → primii 2 liberi care nu sunt Main Event;
 *   3. meci tag: prima echipă cu ambii membri disponibili, contra altei echipe disponibile
 *      sau a următorilor 2 din ordine;
 *   4. următoarea pereche din ordine;
 * - angle: rivalii rezervați; altfel cel mai bun vorbitor care nu e într-un meci (oboseala nu contează).
 * Segmentele pentru care nu sunt destui wrestleri se omit.
 */
export function bookAiCard(
  roster: readonly Wrestler[],
  idPrefix: string,
  rng: Rng = Math.random,
  storylines: AiStorylines = {},
): Segment[] {
  const { title, secondaryTitle, feud, tagTitle } = storylines;
  // Echipa campioană (dacă există) e prima aleasă pentru meciul tag, ca titlul tag să fie apărat.
  const tagTeams = (storylines.tagTeams ?? []).toSorted(
    (a, b) => Number(isTeamOf(b, tagTitle)) - Number(isTeamOf(a, tagTitle)),
  );
  const available = aiRosterOrder(roster.filter((w) => w.fatigue <= AI.maxFatigue));
  const byId = new Map(roster.map((w) => [w.id, w]));
  const used = new Set<string>();
  const isFree = (w: Wrestler | undefined): w is Wrestler => w !== undefined && !used.has(w.id) && available.includes(w);
  // Membrii echipelor luptă de preferință împreună (ca oboseala lor să rămână sincronizată): în singles
  // sunt aleși doar dacă nu mai e nimeni altcineva liber.
  const teamMembers = new Set(tagTeams.flatMap((t) => t.wrestlerIds));
  const partnerOf = new Map(tagTeams.flatMap((t) => [[t.wrestlerIds[0], t.wrestlerIds[1]], [t.wrestlerIds[1], t.wrestlerIds[0]]]));
  /**
   * Primul wrestler odihnit și nefolosit, altul decât `except` și decât partenerul lui de echipă
   * (partenerii nu se bat între ei); membrii echipelor la urmă.
   */
  const next = (except?: Wrestler) => {
    const partner = except ? partnerOf.get(except.id) : undefined;
    const free = available.filter((w) => !used.has(w.id) && w !== except && w.id !== partner);
    return free.find((w) => !teamMembers.has(w.id)) ?? free[0];
  };
  /** Ca `next`, dar preferă wrestlerii care nu sunt Main Event (pentru titlul secundar). */
  const nextMidcard = (except?: Wrestler) =>
    available.find((w) => !used.has(w.id) && w !== except && !teamMembers.has(w.id) && w.push !== 'Main Event') ??
    next(except);
  /** Următoarea pereche din ordine. */
  const pair = (pick = next): [Wrestler | undefined, Wrestler | undefined] => {
    const a = pick();
    return [a, a ? pick(a) : undefined];
  };
  const holderOf = (titleId: string | undefined) =>
    titleId === undefined ? undefined : [title, secondaryTitle].find((t) => t?.id === titleId)?.holderIds[0];

  const match = (a: Wrestler | undefined, b: Wrestler | undefined, minutes: number, key: string, titleId?: string): Segment[] => {
    if (!a || !b) return [];
    used.add(a.id);
    used.add(b.id);
    const segment: Segment = {
      id: `${idPrefix}-${key}`,
      type: 'Match',
      participantIds: [a.id, b.id],
      winnerId: pickAiWinner(a, b, rng, holderOf(titleId)),
      durationMinutes: minutes,
      roadAgentNotes: ['CleanFinish'],
    };
    if (titleId !== undefined) segment.titleId = titleId;
    return [segment];
  };

  // Feud: dacă rivalii nu pot lupta amândoi (unul e obosit), îi rezervăm pentru angle,
  // ca feud-ul să apară în fiecare săptămână.
  const [fa, fb] = (feud?.wrestlerIds ?? []).map((id) => byId.get(id));
  const promoPair = fa && fb && !(isFree(fa) && isFree(fb)) ? ([fa.id, fb.id] as const) : undefined;
  if (promoPair) promoPair.forEach((id) => used.add(id));

  // Main Event
  let main: Segment[];
  const championId = title?.holderIds[0];
  const champion = championId !== undefined ? byId.get(championId) : undefined;
  if (title && champion && isFree(champion)) {
    const rivalId = feud?.wrestlerIds.includes(champion.id)
      ? feud.wrestlerIds.find((id) => id !== champion.id)
      : undefined;
    const rival = rivalId !== undefined ? byId.get(rivalId) : undefined;
    const challenger = isFree(rival) ? rival : next(champion);
    main = match(champion, challenger, AI.durations.mainEvent, 'main', title.id);
  } else {
    // Titlu vacant: primii 2 se bat pentru el. Campion obosit: Main Event fără titlu.
    const vacant = title !== undefined && isVacant(title);
    main = match(...pair(), AI.durations.mainEvent, 'main', vacant ? title.id : undefined);
  }

  // Meciurile din mijloc: Co-Main, apoi Undercard.
  const slots = [
    { key: 'comain', minutes: AI.durations.coMainEvent },
    { key: 'undercard', minutes: AI.durations.undercard },
  ] as const;
  const middle: Segment[] = [];
  const book = (a: Wrestler | undefined, b: Wrestler | undefined, titleId?: string) => {
    const slot = slots[middle.length];
    if (slot) middle.push(...match(a, b, slot.minutes, slot.key, titleId));
  };

  // 1. Rivalii feud-ului, dacă pot lupta și nu sunt deja în Main Event.
  if (isFree(fa) && isFree(fb)) book(fa, fb);

  // 2. Titlul secundar.
  if (secondaryTitle) {
    const holderId = secondaryTitle.holderIds[0];
    const holder = holderId !== undefined ? byId.get(holderId) : undefined;
    if (holder && isFree(holder)) book(holder, nextMidcard(holder), secondaryTitle.id);
    else if (isVacant(secondaryTitle)) book(...pair(nextMidcard), secondaryTitle.id);
  }

  // 3. Meci tag.
  const freeTeam = (except?: TagTeam) =>
    tagTeams
      .filter((t) => t !== except)
      .map((t) => t.wrestlerIds.map((id) => byId.get(id)))
      .find((members): members is Wrestler[] => members.every((w) => isFree(w)));
  const inMatches = [...main, ...middle].reduce((n, s) => n + s.participantIds.length, 0);
  const teamA = inMatches + TAG_TEAM_SIZE * 2 <= AI.maxMatchWrestlers ? freeTeam() : undefined;
  const slot = slots[middle.length];
  if (teamA && slot) {
    const teamAEntity = tagTeams.find((t) => t.wrestlerIds.every((id) => teamA.some((w) => w.id === id)));
    teamA.forEach((w) => used.add(w.id));
    const teamB = freeTeam(teamAEntity) ?? (() => {
      const [a, b] = pair();
      return a && b ? [a, b] : undefined;
    })();
    if (teamB) {
      teamB.forEach((w) => used.add(w.id));
      const winnerId = pickAiTagWinner(teamA, teamB, rng);
      const segment: Segment = {
        id: `${idPrefix}-${slot.key}`,
        type: 'Match',
        participantIds: [...teamA, ...teamB].map((w) => w.id),
        sides: [teamA.map((w) => w.id), teamB.map((w) => w.id)],
        durationMinutes: slot.minutes,
        roadAgentNotes: ['CleanFinish'],
      };
      if (winnerId !== undefined) segment.winnerId = winnerId;
      // Titlul tag: în joc dacă una dintre echipe e campioană, sau dacă titlul e vacant.
      const sides = [teamA.map((w) => w.id), teamB.map((w) => w.id)];
      if (tagTitle && (isVacant(tagTitle) || sides.some((s) => s.every((id) => tagTitle.holderIds.includes(id))))) {
        segment.titleId = tagTitle.id;
      }
      middle.push(segment);
    } else {
      teamA.forEach((w) => used.delete(w.id));
    }
  }

  // 4. Restul, în ordine (fără să treacă de `maxMatchWrestlers`).
  const matchWrestlers = () => [...main, ...middle].reduce((n, s) => n + s.participantIds.length, 0);
  while (middle.length < slots.length && matchWrestlers() + 2 <= AI.maxMatchWrestlers) {
    const before = middle.length;
    book(...pair());
    if (middle.length === before) break;
  }
  const [coMain, undercard] = middle;

  // Angle: rivalii rezervați; altfel cel mai bun vorbitor care nu e într-un meci.
  const speaker = aiRosterOrder(roster)
    .filter((w) => !used.has(w.id))
    .toSorted((a, b) => b.entertainment.mic - a.entertainment.mic)[0];
  const angleIds = promoPair ? [...promoPair] : speaker ? [speaker.id] : undefined;
  const angle: Segment[] = angleIds
    ? [
        {
          id: `${idPrefix}-angle`,
          type: 'Angle',
          participantIds: angleIds,
          durationMinutes: AI.durations.angle,
          roadAgentNotes: [],
        },
      ]
    : [];

  return [...(undercard ? [undercard] : []), ...angle, ...(coMain ? [coMain] : []), ...main];
}

/**
 * Feud-urile unei promoții AI după show-ul săptămânii:
 * - feud-ul activ de cel puțin `feudMaxWeeks` săptămâni se încheie;
 * - dacă promoția nu mai are un feud activ, pornește unul nou: primul din ordinea rosterului
 *   (campionul, dacă există) contra celui mai bine plasat wrestler cu care n-a mai avut un feud la această promoție;
 *   dacă a avut cu toți, contra următorului din ordine.
 */
export function updateAiFeuds(
  feuds: readonly Feud[],
  promotionId: string,
  roster: readonly Wrestler[],
  title: Title | undefined,
  week: number,
): Feud[] {
  let next: Feud[] = feuds.map((f) =>
    f.promotionId === promotionId && isActive(f) && week - f.startedWeek >= AI.feudMaxWeeks ? endFeud(f, week) : f,
  );
  if (next.some((f) => f.promotionId === promotionId && isActive(f))) return next;

  const ordered = aiRosterOrder(roster).filter((w) => !activeFeudOf(w.id, next));
  const champion = ordered.find((w) => title?.holderIds.includes(w.id));
  const lead = champion ?? ordered[0];
  if (!lead) return next;
  const others = ordered.filter((w) => w.id !== lead.id);
  const feudedWith = new Set(
    next
      .filter((f) => f.promotionId === promotionId && f.wrestlerIds.includes(lead.id))
      .flatMap((f) => f.wrestlerIds),
  );
  const rival = others.find((w) => !feudedWith.has(w.id)) ?? others[0];
  if (!rival) return next;
  next = [...next, createFeud(`${promotionId}-feud-w${week}`, promotionId, [lead.id, rival.id], week)];
  return next;
}

/** Numele scurt al show-ului AI: inițialele promoției + săptămâna. */
export function aiShowName(promotion: Promotion, week: number, type: ShowType = 'TV'): string {
  const initials = promotion.name
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .toUpperCase();
  // Show-urile AI rulează la final de săptămână: numele poartă data duminicii.
  const date = formatShortDay(firstDayOfWeek(week) + DAYS_PER_WEEK - 1);
  return type === 'PPV' ? `${initials} Showdown · ${date}` : `${initials} · ${date}`;
}

export interface AiWeekInput {
  week: number;
  playerPromotionId: string;
  promotions: readonly Promotion[];
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  chemistry: readonly Chemistry[];
  titles: readonly Title[];
  feuds: readonly Feud[];
  tagTeams?: readonly TagTeam[];
  stables?: readonly Stable[];
  recentShows?: readonly Show[]; // Show-urile AI anterioare (burnout)
  otherShows?: readonly Show[]; // Faza 19: show-urile jucătorului din săptămână (concurență)
  staff?: readonly StaffMember[]; // Personalul fiecărei promoții (lipsă = fără efect)
  relationships?: readonly Relationship[]; // Relațiile dintre wrestleri (lipsă = fără efect)
  companyRelations?: Record<string, number>; // Relațiile dintre companii (războaiele schimbă concurența)
  loans?: readonly TalentLoan[]; // Împrumuturile săptămânii (ale jucătorului și ale AI-ului)
}

export interface AiWeekOutcome {
  shows: Show[];
  wrestlers: Wrestler[];
  promotions: Promotion[];
  titles: Title[];
  feuds: Feud[];
  news: WorldEvent[]; // Accidentările, rezultatele și schimbările de titlu din show-urile AI
  chemistry: Chemistry[]; // Chimia după show-urile AI (evoluează, Faza 11)
  tagTeams: TagTeam[];
}

/** Titlurile individuale ale unei promoții, după nivel (World, Secondary, Midcard), apoi după prestigiu. */
export function titlesOfPromotion(titles: readonly Title[], promotionId: string): Title[] {
  return titles.filter((t) => t.promotionId === promotionId && t.tier !== 'Tag').toSorted(byTier);
}

/** Titlul tag al unei promoții, dacă are unul. */
export function tagTitleOf(titles: readonly Title[], promotionId: string): Title | undefined {
  return titles.filter((t) => t.promotionId === promotionId && t.tier === 'Tag').toSorted(byTier)[0];
}

function isTeamOf(team: TagTeam, title: Title | undefined): boolean {
  return title !== undefined && team.wrestlerIds.every((id) => title.holderIds.includes(id));
}

/**
 * Un campion AI nu ține ambele titluri: dacă cel care deține titlul principal deține și titlul secundar,
 * renunță la cel secundar (devine vacant, domnia se încheie în `week`).
 */
export function relinquishSecondary(titles: readonly Title[], promotionId: string, week: number): Title[] {
  const [main, secondary] = titlesOfPromotion(titles, promotionId);
  const holder = main?.holderIds[0];
  if (!main || !secondary || holder === undefined || secondary.holderIds[0] !== holder) return [...titles];
  const [vacated] = vacateTitles([secondary], new Set([holder]), week);
  return titles.map((t) => (t.id === secondary.id && vacated ? vacated : t));
}

/** Titlul principal (cel mai prestigios) al unei promoții. */
export function mainTitleOf(titles: readonly Title[], promotionId: string): Title | undefined {
  return titlesOfPromotion(titles, promotionId)[0];
}

/**
 * Săptămâna fiecărei promoții AI, rulată la final de săptămână:
 * își face cardul (cu titlul principal și feud-ul activ), rulează show-ul cu aceleași reguli ca jucătorul
 * (rating cu bonus de titlu și feud, schimbări de campion, heat, progresie, venit, prestigiu), își plătește
 * salariile, apoi feud-urile ei pierd heat dacă n-au apărut și se actualizează (`updateAiFeuds`).
 * Promoția jucătorului nu e atinsă. Funcție pură (cu `rng` opțional).
 */
export function runAiWeek(input: AiWeekInput, rng: Rng = Math.random): AiWeekOutcome {
  const { week, playerPromotionId, contracts } = input;
  let chemistry: Chemistry[] = [...input.chemistry];
  let tagTeams: TagTeam[] = [...(input.tagTeams ?? [])];
  let wrestlers: Wrestler[] = [...input.wrestlers];
  let titles: Title[] = [...input.titles];
  let feuds: Feud[] = [...input.feuds];
  const shows: Show[] = [];
  const news: WorldEvent[] = [];
  // Faza 19: concurența = celelalte show-uri AI ale săptămânii și show-urile jucătorului.
  const scheduled: ScheduledShow[] = [
    ...plannedAiShows(input.promotions, playerPromotionId, week),
    ...(input.otherShows ?? []).flatMap((s) =>
      s.day !== undefined && s.region !== undefined ? [{ promotionId: s.promotionId, day: s.day, region: s.region, ...(s.type ? { type: s.type } : {}) }] : [],
    ),
  ];

  const promotions = input.promotions.map((promotion) => {
    if (promotion.id === playerPromotionId) return promotion;

    // Relații între companii: cei împrumutați altcuiva săptămâna asta lipsesc, cei împrumutați de ea intră pe card.
    const weekLoans = (input.loans ?? []).filter((l) => l.week === week);
    const loanedOut = new Set(weekLoans.filter((l) => l.borrowerId !== promotion.id).map((l) => l.wrestlerId));
    const signed = new Set([
      ...contracts.filter((c) => c.promotionId === promotion.id && !loanedOut.has(c.wrestlerId)).map((c) => c.wrestlerId),
      ...weekLoans.filter((l) => l.borrowerId === promotion.id).map((l) => l.wrestlerId),
    ]);
    // Accidentații nu intră pe card.
    const roster = wrestlers.filter((w) => signed.has(w.id) && !w.injury);
    const storylines: AiStorylines = {};
    const [title, secondaryTitle] = titlesOfPromotion(titles, promotion.id);
    const feud = feuds.find((f) => f.promotionId === promotion.id && isActive(f));
    if (title) storylines.title = title;
    if (secondaryTitle) storylines.secondaryTitle = secondaryTitle;
    if (feud) storylines.feud = feud;
    const teams = activeTagTeams(tagTeams, contracts, promotion.id);
    if (teams.length > 0) storylines.tagTeams = teams;
    const tagTitle = tagTitleOf(titles, promotion.id);
    if (tagTitle) storylines.tagTitle = tagTitle;
    const type = showTypeOfWeek(scheduleOf(promotion), week);
    // Faza 19: stilul promoției (aims, durate, stipulații la PPV).
    const segments = styleAiCard(bookAiCard(roster, `${promotion.id}-w${week}`, rng, storylines), bookingStyleOf(promotion), type, feud);

    let paid: Promotion;
    let show: Show | undefined;
    if (segments.length === 0) {
      // Fără show: salariile exclusive se plătesc oricum.
      paid = { ...promotion, money: promotion.money - calculateWeeklyPayroll(contracts, promotion.id, new Set()) };
    } else {
      const day = aiShowDay(week);
      const rival = warRival(rivalShow(promotion.id, day, homeRegion(promotion), scheduled, input.promotions), promotion.id, input.companyRelations, input.promotions);
      const draft: Show = {
        id: `${promotion.id}-w${week}`,
        name: aiShowName(promotion, week, type),
        week,
        promotionId: promotion.id,
        segments,
        type,
        day,
        ...(rival ? { rival } : {}),
      };
      const titlesBefore = titles;
      const outcome = playShow(
        { draft, wrestlers, promotion, contracts, chemistry, titles, feuds, recentShows: input.recentShows, tagTeams, stables: input.stables, ...(input.staff ? { crew: crewOf(input.staff, promotion.id) } : {}), ...(input.relationships ? { relationships: input.relationships } : {}) },
        rng,
      );
      chemistry = outcome.chemistry;
      tagTeams = outcome.tagTeams;
      titles = relinquishSecondary(outcome.titles, promotion.id, week);
      feuds = outcome.feuds;
      wrestlers = outcome.wrestlers;
      news.push(...injuryNews(outcome.injuries, promotion.id, week), ...showNews(outcome.show, titlesBefore, titles));
      show = outcome.show;
      shows.push(outcome.show);
      // Venitul intră la show, salariile săptămânii (show.expenses) se plătesc imediat, la final de săptămână.
      paid = { ...outcome.promotion, money: outcome.promotion.money - (outcome.show.expenses ?? 0) };
    }

    feuds = weeklyFeudDecay(feuds, show, week, promotion.id);
    feuds = updateAiFeuds(feuds, promotion.id, wrestlers.filter((w) => signed.has(w.id)), mainTitleOf(titles, promotion.id), week);
    return paid;
  });

  return { shows, wrestlers, promotions, titles, feuds, news, chemistry, tagTeams };
}

export interface AiSigningInput {
  week: number; // Săptămâna care începe (după expirări)
  playerPromotionId: string;
  promotions: readonly Promotion[];
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
}

/**
 * Mișcările de contracte ale promoțiilor AI, la începutul săptămânii (după expirări).
 * Promoțiile aleg în ordinea prestigiului (cea mai prestigioasă prima). Fiecare:
 * 1. reînnoiește contractele cu `<= renewWithinWeeks` rămase, dacă wrestlerul are popularitate
 *    `>= releaseBelowPopularity` și promoția își permite (`money >= cerere * affordMonths`);
 * 2. (Faza 18) agenții liberi se semnează prin licitații (`runBidding`); o promoție pe minus își concediază
 *    cel mai puțin popular wrestler exclusiv.
 * Contractele sunt exclusive, pe 52 de săptămâni, la cererea wrestlerului (`askingWage`).
 */
export function runAiSigning(input: AiSigningInput): { contracts: Contract[]; events: WorldEvent[] } {
  const { week, playerPromotionId, wrestlers } = input;
  let contracts: Contract[] = [...input.contracts];
  const events: WorldEvent[] = [];
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  // Filialele (developmental) nu semnează singure: mama le reînnoiește contractele (cele ale jucătorului, jucătorul).
  const ai = input.promotions
    .filter((p) => p.id !== playerPromotionId && p.parentId === undefined)
    .toSorted((a, b) => b.prestige - a.prestige);
  const childIdsOf = (parentId: string) => new Set(input.promotions.filter((p) => p.parentId === parentId).map((p) => p.id));

  // Clauze: AI-ul acordă creative control și iron clad vedetelor, la un salariu mai mic.
  const offerFor = (w: Wrestler, p: Promotion) => aiOffer(w, p, AI.contractLength);
  const affords = (p: Promotion, wage: number) => p.money >= wage * AI.affordMonths;

  for (const promotion of ai) {
    // 1. Reînnoiri (cei mai populari întâi).
    //    Contractele filialelor ei se reînnoiesc tot la filială; tinerii de acolo rămân chiar dacă nu sunt încă populari.
    const children = childIdsOf(promotion.id);
    const expiring = contracts
      .filter((c) => (c.promotionId === promotion.id || children.has(c.promotionId)) && weeksRemaining(c, week) <= AI.renewWithinWeeks)
      .flatMap((c) => {
        const w = byId.get(c.wrestlerId);
        if (!w) return [];
        const keep = w.popularity >= AI.releaseBelowPopularity || (children.has(c.promotionId) && w.age <= DEVELOPMENT.sendDownMaxAge);
        return keep ? [{ w, at: c.promotionId }] : [];
      })
      .toSorted((a, b) => b.w.popularity - a.w.popularity);
    for (const { w, at } of expiring) {
      const offer = offerFor(w, promotion);
      if (!affords(promotion, offer.wagePerMonth)) continue;
      contracts = signContract(contracts, w.id, at, offer, week);
      events.push({ week, promotionId: at, wrestlerId: w.id, kind: 'renewed', wagePerMonth: offer.wagePerMonth });
    }

    // 2. Faza 18: agenții liberi se semnează prin licitații (`runBidding`). O promoție pe minus își concediază
    //    cel mai puțin popular wrestler exclusiv (fără compensație).
    if (promotion.money < 0) {
      const cut = contracts
        .filter((c) => c.promotionId === promotion.id && c.type === 'Exclusive')
        .map((c) => byId.get(c.wrestlerId))
        .filter((w): w is Wrestler => w !== undefined)
        .toSorted((a, b) => a.popularity - b.popularity)[0];
      if (cut) {
        contracts = contracts.filter((c) => !(c.wrestlerId === cut.id && c.promotionId === promotion.id));
        events.push({ week, promotionId: promotion.id, wrestlerId: cut.id, kind: 'released' });
      }
    }
  }
  return { contracts, events };
}

/** Știrile `left` pentru contractele AI care au expirat (wrestlerul devine agent liber). */
export function aiDepartures(expired: readonly Contract[], playerPromotionId: string, week: number): WorldEvent[] {
  return expired
    .filter((c) => c.promotionId !== playerPromotionId)
    .map((c) => ({ week, promotionId: c.promotionId, wrestlerId: c.wrestlerId, kind: 'left' as const }));
}

export interface HouseShowInput {
  week: number;
  promotion: Promotion;
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  chemistry: readonly Chemistry[];
  tagTeams?: readonly TagTeam[];
  stables?: readonly Stable[];
  recentShows?: readonly Show[];
  staff?: readonly StaffMember[]; // Personalul: arbitru și road agent (house shows fără comentariu)
  relationships?: readonly Relationship[];
}

/**
 * House show (Faza 14): un card automat (același booking ca la AI, fără titluri și feud-uri) cu wrestlerii
 * odihniți ai promoției, rulat prin pipeline-ul obișnuit cu `type: 'House'`. `undefined` dacă nu se poate
 * face niciun segment.
 */
export function playHouseShow(input: HouseShowInput, rng: Rng = Math.random): ShowPipelineOutcome | undefined {
  const { week, promotion, contracts } = input;
  const signed = new Set(contracts.filter((c) => c.promotionId === promotion.id).map((c) => c.wrestlerId));
  const roster = input.wrestlers.filter((w) => signed.has(w.id) && !w.injury);
  const segments = bookAiCard(roster, `${promotion.id}-house-w${week}`, rng);
  if (segments.length === 0) return undefined;
  const draft: Show = { id: `${promotion.id}-house-w${week}`, name: `House Show · ${formatShortDay(firstDayOfWeek(week) + DAYS_PER_WEEK - 1)}`, week, promotionId: promotion.id, segments, type: 'House' };
  return playShow(
    {
      draft,
      wrestlers: input.wrestlers,
      promotion,
      contracts,
      chemistry: input.chemistry,
      titles: [],
      feuds: [],
      recentShows: input.recentShows,
      tagTeams: input.tagTeams,
      stables: input.stables,
      ...(input.staff ? { crew: crewOf(input.staff, promotion.id) } : {}), ...(input.relationships ? { relationships: input.relationships } : {}),
    },
    rng,
  );
}