import type { RoadAgentNote } from '@/types/game';

/** Eticheta poziției pe card: ultimul = Main Event, penultimul = Co-Main Event. */
export function cardPositionLabel(index: number, total: number): string {
  if (index === total - 1) return 'Main Event';
  if (index === total - 2) return 'Co-Main Event';
  if (index === 0) return 'Opener';
  return `Undercard #${index + 1}`;
}

export const ROAD_AGENT_NOTE_LABELS: Record<RoadAgentNote, string> = {
  AllOut: 'All Out',
  SlowBuild: 'Slow Build',
  CallInRing: 'Call in Ring',
  Scripted: 'Scripted',
  CleanFinish: 'Clean Finish',
  DirtyFinish: 'Dirty Finish',
};
