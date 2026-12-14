import { describe, expect, it } from 'vitest';
import type { Contract, Feud, Promotion, PushLevel, Segment, TagTeam, Title, Wrestler } from '@/types/game';
import {
  AI,
  aiDepartures,
  aiRosterOrder,
  aiShowName,
  bookAiCard,
  pickAiTagWinner,
  pickAiWinner,
  relinquishSecondary,
  runAiSigning,
  runAiWeek,
  updateAiFeuds,
} from '../aiEngine';
import { advanceWeek, calculateShowRevenue, calculateWeeklyPayroll } from '../progressionEngine';
import { SHOW_TYPE_RULES } from '../balance';
import { makeWrestler, noVariance } from './fixtures';

function w(id: string, push: PushLevel, popularity: number, extra: Partial<Wrestler> = {}): Wrestler {
  return makeWrestler(id, { push, popularity, ...extra });
}

/** 8 wrestleri, de la Main Event la Jobber. */
const roster: Wrestler[] = [
  w('j', 'Jobber', 10),
  w('me1', 'Main Event', 80),
  w('o', 'Opener', 30),
  w('me2', 'Main Event', 90),
  w('um', 'Upper Midcard', 70),
  w('mc1', 'Midcard', 50),
  w('mc2', 'Midcard', 55, { entertainment: { mic: 95, charisma: 50, starQuality: 50 } }),
  w('mc3', 'Midcard', 40, { entertainment: { mic: 30, charisma: 50, starQuality: 50 } }),
];

function promo(id: string, name: string, money = 100_000): Promotion {
  return { id, name, money, prestige: 50, product: { inRingWeight: 0.5, popularityWeight: 0.5 } };
}

function contract(wrestlerId: string, promotionId: string, type: Contract['type'] = 'Exclusive'): Contract {
  return { id: `c-${wrestlerId}`, wrestlerId, promotionId, type, wagePerMonth: 1300, expiresWeek: 100 };
}

describe('aiRosterOrder', () => {
  it('sorts by push, then popularity', () => {
    expect(aiRosterOrder(roster).map((x) => x.id)).toEqual(['me2', 'me1', 'um', 'mc2', 'mc1', 'mc3', 'o', 'j']);
  });
});

describe('pickAiWinner', () => {
  it('is weighted by popularity + momentum', () => {
    const a = w('a', 'Midcard', 75, { momentum: 75 }); // 150
    const b = w('b', 'Midcard', 25, { momentum: 25 }); // 50 → a câștigă cu 75%
    expect(pickAiWinner(a, b, () => 0.74)).toBe('a');
    // Campionul b: 50 × 2 = 100 din 250 → b câștigă de la 0.6 în sus.
    expect(pickAiWinner(a, b, () => 0.59, 'b')).toBe('a');
    expect(pickAiWinner(a, b, () => 0.61, 'b')).toBe('b');
    expect(pickAiWinner(a, b, () => 0.76)).toBe('b');
  });
});

describe('bookAiCard', () => {
  it('books undercard, angle, co-main and main event from the roster order', () => {
    const card = bookAiCard(roster, 'x', noVariance);
    // Ordine: me2, me1, um, mc2, mc1, mc3, o, j → angle: cel mai bun la mic dintre cei rămași (o, j).
    expect(card.map((s) => [s.type, s.participantIds])).toEqual([
      ['Match', ['mc1', 'mc3']],
      ['Angle', ['o']],
      ['Match', ['um', 'mc2']],
      ['Match', ['me2', 'me1']],
    ]);
  });

  it('skips tired wrestlers and drops segments it cannot fill', () => {
    const tired = roster.map((x) => (x.id === 'me2' ? { ...x, fatigue: AI.maxFatigue + 1 } : x));
    const card = bookAiCard(tired, 'x', noVariance);
    expect(card.at(-1)?.participantIds).toEqual(['me1', 'um']);
    // j, me1, o: un singur meci (me1 vs o) + angle cu j.
    expect(bookAiCard(roster.slice(0, 3), 'x', noVariance).map((s) => s.type)).toEqual(['Angle', 'Match']);
    expect(bookAiCard([], 'x', noVariance)).toEqual([]);
  });

  it('a tired wrestler can still cut the promo', () => {
    const tired = roster.map((x) => (x.id === 'mc2' ? { ...x, fatigue: 90 } : x)); // mic 95
    const card = bookAiCard(tired, 'x', noVariance);
    expect(card.find((s) => s.type === 'Angle')?.participantIds).toEqual(['mc2']);
    expect(card.filter((s) => s.type === 'Match').flatMap((s) => s.participantIds)).not.toContain('mc2');
  });

  it('uses the configured durations and ids', () => {
    const card = bookAiCard(roster, 'p-w3', noVariance);
    expect(card.at(-1)).toMatchObject({ id: 'p-w3-main', durationMinutes: AI.durations.mainEvent });
    expect(card[1]).toMatchObject({ id: 'p-w3-angle', durationMinutes: AI.durations.angle, type: 'Angle' });
  });
});

