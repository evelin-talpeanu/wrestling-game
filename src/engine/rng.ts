import type { Rng } from '@/types/simulation';

/** Un generator aleatoriu cu stare: `next` dă numere în [0, 1), `state` e starea curentă (de salvat). */
export interface SeededRng {
  next: Rng;
  state: () => number;
}

/**
 * Generator mulberry32 pornit dintr-o stare uint32. Aceeași stare → același șir de numere,
 * deci un joc salvat continuă identic după încărcare, iar simulările de balans sunt reproductibile.
 */
export function seededRng(state: number): SeededRng {
  let s = state >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, state: () => s };
}

/** O stare inițială aleatorie (pentru un joc nou). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

/** Stare validă: întreg uint32. */
export function isRngState(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
}
