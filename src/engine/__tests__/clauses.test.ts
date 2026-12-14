import { describe, expect, it } from 'vitest';
import type { Contract, Show } from '@/types/game';
import { creativeControlMorale } from '../backstageEngine';
import { releaseContract } from '../careerEngine';
import { askingWage, clauseFactor, evaluateOffer, hasClauses, offerValue, signContract } from '../contractEngine';
import { makePromotion, makeWrestler } from './fixtures';

const promotion = { ...makePromotion(0.5), id: 'p', prestige: 50 };

describe('contract clauses', () => {
  it('clauses lower the asking wage; a signing bonus counts towards the offer', () => {
    expect(clauseFactor(undefined)).toBe(1);
    expect(clauseFactor({ creativeControl: true, ironClad: true })).toBeCloseTo(0.85 * 0.9);
    // 52 de săptămâni = 12 luni: $12,000 × 1.1 / 12 = $1,100 pe lună.
    expect(offerValue({ wagePerMonth: 1000, lengthWeeks: 52, clauses: { signingBonus: 12_000 } })).toBeCloseTo(2100);
    expect(hasClauses({})).toBe(false);
    expect(hasClauses({ signingBonus: 0 })).toBe(false);
    expect(hasClauses({ ironClad: true })).toBe(true);

    const w = makeWrestler('w', { popularity: 60 });
    const asking = askingWage(w, promotion, 'Exclusive', 52);
    const cheaper = Math.ceil(asking * 0.85);
    expect(evaluateOffer({ type: 'Exclusive', wagePerMonth: cheaper, lengthWeeks: 52 }, w, promotion, 1).kind).not.toBe('accepted');
    expect(evaluateOffer({ type: 'Exclusive', wagePerMonth: cheaper, lengthWeeks: 52, clauses: { creativeControl: true } }, w, promotion, 1).kind).toBe('accepted');
    const bonusOnly = { type: 'Exclusive' as const, wagePerMonth: asking - 500, lengthWeeks: 52 as const, clauses: { signingBonus: 6000 } };
    expect(evaluateOffer(bonusOnly, w, promotion, 1).kind).toBe('accepted');
  });

  it('signing keeps the clauses; iron clad costs the whole remaining wage to release', () => {
    const signed = signContract([], 'w', 'p', { type: 'Exclusive', wagePerMonth: 5200, lengthWeeks: 52, clauses: { ironClad: true } }, 1);
    expect(signed[0]?.clauses).toEqual({ ironClad: true });
    expect(signContract([], 'w', 'p', { type: 'Exclusive', wagePerMonth: 5200, lengthWeeks: 52, clauses: {} }, 1)[0]?.clauses).toBeUndefined();
    const weekly = Math.round((5200 * 12) / 52);
    expect(releaseContract(signed, 'w', 'p', 11).severance).toBe(weekly * 42);
    const normal: Contract[] = [{ ...(signed[0] as Contract), clauses: undefined }];
    expect(releaseContract(normal, 'w', 'p', 11).severance).toBe(weekly * 4);
  });

  it('creative control: losing to someone less popular hurts morale', () => {
    const star = makeWrestler('s', { popularity: 80 });
    const nobody = makeWrestler('n', { popularity: 20 });
    const bigger = makeWrestler('b', { popularity: 90 });
    const show = (winnerId: string, other: string): Show => ({
      id: 'x',
      name: 'x',
      week: 1,
      promotionId: 'p',
      segments: [{ id: 'm', type: 'Match', participantIds: ['s', other], winnerId, durationMinutes: 10, roadAgentNotes: [] }],
    });
    const all = [star, nobody, bigger];
    expect(creativeControlMorale(star, show('n', 'n'), all)).toBe(-5);
    expect(creativeControlMorale(star, show('b', 'b'), all)).toBe(0);
    expect(creativeControlMorale(star, show('s', 'n'), all)).toBe(0);
  });
});