describe('aiShowName', () => {
  it("uses the promotion initials and the date of the week's Sunday", () => {
    expect(aiShowName(promo('p', 'Apex Spectacle Entertainment'), 55)).toBe('ASE · 20 Jan 1991');
    expect(aiShowName(promo('p', 'Apex Spectacle Entertainment'), 55, 'PPV')).toBe('ASE Showdown · 20 Jan 1991');
  });
});

describe('runAiSigning', () => {
  // Wrestler implicit (pop/star/momentum/morale 50, Midcard) la prestigiu 50:
  // (200 + 1500 + 400 + 250) * 0.95 (52 săpt.) = 2232.5 → $2,250 / lună; are nevoie de 6 × 2250 = $13,500.
  const ASK = 2250;
  const player = promo('player', 'Player Promo');
  const filler = (n: number, promotionId: string) =>
    Array.from({ length: n }, (_, i) => contract(`${promotionId}-f${i}`, promotionId));
  const fillerWrestlers = (n: number, promotionId: string) =>
    Array.from({ length: n }, (_, i) => w(`${promotionId}-f${i}`, 'Midcard', 50));

  it('renews expiring contracts at the asking wage for 52 weeks', () => {
    const ai = promo('ai', 'AI', 100_000);
    const expiring = { ...contract('x', 'ai'), expiresWeek: 13 }; // week 10: 4 weeks left
    const out = runAiSigning({
      week: 10,
      playerPromotionId: 'player',
      promotions: [player, ai],
      wrestlers: [w('x', 'Midcard', 50), ...fillerWrestlers(7, 'ai')],
      contracts: [expiring, ...filler(7, 'ai')],
    });
    expect(out.contracts.find((c) => c.wrestlerId === 'x')).toMatchObject({
      promotionId: 'ai',
      type: 'Exclusive',
      wagePerMonth: ASK,
      expiresWeek: 10 + 52 - 1,
    });
    expect(out.events).toEqual([{ week: 10, promotionId: 'ai', wrestlerId: 'x', kind: 'renewed', wagePerMonth: ASK }]);
  });

  it('does not renew contracts with more weeks left, unpopular wrestlers, or when it cannot afford it', () => {
    const base = {
      week: 10,
      playerPromotionId: 'player',
      wrestlers: [w('x', 'Midcard', 50), w('low', 'Jobber', AI.releaseBelowPopularity - 1)],
    };
    const later = { ...contract('x', 'ai'), expiresWeek: 14 }; // 5 weeks left
    const unpopular = { ...contract('low', 'ai'), expiresWeek: 11 };
    const rich = promo('ai', 'AI', 100_000);
    expect(runAiSigning({ ...base, promotions: [rich], contracts: [later, unpopular, ...filler(6, 'ai')] }).events).toEqual([]);

    const soon = { ...contract('x', 'ai'), expiresWeek: 11 };
    const poor = promo('ai', 'AI', ASK * AI.affordMonths - 1);
    expect(runAiSigning({ ...base, promotions: [poor], contracts: [soon, ...filler(7, 'ai')] }).events).toEqual([]);
  });

  it('signs the most popular free agent it can afford on top of its current payroll', () => {
    // 7 contracte × 1300 + ASK, pe affordMonths luni: exact cât trebuie.
    const ai = promo('ai', 'AI', (7 * 1300 + ASK) * AI.affordMonths);
    const out = runAiSigning({
      week: 5,
      playerPromotionId: 'player',
      promotions: [player, ai],
      wrestlers: [
        ...fillerWrestlers(7, 'ai'),
        w('star', 'Main Event', 90), // prea scump
        w('fa', 'Midcard', 50),
        w('fa-low', 'Midcard', 40),
        w('mine', 'Midcard', 95), // are contract la jucător
      ],
      contracts: [...filler(7, 'ai'), contract('mine', 'player')],
    });
    expect(out.events).toEqual([{ week: 5, promotionId: 'ai', wrestlerId: 'fa', kind: 'signed', wagePerMonth: ASK }]);
    expect(out.contracts.find((c) => c.wrestlerId === 'fa')?.promotionId).toBe('ai');
    expect(out.contracts.find((c) => c.wrestlerId === 'mine')?.promotionId).toBe('player');

    // Un dolar mai puțin: nu-și mai permite salariul nou peste statul de plată.
    const poorer = runAiSigning({
      week: 5,
      playerPromotionId: 'player',
      promotions: [{ ...ai, money: ai.money - 1 }],
      wrestlers: [...fillerWrestlers(7, 'ai'), w('fa', 'Midcard', 50)],
      contracts: filler(7, 'ai'),
    });
    expect(poorer.events).toEqual([]);
  });

  it('signs at most one free agent a week, with no roster limit', () => {
    const ai = promo('ai', 'AI', 1_000_000);
    const free = [w('a', 'Midcard', 60), w('b', 'Midcard', 55)];
    const short = runAiSigning({
      week: 5,
      playerPromotionId: 'player',
      promotions: [ai],
      wrestlers: [...fillerWrestlers(5, 'ai'), ...free],
      contracts: filler(5, 'ai'),
    });
    expect(short.events.map((e) => e.wrestlerId)).toEqual(['a']);

    const big = runAiSigning({
      week: 5,
      playerPromotionId: 'player',
      promotions: [ai],
      wrestlers: [...fillerWrestlers(20, 'ai'), ...free],
      contracts: filler(20, 'ai'),
    });
    expect(big.events.map((e) => e.wrestlerId)).toEqual(['a']);
  });

  it('the more prestigious promotion gets first pick', () => {
    const big = { ...promo('big', 'Big', 1_000_000), prestige: 80 };
    const small = { ...promo('small', 'Small', 1_000_000), prestige: 30 };
    const out = runAiSigning({
      week: 5,
      playerPromotionId: 'player',
      promotions: [small, big],
      wrestlers: [...fillerWrestlers(7, 'big'), ...fillerWrestlers(7, 'small'), w('a', 'Midcard', 60), w('b', 'Midcard', 55)],
      contracts: [...filler(7, 'big'), ...filler(7, 'small')],
    });
    expect(out.events.map((e) => [e.promotionId, e.wrestlerId])).toEqual([
      ['big', 'a'],
      ['small', 'b'],
    ]);
  });

  it('aiDepartures reports expired AI contracts only', () => {
    expect(aiDepartures([contract('x', 'ai'), contract('y', 'player')], 'player', 7)).toEqual([
      { week: 7, promotionId: 'ai', wrestlerId: 'x', kind: 'left' },
    ]);
  });
});

