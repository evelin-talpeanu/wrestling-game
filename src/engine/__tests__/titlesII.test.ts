import { describe, expect, it } from 'vitest';
import type { Segment, Show, TagTeam, Title } from '@/types/game';
import { bookAiCard, tagTitleOf, titlesOfPromotion } from '../aiEngine';
import {
  championPull,
  processTitleMatches,
  titleInactivity,
  titleStats,
  validateTitleSegment,
  vacateTitles,
} from '../titleEngine';
import { upgradeTitles } from '@/store/saveGame';
import { makeMatch, makeWrestler } from './fixtures';

const tagTitle = (holderIds: string[] = ['a', 'b'], over: Partial<Title> = {}): Title => ({
  id: 'tag',
  name: 'Tag Belts',
  promotionId: 'p',
  tier: 'Tag',
  prestige: 50,
  holderIds,
  history: holderIds.length ? [{ holderIds, wonWeek: 0, defenses: 0 }] : [],
  ...over,
});
const tagMatch = (winnerId: string, over: Partial<Segment> = {}): Segment => ({
  ...makeMatch(['a', 'b', 'c', 'd'], 10),
  sides: [['a', 'b'], ['c', 'd']],
  winnerId,
  titleId: 'tag',
  rating: 50,
  ...over,
});
const show = (segments: Segment[], week = 5): Show => ({ id: 's', name: 'S', week, promotionId: 'p', segments });
const roster = ['a', 'b', 'c', 'd'].map((id) => makeWrestler(id, { popularity: 50 }));

describe('tag team titles', () => {
  it('need a 2-on-2 match with the champions together', () => {
    const t = tagTitle();
    expect(validateTitleSegment(tagMatch('a'), [t], roster)).toEqual([]);
    expect(validateTitleSegment({ ...tagMatch('a'), sides: [['a', 'c'], ['b', 'd']] }, [t], roster)).toEqual([
      'The champions must defend the Tag Belts as a team.',
    ]);
    expect(validateTitleSegment({ ...makeMatch(['a', 'b'], 10), titleId: 'tag' }, [t], roster)).toHaveLength(1);
    expect(validateTitleSegment({ ...tagMatch('a'), sides: [['a', 'c'], ['b', 'd']] }, [tagTitle([])], roster)).toEqual([]);
  });

  it('singles titles reject teams', () => {
    const world: Title = { ...tagTitle(['a']), id: 'w', tier: 'World', name: 'World' };
    expect(validateTitleSegment({ ...tagMatch('a'), titleId: 'w' }, [world], roster)).toEqual(['The World is a singles title.']);
  });

  it('the winning team takes the belts; a defense counts for the team', () => {
    const won = processTitleMatches(show([tagMatch('c')]), [tagTitle()], roster);
    expect(won.titles[0]?.holderIds).toEqual(['c', 'd']);
    expect(won.titles[0]?.history.at(-1)).toEqual({ holderIds: ['c', 'd'], wonWeek: 5, defenses: 0 });
    expect(won.show.segments[0]?.notes?.at(-1)).toMatch(/^NEW CHAMPIONS: C & D/);
    const kept = processTitleMatches(show([tagMatch('b')]), [tagTitle()], roster);
    expect(kept.titles[0]?.history[0]?.defenses).toBe(1);
    expect(kept.titles[0]?.lastDefendedWeek).toBe(5);
  });

  it('either champion leaving vacates the belts', () => {
    expect(vacateTitles([tagTitle()], new Set(['b']), 7)[0]).toMatchObject({ holderIds: [], history: [{ lostWeek: 7 }] });
  });
});

