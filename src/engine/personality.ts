import { PERSONALITIES, type Personality, type Wrestler } from '@/types/game';

/** Personalitatea unui wrestler: cea salvată sau una dedusă stabil din id (fără hazard, fără migrare). */
export function personalityOf(w: Pick<Wrestler, 'id' | 'personality'>): Personality {
  if (w.personality) return w.personality;
  let hash = 0;
  for (const ch of w.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // Profesioniștii sunt cei mai mulți: jumătate din roster, restul împărțit între celelalte.
  const bucket = hash % 10;
  if (bucket < 5) return 'Professional';
  return PERSONALITIES[bucket - 4] ?? 'Professional';
}