describe('runAiWeek', () => {
  const player = promo('player', 'Player Promo');
  const ai = promo('ai', 'Undertow Pro', 50_000);
  const empty = promo('empty', 'Empty Fed', 10_000);
  const contracts = [
    ...roster.map((x) => contract(x.id, 'ai')),
    contract('p1', 'player'),
    contract('e1', 'empty'),
  ];
  // 'empty' are un contract, dar wrestlerul lui nu e în listă: rosterul e gol, nu poate rula un show.
  const all = [...roster, w('p1', 'Main Event', 60)];

  const out = runAiWeek(
    {
      week: 4,
      playerPromotionId: 'player',
      promotions: [player, ai, empty],
      wrestlers: all,
      contracts,
      chemistry: [],
      titles: [],
      feuds: [],
    },
    noVariance,
  );

  it('runs one show per AI promotion that can book a card', () => {
    expect(out.shows).toHaveLength(1);
    // Săptămâna 4 (22-28 ianuarie 1990) are ultima duminică din lună: PPV-ul lunar al AI-ului.
    expect(out.shows[0]).toMatchObject({ id: 'ai-w4', week: 4, promotionId: 'ai', name: 'UP Showdown · 28 Jan 1990', type: 'PPV' });
    expect(out.shows[0]?.overallRating).toBeGreaterThan(0);
  });

  it('applies revenue and pays wages for AI promotions; leaves the player alone', () => {
    const show = out.shows[0];
    const aiAfter = out.promotions.find((p) => p.id === 'ai');
    const revenue = Math.round(calculateShowRevenue(ai.prestige, show?.overallRating ?? 0) * SHOW_TYPE_RULES.PPV.revenue);
    expect(show?.finance?.broadcast).toBe(revenue);
    expect(show?.expenses).toBe(calculateWeeklyPayroll(contracts, 'ai', new Set(roster.map((x) => x.id))));
    const f = show?.finance;
    expect(aiAfter?.money).toBe(ai.money + (show?.revenue ?? 0) - (f?.production ?? 0) - (f?.venueRent ?? 0) - (show?.expenses ?? 0));
    expect(out.promotions.find((p) => p.id === 'player')).toBe(player);
  });

  it('a promotion without a card still pays exclusive wages', () => {
    expect(out.promotions.find((p) => p.id === 'empty')?.money).toBe(10_000 - 300);
  });

  it('applies match progression to AI wrestlers only', () => {
    const me2 = out.wrestlers.find((x) => x.id === 'me2');
    expect(me2?.fatigue).toBeGreaterThan(0);
    expect(out.wrestlers.find((x) => x.id === 'p1')).toBe(all.find((x) => x.id === 'p1'));
  });

  it('AI wrestlers who wrestled do not rest at the end of the week', () => {
    const tired = out.wrestlers.map((x) => ({ ...x, fatigue: 40 }));
    const week = advanceWeek({
      currentWeek: 4,
      wrestlers: tired,
      promotion: player,
      contracts,
      weekShow: undefined,
      otherShows: out.shows,
    });
    expect(week.wrestlers.find((x) => x.id === 'me2')?.fatigue).toBe(40);
    expect(week.wrestlers.find((x) => x.id === 'p1')?.fatigue).toBe(30);
  });
});

