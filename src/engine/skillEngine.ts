import type { ExtraSkills, Show, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import { SKILLS } from './balance';

export { SKILLS } from './balance';

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

/** Un număr stabil 0..1 din id și o sare (pentru valorile deduse: fără hazard, fără migrare). */
function jitter(id: string, salt: string): number {
  let hash = 2166136261;
  for (const ch of id + salt) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (hash % 1000) / 1000;
}

/**
 * Abilitățile extinse ale unui wrestler: cele salvate sau, pentru cele lipsă, valori deduse stabil din vârstă,
 * abilitățile existente și id (aceleași la fiecare apel).
 */
export function skillsOf(w: Wrestler): ExtraSkills {
  const j = (salt: string) => (jitter(w.id, salt) - 0.5) * 20; // ±10
  const experience = w.skills?.experience ?? clamp((w.age - 17) * 4 + j('exp') / 2);
  const derived: ExtraSkills = {
    basics: clamp((w.inRing.technical + w.inRing.psychology) / 2 + j('bas')),
    consistency: clamp(50 + experience * 0.3 + j('con')),
    safety: clamp(55 + (w.inRing.technical - 50) * 0.3 + j('saf')),
    toughness: clamp(45 + (w.inRing.brawling - 50) * 0.3 + j('tou')),
    acting: clamp((w.entertainment.charisma + w.entertainment.mic) / 2 - 5 + j('act')),
    experience,
    respect: clamp(30 + experience * 0.3 + w.popularity * 0.3 + j('res') / 2),
  };
  return { ...derived, ...w.skills };
}

/** Abilitățile de ring care pot crește prin învățare. */
export const LEARNABLE = ['brawling', 'technical', 'aerial', 'psychology', 'selling'] as const;
type Learnable = (typeof LEARNABLE)[number];

/**
 * Plafonul de învățare (potențialul): cel salvat sau dedus. Cei tineri au loc de creștere:
 * `max ring + max(0, 30 - vârsta) × 1.5 + 0..10`, cel mult 95, niciodată sub cea mai bună abilitate actuală.
 */
export function potentialOf(w: Wrestler): number {
  const best = Math.max(...LEARNABLE.map((s) => w.inRing[s]), skillsOf(w).basics);
  if (w.potential !== undefined) return Math.max(best, w.potential);
  return Math.max(best, Math.min(95, Math.round(best + Math.max(0, 30 - w.age) * 1.5 + jitter(w.id, 'pot') * 10)));
}

/** Cât de repede învață un wrestler la vârsta lui. */
export function ageLearningFactor(age: number): number {
  return SKILLS.ageFactors.find((a) => age <= a.maxAge)?.factor ?? 0;
}

/** Șansa unei seri proaste într-un meci. */
export function offNightChance(w: Wrestler): number {
  return Math.max(0, (100 - skillsOf(w).consistency) * SKILLS.offNightChancePerPoint);
}

/** Ce s-a învățat la un show (pentru note și teste). */
export interface Learned {
  wrestlerId: string;
  skill: Learnable | 'basics' | 'mic' | 'acting' | 'experience';
}

/**
 * Învățarea după un show principal (nu house show): pentru fiecare meci de cel puțin 5 minute, fiecare participant
 * neaccidentat câștigă experiență (șansa 25%, 50% de la 10 minute) și, dacă un adversar e mai bun cu cel puțin 5
 * la o abilitate de ring (sau basics), are șansa `15% × factorul de vârstă` de +1 la abilitatea cu diferența
 * cea mai mare, fără să treacă de potențial. La un angle de cel puțin 3 minute, un participant cu un partener mai
 * bun cu 5 la mic sau actorie are șansa `8% × factorul de vârstă` de +1 acolo. Funcție pură.
 */
export function learnFromShow(show: Show, wrestlers: readonly Wrestler[], rng: Rng = Math.random): { wrestlers: Wrestler[]; learned: Learned[] } {
  if (show.type === 'House') return { wrestlers: [...wrestlers], learned: [] };
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const learned: Learned[] = [];
  const current = new Map<string, Wrestler>();
  const get = (id: string) => current.get(id) ?? byId.get(id);

  for (const segment of show.segments) {
    const ids = segment.participantIds.filter((id) => byId.has(id));
    if (segment.type === 'Match') {
      if (segment.durationMinutes < SKILLS.learnMinMinutes) continue;
      for (const id of ids) {
        const w = get(id);
        if (!w || w.injury) continue;
        let next = w;
        const expChance = segment.durationMinutes >= SKILLS.learnLongMinutes ? SKILLS.experienceChanceLong : SKILLS.experienceChanceShort;
        const skills = skillsOf(w);
        if (rng() < expChance && skills.experience < 100) {
          next = { ...next, skills: { ...next.skills, experience: skills.experience + 1 } };
          learned.push({ wrestlerId: id, skill: 'experience' });
        }
        // Abilitatea cu diferența cea mai mare față de cel mai bun adversar (basics inclus).
        const others = ids.filter((o) => o !== id).map((o) => byId.get(o)).filter((o): o is Wrestler => o !== undefined);
        const cap = potentialOf(w);
        let best: { skill: Learnable | 'basics'; gap: number; value: number } | undefined;
        for (const skill of LEARNABLE) {
          const gap = Math.max(...others.map((o) => o.inRing[skill])) - w.inRing[skill];
          if (gap >= SKILLS.learnGap && w.inRing[skill] < cap && (!best || gap > best.gap)) best = { skill, gap, value: w.inRing[skill] };
        }
        const basicsGap = Math.max(...others.map((o) => skillsOf(o).basics)) - skills.basics;
        if (basicsGap >= SKILLS.learnGap && skills.basics < cap && (!best || basicsGap > best.gap)) {
          best = { skill: 'basics', gap: basicsGap, value: skills.basics };
        }
        if (best && rng() < SKILLS.learnChance * ageLearningFactor(w.age)) {
          next =
            best.skill === 'basics'
              ? { ...next, skills: { ...next.skills, basics: best.value + 1 } }
              : { ...next, inRing: { ...next.inRing, [best.skill]: best.value + 1 } };
          learned.push({ wrestlerId: id, skill: best.skill });
        }
        if (next !== w) current.set(id, next);
      }
    } else {
      if (segment.durationMinutes < SKILLS.angleMinMinutes || ids.length < 2) continue;
      for (const id of ids) {
        const w = get(id);
        if (!w || w.injury) continue;
        const others = ids.filter((o) => o !== id).map((o) => byId.get(o)).filter((o): o is Wrestler => o !== undefined);
        const micGap = Math.max(...others.map((o) => o.entertainment.mic)) - w.entertainment.mic;
        const acting = skillsOf(w).acting;
        const actingGap = Math.max(...others.map((o) => skillsOf(o).acting)) - acting;
        if (Math.max(micGap, actingGap) < SKILLS.learnGap) continue;
        if (rng() >= SKILLS.angleLearnChance * ageLearningFactor(w.age)) continue;
        if (micGap >= actingGap && w.entertainment.mic < 100) {
          current.set(id, { ...w, entertainment: { ...w.entertainment, mic: w.entertainment.mic + 1 } });
          learned.push({ wrestlerId: id, skill: 'mic' });
        } else if (acting < 100) {
          current.set(id, { ...w, skills: { ...w.skills, acting: acting + 1 } });
          learned.push({ wrestlerId: id, skill: 'acting' });
        }
      }
    }
  }
  return { wrestlers: wrestlers.map((w) => current.get(w.id) ?? w), learned };
}

/** Anul nou: respectul se apropie cu 3 puncte de `30 + experience × 0.3 + popularity × 0.3`. */
export function yearlyRespect(w: Wrestler): Wrestler {
  const s = skillsOf(w);
  const target = clamp(30 + s.experience * 0.3 + w.popularity * 0.3);
  if (target === s.respect) return w;
  const step = Math.sign(target - s.respect) * Math.min(SKILLS.respectStep, Math.abs(target - s.respect));
  return { ...w, skills: { ...w.skills, respect: s.respect + step } };
}
