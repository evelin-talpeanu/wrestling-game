import type { Segment, Show, StaffMember } from '@/types/game';
import { CREATIVE } from './balance';
import { sidesOf } from './sidesEngine';

export { CREATIVE };

/** Starea energiei, pentru afișare. */
export function creativeMood(energy: number): 'Inspired' | 'Fresh' | 'Tired' | 'Burnt out' {
  if (energy >= CREATIVE.inspiredAt) return 'Inspired';
  if (energy >= CREATIVE.tiredBelow) return 'Fresh';
  if (energy >= CREATIVE.burntBelow) return 'Tired';
  return 'Burnt out';
}

/** Efectul energiei asupra unui angle: +1 de la 80, sub 40 `-(40 - energie) / 10` (cel mult -4). Meciurile nu sunt atinse. */
export function creativeAngleModifier(segment: Segment, energy: number | undefined): { modifier: number; note?: string } {
  if (energy === undefined || segment.type !== 'Angle') return { modifier: 0 };
  if (energy >= CREATIVE.inspiredAt) return { modifier: CREATIVE.inspiredBonus, note: 'The creative team was on fire.' };
  if (energy >= CREATIVE.tiredBelow) return { modifier: 0 };
  const modifier = -Math.min(CREATIVE.maxPenalty, Math.round((CREATIVE.tiredBelow - energy) / 10));
  return modifier < 0 ? { modifier, note: 'The writing felt stale.' } : { modifier: 0 };
}

/** Câștigurile de heat se înmulțesc cu `0.5 + energie / 80` sub 40 (pierderile rămân întregi). */
export function creativeHeatFactor(energy: number | undefined): number {
  if (energy === undefined || energy >= CREATIVE.tiredBelow) return 1;
  return 0.5 + energy / 80;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function opponentPairs(seg: Segment): string[] {
  if (seg.type !== 'Match') return [];
  const sides = sidesOf(seg);
  const out: string[] = [];
  for (let i = 0; i < sides.length; i++)
    for (let j = i + 1; j < sides.length; j++) for (const a of sides[i] ?? []) for (const b of sides[j] ?? []) out.push(pairKey(a, b));
  return out;
}

/**
 * Cât consumă un show din energia creativă: `8` de bază, `+3` pentru fiecare pereche de adversari care s-a mai
 * întâlnit în ultimele 4 săptămâni, `+2` pentru fiecare tip de angle repetat în același show și `+2` pentru fiecare
 * stipulație folosită și în ultimele 4 săptămâni. Cel mult 30. `recent` = show-urile principale anterioare ale promoției.
 */
export function showCreativeCost(show: Show, recent: readonly Show[]): { cost: number; repeats: number } {
  const window = recent.filter((s) => s.promotionId === show.promotionId && s.type !== 'House' && show.week - s.week < CREATIVE.windowWeeks && s.id !== show.id);
  const oldPairs = new Set(window.flatMap((s) => s.segments.flatMap(opponentPairs)));
  const oldStips = new Set(window.flatMap((s) => s.segments.flatMap((seg) => (seg.stipulation ? [seg.stipulation] : []))));
  let pairRepeats = 0;
  const angleTypes = new Map<string, number>();
  for (const seg of show.segments) {
    if (opponentPairs(seg).some((p) => oldPairs.has(p))) pairRepeats++;
    if (seg.type === 'Angle') {
      const t = seg.angleType ?? 'Promo';
      angleTypes.set(t, (angleTypes.get(t) ?? 0) + 1);
    }
  }
  const stipRepeats = show.segments.filter((seg) => seg.stipulation && oldStips.has(seg.stipulation)).length;
  const angleRepeats = [...angleTypes.values()].reduce((sum, n) => sum + Math.max(0, n - 1), 0);
  const cost = Math.min(
    CREATIVE.maxCost,
    CREATIVE.baseCost + pairRepeats * CREATIVE.repeatPairCost + angleRepeats * CREATIVE.repeatAngleCost + stipRepeats * CREATIVE.repeatStipCost,
  );
  return { cost, repeats: pairRepeats + angleRepeats + stipRepeats };
}

/** Echipa creativă: media skill-ului celor mai buni 2 scriitori ai promoției (lipsă = fără scriitori). */
export function writersQuality(staff: readonly StaffMember[], promotionId: string): number | undefined {
  const best = staff
    .filter((s) => s.role === 'Writer' && s.promotionId === promotionId)
    .map((s) => s.skill)
    .toSorted((a, b) => b - a)
    .slice(0, 2);
  return best.length === 0 ? undefined : Math.round(best.reduce((a, b) => a + b, 0) / best.length);
}

/** Refacerea săptămânală: `6 + calitatea scriitorilor / 8` (fără scriitori: 4). */
export function weeklyCreativeRegen(quality: number | undefined): number {
  return quality === undefined ? CREATIVE.regenWithoutWriters : Math.round(CREATIVE.regenBase + quality / CREATIVE.regenDivisor);
}

export function clampEnergy(e: number): number {
  return Math.max(0, Math.min(100, Math.round(e)));
}