function title(id: string, promotionId: string, holderId?: string, prestige = 60): Title {
  const t: Title = { id, name: id.toUpperCase(), promotionId, prestige, tier: 'World', holderIds: [], history: [] };
  if (holderId !== undefined) {
    t.holderIds = [holderId];
    t.history = [{ holderIds: [holderId], wonWeek: 0, defenses: 0 }];
  }
  return t;
}

function feud(id: string, promotionId: string, ids: [string, string], startedWeek = 1, heat = 30): Feud {
  return { id, promotionId, wrestlerIds: ids, heat, startedWeek };
}

const main = (card: Segment[]) => card.at(-1);
const byKey = (card: Segment[], key: string) => card.find((s) => s.id.endsWith(`-${key}`));

describe('bookAiCard with titles and feuds', () => {
  it('the champion defends against the next wrestler in line', () => {
    const card = bookAiCard(roster, 'x', noVariance, { title: title('t', 'ai', 'me1') });
    expect(main(card)).toMatchObject({ participantIds: ['me1', 'me2'], titleId: 't' });
  });

  it('the champion defends against their feud rival', () => {
    const card = bookAiCard(roster, 'x', noVariance, {
      title: title('t', 'ai', 'me1'),
      feud: feud('f', 'ai', ['mc3', 'me1']),
    });
    expect(main(card)).toMatchObject({ participantIds: ['me1', 'mc3'], titleId: 't' });
    // Rivalii sunt deja în Main Event: Co-Main e următoarea pereche.
    expect(byKey(card, 'comain')?.participantIds).toEqual(['me2', 'um']);
  });

  it('a vacant title goes to the top two; a tired champion gets the night off', () => {
    const vacant = bookAiCard(roster, 'x', noVariance, { title: title('t', 'ai') });
    expect(main(vacant)).toMatchObject({ participantIds: ['me2', 'me1'], titleId: 't' });

    const tired = roster.map((x) => (x.id === 'me2' ? { ...x, fatigue: AI.maxFatigue + 1 } : x));
    const card = bookAiCard(tired, 'x', noVariance, { title: title('t', 'ai', 'me2') });
    expect(main(card)?.titleId).toBeUndefined();
    expect(card.filter((s) => s.type === 'Match').flatMap((s) => s.participantIds)).not.toContain('me2');
  });

  it('feud rivals get the co-main event, or the promo if they cannot wrestle', () => {
    const card = bookAiCard(roster, 'x', noVariance, { feud: feud('f', 'ai', ['o', 'j']) });
    expect(byKey(card, 'comain')?.participantIds).toEqual(['o', 'j']);

    const tired = roster.map((x) => (x.id === 'o' || x.id === 'j' ? { ...x, fatigue: 90 } : x));
    const promoCard = bookAiCard(tired, 'x', noVariance, { feud: feud('f', 'ai', ['o', 'j']) });
    expect(byKey(promoCard, 'angle')?.participantIds).toEqual(['o', 'j']);
  });

  it('if only one rival is tired, the rested one skips matches to do the promo', () => {
    const tired = roster.map((x) => (x.id === 'me1' ? { ...x, fatigue: 90 } : x));
    const card = bookAiCard(tired, 'x', noVariance, { feud: feud('f', 'ai', ['me1', 'me2']) });
    expect(byKey(card, 'angle')?.participantIds).toEqual(['me1', 'me2']);
    expect(card.filter((s) => s.type === 'Match').flatMap((s) => s.participantIds)).not.toContain('me2');
    expect(main(card)?.participantIds).toEqual(['um', 'mc2']);
  });
});

