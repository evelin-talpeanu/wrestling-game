import type { Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';

/** Clamp final conform CLAUDE.md: Math.max(0, Math.min(100, Math.round(x))). */
export function clampRating(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function average(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Valoare aleatorie uniformă în [-range, +range]. */
export function variance(rng: Rng, range = 3): number {
  return rng() * range * 2 - range;
}

/**
 * Returnează wrestlerii participanți în ordinea din `ids`.
 * Aruncă eroare dacă un id nu există (date corupte / booking invalid).
 */
export function resolveParticipants(ids: readonly string[], wrestlers: readonly Wrestler[]): Wrestler[] {
  return ids.map((id) => {
    const w = wrestlers.find((x) => x.id === id);
    if (!w) throw new Error(`Unknown wrestler id: ${id}`);
    return w;
  });
}
