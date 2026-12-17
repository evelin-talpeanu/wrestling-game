import type { DevFocus, DevGain } from '@/types/game';

export const FOCUS_LABELS: Record<DevFocus, string> = {
  brawling: 'Brawling',
  technical: 'Technical',
  aerial: 'Aerial',
  psychology: 'Psychology',
  selling: 'Selling',
  stamina: 'Stamina',
  mic: 'Mic',
  basics: 'Basics',
  experience: 'Experience',
};

/** Faza W7: „+3 Technical, +1 Experience” din jurnalul ultimului an. */
export function gainsText(gains: readonly DevGain[] | undefined): string {
  if (!gains || gains.length === 0) return 'No progress from training in the last year';
  const counts = new Map<DevFocus, number>();
  for (const g of gains) counts.set(g.attr, (counts.get(g.attr) ?? 0) + 1);
  return [...counts].toSorted((a, b) => b[1] - a[1]).map(([attr, n]) => `+${n} ${FOCUS_LABELS[attr]}`).join(', ');
}