describe('bookAiCard with a secondary title', () => {
  // Ordine: me2, me1, um, mc2, mc1, mc3, o, j.
  const crown = (holderId?: string) => title('s', 'ai', holderId, 40);

  it('the secondary champion defends in the co-main against the next non-main-eventer', () => {
    const card = bookAiCard(roster, 'x', noVariance, { title: title('t', 'ai', 'me1'), secondaryTitle: crown('mc1') });
    expect(main(card)).toMatchObject({ participantIds: ['me1', 'me2'], titleId: 't' });
    expect(byKey(card, 'comain')).toMatchObject({ participantIds: ['mc1', 'um'], titleId: 's' });
    expect(byKey(card, 'undercard')?.participantIds).toEqual(['mc2', 'mc3']);
    expect(byKey(card, 'undercard')?.titleId).toBeUndefined();
  });

  it('the champion edge applies to the secondary champion', () => {
    // mc1: (50 + 50) × 2 = 200 vs um: 70 + 50 = 120 → cu 0.5, mc1 câștigă.
    const card = bookAiCard(roster, 'x', noVariance, { secondaryTitle: crown('mc1') });
    expect(byKey(card, 'comain')?.winnerId).toBe('mc1');
  });

  it('a wrestling feud takes the co-main; the secondary title moves to the undercard', () => {
    const card = bookAiCard(roster, 'x', noVariance, {
      secondaryTitle: crown('mc1'),
      feud: feud('f', 'ai', ['o', 'j']),
    });
    expect(byKey(card, 'comain')?.participantIds).toEqual(['o', 'j']);
    expect(byKey(card, 'undercard')).toMatchObject({ participantIds: ['mc1', 'um'], titleId: 's' });
  });

  it('a vacant secondary title goes to the top two non-main-eventers', () => {
    const card = bookAiCard(roster, 'x', noVariance, { secondaryTitle: crown() });
    expect(byKey(card, 'comain')).toMatchObject({ participantIds: ['um', 'mc2'], titleId: 's' });
  });

  it('no secondary title match when its champion is tired', () => {
    const tired = roster.map((x) => (x.id === 'mc1' ? { ...x, fatigue: 90 } : x));
    const card = bookAiCard(tired, 'x', noVariance, { secondaryTitle: crown('mc1') });
    expect(card.some((s) => s.titleId === 's')).toBe(false);
    expect(card.filter((s) => s.type === 'Match')).toHaveLength(3);
  });
});

