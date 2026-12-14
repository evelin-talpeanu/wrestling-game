import { describe, expect, it } from 'vitest';
import { bookAiCard, mainTitleOf } from '@/engine/aiEngine';
import { isoOfDay, isShowDay } from '@/engine/calendar';
import { activeTagTeams } from '@/engine/tagTeamEngine';
import type { GameData } from '@/types/save';
import { createInitialGameData, selectCurrentWeek, selectSchedule, selectTodayShow, signedIdsOf, useGameStore } from '../gameStore';

/**
 * Test de referință (golden): 20 de săptămâni de joc cu seed fix, cu un card al jucătorului în fiecare vineri.
 * Snapshot-ul surprinde tot ce produce simularea (rating-uri, progresie, bani, titluri, feud-uri, contracte,
 * show-uri și știri AI). O refactorizare care nu schimbă gameplay-ul trebuie să-l lase identic; o schimbare
 * de balans îl schimbă intenționat (`vitest -u`), iar diff-ul arată exact ce s-a schimbat.
 */

const SEED = 20261213;
const WEEKS = 20;

/** Cardul jucătorului: booking-ul automat al AI-ului aplicat rosterului jucătorului (determinist). */
function bookPlayerCard(s: GameData) {
  const signed = signedIdsOf(s);
  const roster = s.wrestlers.filter((w) => signed.has(w.id) && !w.injury);
  const title = mainTitleOf(s.titles, s.playerPromotionId);
  const tagTeams = activeTagTeams(s.tagTeams, s.contracts, s.playerPromotionId);
  const segments = bookAiCard(roster, `player-w${s.currentDay}`, () => 0.5, {
    ...(title ? { title } : {}),
    ...(tagTeams.length > 0 ? { tagTeams } : {}),
  });
  useGameStore.setState({ booking: { showName: `Golden ${s.currentDay}`, segments } });
}

function summary(s: GameData) {
  return {
    currentDay: s.currentDay,
    rngState: s.rngState,
    wrestlers: s.wrestlers.map((w) => [w.id, w.popularity, w.momentum, w.fatigue, w.morale, w.wear, w.injury?.weeksLeft ?? 0]),
    promotions: s.promotions.map((p) => [p.id, p.money, p.prestige]),
    contracts: s.contracts
      .map((c) => `${c.wrestlerId}|${c.promotionId}|${c.type}|${c.wagePerMonth}|${c.expiresWeek}`)
      .toSorted(),
    titles: s.titles.map((t) => ({ id: t.id, holderIds: t.holderIds, prestige: t.prestige, history: t.history })),
    feuds: s.feuds.map((f) => ({ ...f, id: f.promotionId === s.playerPromotionId ? 'player' : f.id })),
    showHistory: s.showHistory.map((sh) => ({
      week: sh.week,
      rating: sh.overallRating,
      revenue: sh.revenue,
      expenses: sh.expenses,
      segments: sh.segments.map((x) => [x.id, x.participantIds.join(','), x.winnerId ?? null, x.rating, x.titleId ?? null]),
    })),
    worldShows: s.worldShows.map((sh) => ({
      id: sh.id,
      rating: sh.overallRating,
      revenue: sh.revenue,
      expenses: sh.expenses,
      segments: sh.segments.map((x) => [x.id, x.participantIds.join(','), x.winnerId ?? null, x.rating, x.titleId ?? null]),
    })),
    worldNews: s.worldNews,
  };
}

describe('golden simulation', () => {
  it(`${WEEKS} weeks with seed ${SEED} produce the recorded results`, () => {
    useGameStore.setState(createInitialGameData(SEED));
    // Patru PPV-uri ale jucătorului, programate duminica, la fiecare 4 săptămâni de la start.
    const start = useGameStore.getState().currentDay;
    for (let i = 1; i <= 4; i++) {
      expect(useGameStore.getState().addPpv(`Golden PPV ${i}`, isoOfDay(start + 28 * i - 1))).toBeNull();
    }
    let playerShows = 0;
    for (let day = 0; day < WEEKS * 7; day++) {
      const s = useGameStore.getState();
      // Nimeni accidentat nu apare pe cardurile show-urilor din săptămâna curentă.
      const injured = new Set(s.wrestlers.filter((w) => w.injury && w.injury.sinceWeek < selectCurrentWeek(s)).map((w) => w.id));
      for (const show of s.worldShows.filter((sh) => sh.week === selectCurrentWeek(s))) {
        expect(show.segments.flatMap((x) => x.participantIds).filter((id) => injured.has(id))).toEqual([]);
      }
      if (isShowDay(s.currentDay, selectSchedule(s)) && !selectTodayShow(s)) {
        bookPlayerCard(s);
        if (useGameStore.getState().runShow()) playerShows++;
      }
      useGameStore.getState().advanceDay();
    }
    const end = useGameStore.getState();
    // Simularea trebuie să fi făcut ceva real: show-uri ale jucătorului și ale AI-ului.
    expect(playerShows).toBeGreaterThanOrEqual(WEEKS - 2);
    expect(end.worldShows.length).toBeGreaterThanOrEqual(WEEKS * 2 - 4);
    // Accidentările apar și se vindecă (cu seed-ul fix: măcar câte una din fiecare).
    // Faza 14: PPV-urile programate de jucător rulează la datele lor; AI-ul are un PPV pe lună.
    expect(end.showHistory.filter((sh) => sh.type === 'PPV').length).toBeGreaterThanOrEqual(4);
    expect(end.worldShows.some((sh) => sh.type === 'PPV')).toBe(true);
    expect(end.worldNews.some((n) => n.kind === 'injured')).toBe(true);
    expect(end.worldNews.some((n) => n.kind === 'returned')).toBe(true);
    expect(end.wrestlers.some((w) => w.wear > 0)).toBe(true);
    expect(summary(end)).toMatchSnapshot();
  });

  it('the same seed gives the same game twice', () => {
    const run = () => {
      useGameStore.setState(createInitialGameData(SEED));
      for (let day = 0; day < 4 * 7; day++) {
        const s = useGameStore.getState();
        if (isShowDay(s.currentDay, selectSchedule(s)) && !selectTodayShow(s)) {
          bookPlayerCard(s);
          useGameStore.getState().runShow();
        }
        useGameStore.getState().advanceDay();
      }
      return summary(useGameStore.getState());
    };
    expect(run()).toEqual(run());
  });
});
