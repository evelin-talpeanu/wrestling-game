import type { Contract, DevFocus, DevGain, Promotion, StaffMember, Wrestler } from '@/types/game';
import type { Rng } from '@/types/simulation';
import type { WorldEvent } from '@/types/world';
import { DEVELOPMENT } from './balance';
import { potentialOf, skillsOf } from './skillEngine';

export { DEVELOPMENT } from './balance';

/**
 * Developmental (ca child companies din TEW IX): o filială (`Promotion.parentId`) e o promoție AI care își
 * rulează singură show-urile, dar nu are bani proprii (profitul și pierderea ei trec la mamă) și nu semnează
 * pe nimeni: mama trimite wrestleri acolo (contractul trece la filială) și îi aduce înapoi.
 */

/** Filialele unei promoții. */
export function childrenOf(promotions: readonly Promotion[], parentId: string): Promotion[] {
  return promotions.filter((p) => p.parentId === parentId);
}

/** Promoția-mamă a unei filiale (sau promoția însăși). */
export function rootOf(promotions: readonly Promotion[], promotionId: string): string {
  return promotions.find((p) => p.id === promotionId)?.parentId ?? promotionId;
}

/** Contractul unui wrestler la o promoție sau la una dintre filialele ei. */
export function familyContract(
  contracts: readonly Contract[],
  promotions: readonly Promotion[],
  wrestlerId: string,
  parentId: string,
): Contract | undefined {
  const family = new Set([parentId, ...childrenOf(promotions, parentId).map((p) => p.id)]);
  return contracts.find((c) => c.wrestlerId === wrestlerId && family.has(c.promotionId));
}

/** Mută contractul unui wrestler de la o promoție la alta din aceeași familie (aceleași condiții). */
export function moveContract(contracts: readonly Contract[], wrestlerId: string, from: string, to: string): Contract[] {
  return contracts.map((c) => (c.wrestlerId === wrestlerId && c.promotionId === from ? { ...c, promotionId: to } : c));
}

/**
 * Filialele nu au bani proprii: la final de săptămână, soldul fiecărei filiale (profitul sau pierderea
 * săptămânii) trece la mamă, iar filiala rămâne la 0. Returnează și cât a primit fiecare mamă.
 */
export function settleChildFinances(promotions: readonly Promotion[]): { promotions: Promotion[]; transfers: Record<string, number> } {
  const transfers: Record<string, number> = {};
  for (const p of promotions) {
    if (p.parentId !== undefined && p.money !== 0) transfers[p.parentId] = (transfers[p.parentId] ?? 0) + p.money;
  }
  return {
    transfers,
    promotions: promotions.map((p) => {
      if (p.parentId !== undefined) return p.money === 0 ? p : { ...p, money: 0 };
      const amount = transfers[p.id];
      return amount === undefined ? p : { ...p, money: p.money + amount };
    }),
  };
}

const SKILLS = ['brawling', 'technical', 'aerial', 'psychology', 'selling', 'stamina'] as const;

export interface TrainingOptions {
  /** Faza W7: focusul fiecărui wrestler (doar ai jucătorului). */
  focus?: Readonly<Record<string, DevFocus>>;
  /** Personalul: cel mai bun `Trainer` al filialei înmulțește șansele. */
  staff?: readonly StaffMember[];
  /** Cei apăruți în show-urile filialelor în săptămâna aceea (bonus de experiență). */
  appeared?: ReadonlySet<string>;
}

/** Factorul antrenorului unei filiale: `1 + skill / 200` pentru cel mai bun, 1 fără antrenor. */
export function trainerFactor(staff: readonly StaffMember[] | undefined, promotionId: string): number {
  const best = Math.max(0, ...(staff ?? []).filter((s) => s.role === 'Trainer' && s.promotionId === promotionId).map((s) => s.skill));
  return best > 0 ? 1 + best / DEVELOPMENT.trainerDivisor : 1;
}

/** Șansa de bază pe săptămână după vârstă (0 peste 28 de ani). */
export function ageChance(age: number): number {
  return age <= DEVELOPMENT.youngUntil ? DEVELOPMENT.youngChance : age <= DEVELOPMENT.midUntil ? DEVELOPMENT.midChance : 0;
}

function valueOf(w: Wrestler, attr: DevFocus): number {
  if (attr === 'mic') return w.entertainment.mic;
  if (attr === 'basics' || attr === 'experience') return skillsOf(w)[attr];
  return w.inRing[attr];
}

function capOf(w: Wrestler, attr: DevFocus): number {
  if (attr === 'experience') return 100;
  if (attr === 'stamina' || attr === 'mic') return DEVELOPMENT.trainingCap;
  return Math.min(DEVELOPMENT.trainingCap, potentialOf(w));
}

function raise(w: Wrestler, attr: DevFocus): Wrestler {
  if (attr === 'mic') return { ...w, entertainment: { ...w.entertainment, mic: w.entertainment.mic + 1 } };
  if (attr === 'basics' || attr === 'experience') return { ...w, skills: { ...w.skills, [attr]: skillsOf(w)[attr] + 1 } };
  return { ...w, inRing: { ...w.inRing, [attr]: w.inRing[attr] + 1 } };
}

/**
 * Antrenamentul săptămânal la filiale: fiecare wrestler cu contract la o filială, neaccidentat, are șansa
 * `youngChance` (până la 23 de ani) sau `midChance` (până la 28) × factorul antrenorului de +1 la o abilitate de ring
 * aleasă la întâmplare, fără să treacă de `trainingCap` (și de potențial). Peste 28 de ani nu mai aduce nimic.
 * Faza W7: cu un focus, șansa ×2 merge la abilitatea aleasă (mic, basics și experiența pot fi și ele focus);
 * dacă nu iese, șansa ×0.5 la o abilitate de ring oarecare. Apariția în show-ul filialei: +1 experiență cu șansa 30%.
 */