describe('tag teams on AI cards', () => {
  // Ordine: me2, me1, um, mc2, mc1, mc3, o, j.
  const tt = (id: string, a: string, b: string): TagTeam => ({ id, name: id, promotionId: 'ai', wrestlerIds: [a, b] });

  it('pickAiTagWinner weighs team totals and the most popular member scores the pin', () => {
    const a1 = w('a1', 'Midcard', 60, { momentum: 40 });
    const a2 = w('a2', 'Midcard', 80, { momentum: 20 }); // echipa A: 200
    const b1 = w('b1', 'Midcard', 20, { momentum: 30 });
    const b2 = w('b2', 'Midcard', 30, { momentum: 20 }); // echipa B: 100 → A câștigă sub 2/3
    expect(pickAiTagWinner([a1, a2], [b1, b2], () => 0.66)).toBe('a2');
    expect(pickAiTagWinner([a1, a2], [b1, b2], () => 0.67)).toBe('b2');
  });

  it('a team faces the next pair in the first free middle slot', () => {
    const card = bookAiCard(roster, 'x', noVariance, { tagTeams: [tt('t1', 'o', 'j')] });
    expect(byKey(card, 'comain')).toMatchObject({ participantIds: ['o', 'j', 'um', 'mc2'], sides: [['o', 'j'], ['um', 'mc2']] });
    // Echipa o+j: 30+50 + 10+50 = 140, um+mc2: 70+50 + 55+50 = 225 → cu 0.5 câștigă um+mc2, pinul îl face um.
    expect(byKey(card, 'comain')?.winnerId).toBe('um');
    // Main Event (2) + tag (4) = 6 = maxMatchWrestlers → fără undercard.
    expect(byKey(card, 'undercard')).toBeUndefined();
  });

  it('no tag match when it would put more than maxMatchWrestlers in matches', () => {
    const card = bookAiCard(roster, 'x', noVariance, {
      feud: feud('f', 'ai', ['um', 'mc2']),
      tagTeams: [tt('t1', 'o', 'j')],
    });
    // Main Event (2) + feud (2) = 4; un meci tag ar duce la 8.
    expect(card.some((s) => s.sides)).toBe(false);
    expect(byKey(card, 'undercard')?.participantIds).toEqual(['mc1', 'mc3']);
    const inMatches = card.filter((s) => s.type === 'Match').flatMap((s) => s.participantIds);
    expect(inMatches.length).toBeLessThanOrEqual(AI.maxMatchWrestlers);
  });

  it('team members go last in singles: used only when nobody else is free', () => {
    const tired = roster.map((x) => (x.id === 'mc1' ? { ...x, fatigue: 90 } : x));
    const card = bookAiCard(tired, 'x', noVariance, { tagTeams: [tt('t1', 'mc1', 'mc2')] });
    expect(card.flatMap((s) => (s.type === 'Match' ? s.participantIds : []))).not.toContain('mc2');
    expect(card.map((s) => s.participantIds)).toEqual([['o', 'j'], ['mc2'], ['um', 'mc3'], ['me2', 'me1']]);
    // Doar 3 odihniți, dintre care mc2 e în echipă: intră totuși în meci.
    const thin = roster.filter((x) => ['me1', 'me2', 'mc2', 'mc1'].includes(x.id)).map((x) => (x.id === 'mc1' ? { ...x, fatigue: 90 } : x));
    expect(main(bookAiCard(thin, 'x', noVariance, { tagTeams: [tt('t1', 'mc1', 'mc2')] }))?.participantIds).toEqual(['me2', 'me1']);
    const thinner = thin.filter((x) => x.id !== 'me1');
    expect(main(bookAiCard(thinner, 'x', noVariance, { tagTeams: [tt('t1', 'mc1', 'mc2')] }))?.participantIds).toEqual(['me2', 'mc2']);
  });

  it('partners never face each other in singles', () => {
    // Doar me2 + echipa o/j odihniți: me2 vs o, iar j nu are adversar (nu se bate cu o).
    const few = roster.filter((x) => ['me2', 'o', 'j'].includes(x.id));
    const card = bookAiCard(few, 'x', noVariance, { tagTeams: [tt('t1', 'o', 'j')] });
    expect(card.filter((s) => s.type === 'Match').map((s) => s.participantIds)).toEqual([['me2', 'o']]);
    const onlyPartners = roster.filter((x) => ['o', 'j'].includes(x.id));
    expect(bookAiCard(onlyPartners, 'x', noVariance, { tagTeams: [tt('t1', 'o', 'j')] }).some((s) => s.type === 'Match')).toBe(false);
  });

  it('two free teams face each other', () => {
    const card = bookAiCard(roster, 'x', noVariance, { tagTeams: [tt('t1', 'o', 'j'), tt('t2', 'mc1', 'mc3')] });
    expect(byKey(card, 'comain')?.sides).toEqual([['o', 'j'], ['mc1', 'mc3']]);
    expect(byKey(card, 'undercard')).toBeUndefined();
  });

  it('comes after the feud and the secondary title, and skips a team with a tired member', () => {
    const card = bookAiCard(roster, 'x', noVariance, {
      secondaryTitle: title('s', 'ai', 'mc1', 40),
      feud: feud('f', 'ai', ['um', 'mc2']),
      tagTeams: [tt('t1', 'o', 'j')],
    });
    expect(card.some((s) => s.sides)).toBe(false);
    const tired = roster.map((x) => (x.id === 'j' ? { ...x, fatigue: 90 } : x));
    expect(bookAiCard(tired, 'x', noVariance, { tagTeams: [tt('t1', 'o', 'j')] }).some((s) => s.sides)).toBe(false);
  });

  it('runAiWeek books tag matches for active teams only', () => {
    const contracts = roster.map((x) => contract(x.id, 'ai'));
    const input = {
      week: 3,
      playerPromotionId: 'player',
      promotions: [promo('player', 'Player'), promo('ai', 'AI Promo')],
      wrestlers: roster,
      contracts,
      chemistry: [],
      titles: [],
      feuds: [],
    };
    const tagged = runAiWeek({ ...input, tagTeams: [tt('t1', 'o', 'j')] }, noVariance);
    expect(tagged.shows[0]?.segments.some((s) => s.sides)).toBe(true);
    const gone = runAiWeek({ ...input, contracts: contracts.filter((c) => c.wrestlerId !== 'j'), tagTeams: [tt('t1', 'o', 'j')] }, noVariance);
    expect(gone.shows[0]?.segments.some((s) => s.sides)).toBe(false);
  });
});

