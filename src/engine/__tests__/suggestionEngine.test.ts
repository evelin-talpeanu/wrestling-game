import { describe, expect, it } from 'vitest';
import type { Contract, Title } from '@/types/game';
import { assistantSuggestions, type SuggestionInput, visibleSuggestions } from '../suggestionEngine';
import { makeWrestler } from './fixtures';

const contract = (id: string, expiresWeek = 500): Contract =>
  ({ id: `c-${id}`, wrestlerId: id, promotionId: 'p', expiresWeek }) as Contract;
const title: Title = {
  id: 't',
  name: 'World Title',
  promotionId: 'p',
  tier: 'World',
  prestige: 60,
  holderIds: ['a'],
  history: [{ holderIds: ['a'], wonWeek: 10, defenses: 0 }],
  lastDefendedWeek: 10,
} as Title;

const base = (extra: Partial<SuggestionInput> = {}): SuggestionInput => ({
  week: 14,
  startWeek: 1,
  playerPromotionId: 'p',
  wrestlers: [makeWrestler('a'), makeWrestler('b', { popularity: 80, momentum: 80, push: 'Midcard' })],
  contracts: [contract('a'), contract('b')],
  titles: [title],
  feuds: [],
  shows: [],
  card: [],
  ...extra,
});

describe('assistant suggestions', () => {
  it('flags an idle title with a ready-made defence', () => {
    const s = assistantSuggestions(base()).find((x) => x.kind === 'titleIdle');
    expect(s?.action).toEqual({ type: 'bookMatch', wrestlerIds: ['a', 'b'], titleId: 't' });
  });

  it('flags expiring stars and an empty PPV card', () => {
    const out = assistantSuggestions(base({ contracts: [contract('a'), contract('b', 15)], nextShow: { daysLeft: 3, isPpv: true, name: 'Big One' } }));
    expect(out[0]?.kind).toBe('ppvNoCard');
    expect(out.some((x) => x.kind === 'expiring')).toBe(true);
  });

  it('the deeper advice needs an assistant booker', () => {
    expect(assistantSuggestions(base()).some((x) => x.kind === 'hotWrestler')).toBe(false);
    expect(assistantSuggestions(base({ bookerSkill: 60 })).some((x) => x.kind === 'hotWrestler')).toBe(true);
  });

  it('hidden suggestions come back after a few weeks', () => {
    const all = assistantSuggestions(base());
    const id = all[0]?.id ?? '';
    expect(visibleSuggestions(all, { [id]: 14 }, 15)).toHaveLength(all.length - 1);
    expect(visibleSuggestions(all, { [id]: 14 }, 18)).toHaveLength(all.length);
  });
});