describe('title prestige', () => {
  it('drifts 5% toward the champions popularity', () => {
    expect(championPull(50, [makeWrestler('x', { popularity: 90 })])).toBe(52);
    expect(championPull(50, [])).toBe(50);
  });

  it('a reign under 2 weeks costs 1 prestige when the title changes again', () => {
    const t = tagTitle(['a', 'b'], { history: [{ holderIds: ['a', 'b'], wonWeek: 4, defenses: 0 }] });
    expect(processTitleMatches(show([tagMatch('c')], 5), [t], roster).titles[0]?.prestige).toBe(49);
  });

  it('fades after 4 weeks without a defense, only for promotions that ran a show', () => {
    const t = tagTitle(['a', 'b'], { lastDefendedWeek: 2 });
    expect(titleInactivity([t], new Set(['p']), 6)[0]?.prestige).toBe(49);
    expect(titleInactivity([t], new Set(['p']), 5)[0]?.prestige).toBe(50);
    expect(titleInactivity([t], new Set(), 9)[0]?.prestige).toBe(50);
    expect(titleInactivity([tagTitle([])], new Set(['p']), 9)[0]?.prestige).toBe(50);
  });

  it('counts a reign from before the start from the start week, not from week 0', () => {
    const old: Title = { id: 'o', name: 'O', promotionId: 'p', prestige: 50, tier: 'World', holderIds: ['a'], history: [{ holderIds: ['a'], wonWeek: 0, defenses: 0 }] };
    expect(titleInactivity([old], new Set(['p']), 102, 100)[0]?.prestige).toBe(50);
    expect(titleInactivity([old], new Set(['p']), 104, 100)[0]?.prestige).toBe(49);
  });
});

describe('title stats', () => {
  it('sums reigns, weeks and defenses across titles', () => {
    const t = tagTitle(['a', 'b'], {
      history: [
        { holderIds: ['a', 'b'], wonWeek: 0, lostWeek: 4, defenses: 2 },
        { holderIds: ['c', 'd'], wonWeek: 4, lostWeek: 6, defenses: 0 },
        { holderIds: ['a', 'c'], wonWeek: 6, defenses: 1 },
      ],
      holderIds: ['a', 'c'],
    });
    expect(titleStats('a', [t], 10)).toEqual({ reigns: 2, weeks: 8, defenses: 3, longestWeeks: 4 });
    expect(titleStats('z', [t], 10)).toEqual({ reigns: 0, weeks: 0, defenses: 0, longestWeeks: 0 });
  });
});

describe('AI and tiers', () => {
  it('singles titles come by tier; the tag title separately', () => {
    const titles: Title[] = [
      { ...tagTitle([]), id: 'mid', tier: 'Midcard', prestige: 90 },
      { ...tagTitle([]), id: 'world', tier: 'World', prestige: 40 },
      tagTitle(),
    ];
    expect(titlesOfPromotion(titles, 'p').map((t) => t.id)).toEqual(['world', 'mid']);
    expect(tagTitleOf(titles, 'p')?.id).toBe('tag');
  });

  it('the AI puts the tag title on the line when the champions wrestle', () => {
    const wrestlers = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => makeWrestler(id, { popularity: 80 - i, fatigue: 0 }));
    const teams: TagTeam[] = [
      { id: 't1', name: 'Champs', promotionId: 'p', wrestlerIds: ['c', 'd'] },
      { id: 't2', name: 'Others', promotionId: 'p', wrestlerIds: ['e', 'f'] },
    ];
    const card = bookAiCard(wrestlers, 'x', () => 0.5, { tagTeams: teams, tagTitle: tagTitle(['c', 'd']) });
    const tag = card.find((s) => s.sides?.length === 2 && s.sides.every((side) => side.length === 2));
    expect(tag?.titleId).toBe('tag');
  });
});

describe('save upgrade', () => {
  it('turns holderId into holderIds and ranks tiers by prestige', () => {
    const out = upgradeTitles([
      { id: 'a', promotionId: 'p', prestige: 70, holderId: 'w1', history: [{ wrestlerId: 'w1', wonWeek: 0, defenses: 0 }] },
      { id: 'b', promotionId: 'p', prestige: 40, history: [] },
      { id: 'c', promotionId: 'p', prestige: 20, history: [] },
      { id: 'd', promotionId: 'q', prestige: 10, tier: 'Tag', holderIds: [], history: [] },
    ]);
    expect(out).toEqual([
      { id: 'a', promotionId: 'p', prestige: 70, tier: 'World', holderIds: ['w1'], history: [{ holderIds: ['w1'], wonWeek: 0, defenses: 0 }] },
      { id: 'b', promotionId: 'p', prestige: 40, tier: 'Secondary', holderIds: [], history: [] },
      { id: 'c', promotionId: 'p', prestige: 20, tier: 'Midcard', holderIds: [], history: [] },
      { id: 'd', promotionId: 'q', prestige: 10, tier: 'Tag', holderIds: [], history: [] },
    ]);
  });
});