describe('relinquishSecondary', () => {
  it('a wrestler who holds both titles gives up the secondary one', () => {
    const main = { ...title('t', 'ai', 'me1', 70), history: [{ holderIds: ['me1'], wonWeek: 6, defenses: 0 }] };
    const crown = { ...title('s', 'ai', 'me1', 40), history: [{ holderIds: ['me1'], wonWeek: 2, defenses: 3 }] };
    const other = title('o', 'other', 'x');
    const out = relinquishSecondary([main, crown, other], 'ai', 6);
    expect(out[0]).toBe(main);
    expect(out[1]?.holderIds).toEqual([]);
    expect(out[1]?.history).toEqual([{ holderIds: ['me1'], wonWeek: 2, defenses: 3, lostWeek: 6 }]);
    expect(out[2]).toBe(other);
  });

  it('leaves different champions alone', () => {
    const titles = [title('t', 'ai', 'me1', 70), title('s', 'ai', 'mc1', 40)];
    expect(relinquishSecondary(titles, 'ai', 6)).toEqual(titles);
  });
});

describe('updateAiFeuds', () => {
  it('starts a feud between the champion and the best wrestler they have not feuded with', () => {
    const fresh = updateAiFeuds([], 'ai', roster, title('t', 'ai', 'me1'), 5);
    expect(fresh).toEqual([{ id: 'ai-feud-w5', promotionId: 'ai', wrestlerIds: ['me1', 'me2'], heat: 20, startedWeek: 5 }]);

    const old = { ...feud('old', 'ai', ['me1', 'me2']), endedWeek: 4 };
    const next = updateAiFeuds([old], 'ai', roster, title('t', 'ai', 'me1'), 5);
    expect(next.at(-1)?.wrestlerIds).toEqual(['me1', 'um']);
  });

  it('without a champion, the top wrestler leads the feud', () => {
    expect(updateAiFeuds([], 'ai', roster, undefined, 5)[0]?.wrestlerIds).toEqual(['me2', 'me1']);
  });

  it(`keeps an active feud, ends it after ${AI.feudMaxWeeks} weeks, and ignores other promotions`, () => {
    const active = feud('f', 'ai', ['um', 'mc1'], 3);
    const other = feud('g', 'other', ['x', 'y'], 1);
    expect(updateAiFeuds([active, other], 'ai', roster, undefined, 3 + AI.feudMaxWeeks - 1)).toEqual([active, other]);

    const after = updateAiFeuds([active, other], 'ai', roster, undefined, 3 + AI.feudMaxWeeks);
    expect(after[0]).toMatchObject({ id: 'f', endedWeek: 3 + AI.feudMaxWeeks });
    expect(after[1]).toBe(other);
    expect(after).toHaveLength(3); // un feud nou pornește imediat
  });
});

