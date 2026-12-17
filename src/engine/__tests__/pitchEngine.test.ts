import { describe, expect, it } from 'vitest';
import type { Feud, Segment, Show, Title } from '@/types/game';
import type { Pitch } from '@/types/pitch';
import { evaluateOffer } from '../contractEngine';
import {
  answerPitch,
  applyPitchEffects,
  expirePitches,
  generatePitches,
  PITCHES,
  resolvePitches,
  trustMorale,
  trustWageFactor,
} from '../pitchEngine';
import { makePromotion, makeWrestler } from './fixtures';

const pitch = (extra: Partial<Pitch>): Pitch => ({ id: 'p1', wrestlerId: 'a', kind: 'Feud', targetId: 'b', week: 10, expiresWeek: 11, status: 'Open', ...extra });
const show = (segments: Segment[]): Show => ({ id: 's', name: 'S', week: 11, promotionId: 'p', segments });
const seg = (extra: Partial<Segment>): Segment => ({ id: 'x', type: 'Match', participantIds: ['a', 'b'], durationMinutes: 10, roadAgentNotes: [], ...extra });

describe('pitches', () => {
  it('a hot wrestler asks for a title shot, a cold one for a turn, a free one for a feud', () => {
    const always = () => 0;
    const champ = makeWrestler('c', { popularity: 60 });
    const title = { id: 't', name: 'World', promotionId: 'p', tier: 'World', prestige: 70, holderIds: ['c'], history: [] } as unknown as Title;
    const base = { week: 10, feuds: [] as Feud[], titles: [title], pitches: [] as Pitch[] };
    const [shot] = generatePitches({ ...base, roster: [makeWrestler('a', { popularity: 58, momentum: 70 }), champ] }, always);
    expect(shot).toMatchObject({ kind: 'TitleShot', titleId: 't', targetId: 'c', status: 'Open', expiresWeek: 11 });
    const [turn] = generatePitches({ ...base, titles: [], roster: [makeWrestler('a', { momentum: 20 }), champ] }, always);
    expect(turn?.kind).toBe('Turn');
    const [feud] = generatePitches(
      { ...base, titles: [], roster: [makeWrestler('a', { momentum: 50, alignment: 'Face' }), makeWrestler('b', { alignment: 'Heel' })] },
      always,
    );
    expect(feud).toMatchObject({ kind: 'Feud', targetId: 'b' });
    // Nimeni nu propune cu moral scăzut, iar hazardul poate spune nu.
    expect(generatePitches({ ...base, roster: [makeWrestler('a', { morale: 20, popularity: 70 }), champ] }, always)).toEqual([]);
    expect(generatePitches({ ...base, roster: [makeWrestler('a', { popularity: 70 }), champ] }, () => 0.99)).toEqual([]);
  });

  it('a promise kept well builds trust, a broken one costs it', () => {
    const accepted = answerPitch([pitch({})], 'p1', true, 10).pitches;
    expect(accepted[0]).toMatchObject({ status: 'Accepted', dueWeek: 13 });
    const done = resolvePitches(accepted, show([seg({ rating: 72 })]));
    expect(done.pitches[0]).toMatchObject({ status: 'Done', rating: 72 });
    expect(done.effects[0]).toEqual({ wrestlerId: 'a', trust: PITCHES.trust.done, morale: PITCHES.morale.done });
    expect(resolvePitches(accepted, show([seg({ rating: 40 })])).pitches[0]?.status).toBe('Flopped');
    const broken = expirePitches(accepted, 13, new Set(['a']));
    expect(broken.pitches[0]?.status).toBe('Broken');
    expect(expirePitches([pitch({})], 11, new Set(['a'])).pitches[0]?.status).toBe('Expired');
    // Un wrestler plecat își ia propunerile cu el.
    expect(expirePitches([pitch({})], 10, new Set()).pitches).toEqual([]);
  });

  it('trust moves morale, money and is capped', () => {
    const wrestlers = [makeWrestler('a', { morale: 50 })];
    const applied = applyPitchEffects({ a: 95 }, wrestlers, [{ wrestlerId: 'a', trust: 10, morale: 5 }]);
    expect(applied.trust.a).toBe(100);
    expect(applied.wrestlers[0]?.morale).toBe(55);
    expect(trustMorale({ a: 80 }, wrestlers, new Set(['a']))[0]?.morale).toBe(51);
    expect(trustWageFactor(100)).toBeCloseTo(0.9);
    const w = makeWrestler('a');
    const promotion = makePromotion(0.5);
    const offer = { wagePerMonth: 1, type: 'Exclusive' as const, lengthWeeks: 26 as const };
    const trusted = evaluateOffer(offer, w, promotion, 1, 0, trustWageFactor(100)).asking;
    const doubted = evaluateOffer(offer, w, promotion, 1, 0, trustWageFactor(0)).asking;
    expect(trusted).toBeLessThan(doubted);
  });
});