export function developmentTraining(
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  promotions: readonly Promotion[],
  rng: Rng = Math.random,
  options: TrainingOptions = {},
): { wrestlers: Wrestler[]; improved: string[]; gains: { wrestlerId: string; attr: DevFocus }[] } {
  const children = new Set(promotions.filter((p) => p.parentId !== undefined).map((p) => p.id));
  const childOf = new Map(contracts.filter((c) => children.has(c.promotionId)).map((c) => [c.wrestlerId, c.promotionId]));
  const improved: string[] = [];
  const gains: { wrestlerId: string; attr: DevFocus }[] = [];
  const next = wrestlers.map((w) => {
    const child = childOf.get(w.id);
    if (child === undefined || w.injury || w.retired) return w;
    let out = w;
    const chance = ageChance(w.age) * trainerFactor(options.staff, child);
    const focus = options.focus?.[w.id];
    if (chance > 0) {
      if (focus !== undefined && valueOf(w, focus) < capOf(w, focus)) {
        if (rng() < chance * DEVELOPMENT.focusFactor) {
          out = raise(out, focus);
          gains.push({ wrestlerId: w.id, attr: focus });
        } else if (rng() < chance * DEVELOPMENT.otherFactor) {
          const open = SKILLS.filter((s) => s !== focus && out.inRing[s] < capOf(out, s));
          const skill = open[Math.floor(rng() * open.length)];
          if (skill !== undefined) {
            out = raise(out, skill);
            gains.push({ wrestlerId: w.id, attr: skill });
          }
        }
      } else if (rng() < chance) {
        const open = SKILLS.filter((s) => out.inRing[s] < capOf(out, s));
        const skill = open[Math.floor(rng() * open.length)];
        if (skill !== undefined) {
          out = raise(out, skill);
          gains.push({ wrestlerId: w.id, attr: skill });
        }
      }
    }
    if (options.appeared?.has(w.id) && w.age <= DEVELOPMENT.midUntil && rng() < DEVELOPMENT.appearanceExperience && skillsOf(out).experience < 100) {
      out = raise(out, 'experience');
      gains.push({ wrestlerId: w.id, attr: 'experience' });
    }
    if (out !== w) improved.push(w.id);
    return out;
  });
  return { wrestlers: next, improved, gains };
}

/** Faza W7: adaugă câștigurile săptămânii în jurnal și păstrează doar ultimele 52 de săptămâni. */
export function logGains(
  log: Readonly<Record<string, DevGain[]>> | undefined,
  gains: readonly { wrestlerId: string; attr: DevFocus }[],
  week: number,
  keep: ReadonlySet<string>,
): Record<string, DevGain[]> {
  const out: Record<string, DevGain[]> = {};
  for (const [id, list] of Object.entries(log ?? {})) {
    const recent = list.filter((g) => g.week > week - DEVELOPMENT.gainsWeeks);
    if (keep.has(id) && recent.length > 0) out[id] = recent;
  }
  for (const g of gains) if (keep.has(g.wrestlerId)) (out[g.wrestlerId] ??= []).push({ week, attr: g.attr });
  return out;
}
/**
 * Mișcările AI între mamă și filială, la începutul săptămânii (doar promoțiile AI cu filiale):
 * - aduce în rosterul principal cel mai popular wrestler al filialei cu popularitate `>= callUpPopularity`;
 * - trimite la filială cel mai tânăr wrestler din rosterul principal de cel mult `sendDownMaxAge` ani cu
 *   popularitate `< sendDownPopularity`, cât timp filiala are sub `childRosterTarget` wrestleri.
 * Cel mult o mișcare de fiecare fel pe săptămână și filială.
 */
export function aiDevelopmentMoves(
  promotions: readonly Promotion[],
  playerPromotionId: string,
  wrestlers: readonly Wrestler[],
  input: readonly Contract[],
  week: number,
): { contracts: Contract[]; events: WorldEvent[] } {
  let contracts = [...input];
  const events: WorldEvent[] = [];
  const byId = new Map(wrestlers.map((w) => [w.id, w]));
  const rosterOf = (promotionId: string) =>
    contracts
      .filter((c) => c.promotionId === promotionId)
      .map((c) => byId.get(c.wrestlerId))
      .filter((w): w is Wrestler => w !== undefined && !w.retired);
  for (const child of promotions) {
    const parentId = child.parentId;
    if (parentId === undefined || parentId === playerPromotionId) continue;
    const star = rosterOf(child.id)
      .filter((w) => w.popularity >= DEVELOPMENT.callUpPopularity && !w.injury)
      .toSorted((a, b) => b.popularity - a.popularity)[0];
    if (star) {
      contracts = moveContract(contracts, star.id, child.id, parentId);
      events.push({ week, promotionId: parentId, wrestlerId: star.id, kind: 'calledUp' });
    }
    if (rosterOf(child.id).length < DEVELOPMENT.childRosterTarget) {
      const prospect = rosterOf(parentId)
        .filter((w) => w.age <= DEVELOPMENT.sendDownMaxAge && w.popularity < DEVELOPMENT.sendDownPopularity && w.id !== star?.id)
        .toSorted((a, b) => a.age - b.age || a.popularity - b.popularity)[0];
      if (prospect) {
        contracts = moveContract(contracts, prospect.id, parentId, child.id);
        events.push({ week, promotionId: parentId, wrestlerId: prospect.id, kind: 'sentDown' });
      }
    }
  }
  return { contracts, events };
}