describe('runAiWeek with titles and feuds', () => {
  const player = promo('player', 'Player Promo');
  const ai = promo('ai', 'Undertow Pro');
  const contracts = roster.map((x) => contract(x.id, 'ai'));
  const playerFeud = feud('pf', 'player', ['p1', 'p2'], 1, 30);
  const out = runAiWeek(
    {
      week: 4,
      playerPromotionId: 'player',
      promotions: [player, ai],
      wrestlers: roster,
      contracts,
      chemistry: [],
      titles: [title('t', 'ai', 'me1'), title('s', 'ai', 'mc1', 40), title('pt', 'player', 'p1')],
      feuds: [feud('f', 'ai', ['um', 'mc2'], 2, 30), playerFeud],
    },
    noVariance,
  );
  const show = out.shows[0];

  it('puts the title on the line and records the result', () => {
    const mainEvent = show?.segments.at(-1);
    expect(mainEvent).toMatchObject({ titleId: 't', participantIds: ['me1', 'me2'] });
    // noVariance (0.5): campionul me1 are 130 × 2 = 260 din 400 → își păstrează titlul.
    expect(mainEvent?.winnerId).toBe('me1');
    const t = out.titles.find((x) => x.id === 't');
    expect(t?.holderIds).toEqual(['me1']);
    expect(t?.history.at(-1)?.defenses).toBe(1);
  });

  it('also defends the secondary title (feud in the co-main, so in the undercard)', () => {
    const undercard = show?.segments.find((s) => s.id.endsWith('-undercard'));
    expect(undercard).toMatchObject({ titleId: 's', participantIds: ['mc1', 'mc3'], winnerId: 'mc1' });
    expect(out.titles.find((x) => x.id === 's')?.history.at(-1)?.defenses).toBe(1);
    expect(out.titles.find((t) => t.id === 'pt')?.holderIds).toEqual(['p1']);
  });

  it('builds heat for the AI feud and does not touch the player feud', () => {
    const coMain = show?.segments.find((s) => s.id.endsWith('-comain'));
    expect(coMain?.participantIds).toEqual(['um', 'mc2']);
    expect(coMain?.notes?.some((n) => n.includes('feud'))).toBe(true);
    expect(out.feuds.find((f) => f.id === 'f')?.heat).not.toBe(30 - 5); // apărut în show: fără decay
    expect(out.feuds.find((f) => f.id === 'pf')).toBe(playerFeud);
  });
});
