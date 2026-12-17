import type { Rng } from '@/types/simulation';
import type { Promotion, Segment, ShowCrew, ShowType, StaffMember, StaffRole } from '@/types/game';
import type { Crew } from '@/types/simulation';
import { STAFF } from './balance';

export { STAFF } from './balance';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  Referee: 'Referee',
  PlayByPlay: 'Play-by-play',
  Colour: 'Colour commentator',
  RoadAgent: 'Road agent',
  Booker: 'Assistant booker',
  Writer: 'Writer',
  Scout: 'Scout',
  Trainer: 'Trainer',
};

/** Cel mai bun membru al personalului unei promoții într-un rol (după scorul rolului). */
export function bestIn(staff: readonly StaffMember[], promotionId: string, role: StaffRole): StaffMember | undefined {
  return staff
    .filter((s) => s.promotionId === promotionId && s.role === role)
    .toSorted((a, b) => roleScore(b) - roleScore(a) || a.id.localeCompare(b.id))[0];
}

/** Scorul unui membru în rolul lui: la road agents, respectul contează (`skill + (respect - 50) / 5`). */
export function roleScore(s: StaffMember): number {
  return s.role === 'RoadAgent' ? s.skill + (s.respect - 50) / STAFF.agentRespectDivisor : s.skill;
}

/** Echipa unui show: cel mai bun angajat al promoției din fiecare rol. */
export function crewOf(staff: readonly StaffMember[], promotionId: string): Crew {
  const crew: Crew = {};
  const referee = bestIn(staff, promotionId, 'Referee');
  const roadAgent = bestIn(staff, promotionId, 'RoadAgent');
  const playByPlay = bestIn(staff, promotionId, 'PlayByPlay');
  const colour = bestIn(staff, promotionId, 'Colour');
  if (referee) crew.referee = referee;
  if (roadAgent) crew.roadAgent = roadAgent;
  if (playByPlay) crew.playByPlay = playByPlay;
  if (colour) crew.colour = colour;
  return crew;
}

const signed = (n: number) => `${n >= 0 ? '+' : ''}${Math.round(n * 10) / 10}`;

/**
 * Efectul personalului asupra unui segment: arbitrul la meciuri (`(skill - 50) / 25`, fără arbitru `-5`) și
 * road agentul la toate segmentele (`(scor - 50) / 25`). Fără echipă (`crew` lipsă) nu are efect.
 */
export function crewSegmentModifier(segment: Segment, crew: Crew | undefined): { modifier: number; notes: string[] } {
  if (!crew) return { modifier: 0, notes: [] };
  let modifier = 0;
  const notes: string[] = [];
  if (segment.type === 'Match') {
    if (!crew.referee) {
      modifier += STAFF.noReferee;
      notes.push(`Nobody qualified was there to referee (${signed(STAFF.noReferee)}).`);
    } else {
      const ref = (crew.referee.skill - 50) / STAFF.refereeDivisor;
      modifier += ref;
      if (crew.referee.skill < STAFF.badRefereeBelow) notes.push(`${crew.referee.name} botched the count (${signed(ref)}).`);
    }
  }
  if (crew.roadAgent) {
    const agent = (roleScore(crew.roadAgent) - 50) / STAFF.agentDivisor;
    modifier += agent;
    if (Math.abs(agent) >= 1) {
      notes.push(agent > 0 ? `${crew.roadAgent.name} laid it out well (${signed(agent)}).` : `${crew.roadAgent.name} gave poor directions (${signed(agent)}).`);
    }
  }
  return { modifier, notes };
}

/**
 * Comentariul la un show TV sau PPV: calitate = media play-by-play și colour (fără colour: play-by-play × 0.8);
 * nota primește `(calitate - 50) / 10`. Fără comentator: `-20%` din notă. La house shows nu contează.
 * Returnează echipa salvată pe show și nota nouă.
 */
export function applyCommentary(rating: number, crew: Crew | undefined, showType: ShowType): { rating: number; crew?: ShowCrew } {
  if (!crew) return { rating };
  const ids: ShowCrew = { commentary: 0 };
  if (crew.referee) ids.refereeId = crew.referee.id;
  if (crew.roadAgent) ids.roadAgentId = crew.roadAgent.id;
  if (crew.playByPlay) ids.playByPlayId = crew.playByPlay.id;
  if (crew.colour) ids.colourId = crew.colour.id;
  if (showType === 'House') return { rating, crew: ids };
  let next: number;
  if (!crew.playByPlay) {
    next = rating * STAFF.noCommentaryFactor;
  } else {
    const quality = crew.colour ? (crew.playByPlay.skill + crew.colour.skill) / 2 : crew.playByPlay.skill * STAFF.noColourFactor;
    next = rating + (quality - 50) / STAFF.commentaryDivisor;
  }
  next = Math.max(0, Math.min(100, Math.round(next)));
  return { rating: next, crew: { ...ids, commentary: next - rating } };
}

/** Salariul lunar cerut: `300 + skill × 30`, rotunjit la $50. */
export function staffAskingWage(s: Pick<StaffMember, 'skill'>): number {
  return Math.round((STAFF.wageBase + s.skill * STAFF.wagePerSkill) / 50) * 50;
}

export const weeklyStaffWage = (wagePerMonth: number) => Math.round((wagePerMonth * 12) / 52);

/** Salariile săptămânale ale personalului fiecărei promoții. */
export function staffPayroll(staff: readonly StaffMember[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of staff) {
    if (s.promotionId === undefined || s.wagePerMonth === undefined) continue;
    out[s.promotionId] = (out[s.promotionId] ?? 0) + weeklyStaffWage(s.wagePerMonth);
  }
  return out;
}

/** Plătește personalul: scade salariile săptămânii din banii fiecărei promoții. */
export function payStaff(promotions: readonly Promotion[], staff: readonly StaffMember[]): { promotions: Promotion[]; paid: Record<string, number> } {
  const paid = staffPayroll(staff);
  return {
    paid,
    promotions: promotions.map((p) => {
      const amount = paid[p.id];
      return amount ? { ...p, money: p.money - amount } : p;
    }),
  };
}

/** Angajează un membru liber la salariul cerut. */
export function hireStaff(staff: readonly StaffMember[], staffId: string, promotionId: string): StaffMember[] {
  return staff.map((s) => (s.id === staffId && s.promotionId === undefined ? { ...s, promotionId, wagePerMonth: staffAskingWage(s) } : s));
}

/** Concediază: membrul devine liber; compensația = 4 săptămâni de salariu. */
export function fireStaff(staff: readonly StaffMember[], staffId: string): { staff: StaffMember[]; severance: number; promotionId?: string } {
  const member = staff.find((s) => s.id === staffId);
  if (!member?.promotionId) return { staff: [...staff], severance: 0 };
  const { promotionId: _p, wagePerMonth: _w, ...free } = member;
  return {
    staff: staff.map((s) => (s.id === staffId ? free : s)),
    severance: weeklyStaffWage(member.wagePerMonth ?? 0) * STAFF.severanceWeeks,
    promotionId: member.promotionId,
  };
}

/**
 * Promoțiile AI (inclusiv filialele AI) care nu au pe nimeni într-un rol angajează cel mai bun membru liber al
 * rolului, dacă au `>= 6` salarii lunare în bani (filialele: banii mamei). În ordinea prestigiului.
 */
export function aiHireStaff(promotions: readonly Promotion[], staff: readonly StaffMember[], playerPromotionId: string): StaffMember[] {
  let next = [...staff];
  const playerFamily = (p: Promotion) => p.id === playerPromotionId || p.parentId === playerPromotionId;
  const moneyOf = (p: Promotion) => (p.parentId ? (promotions.find((x) => x.id === p.parentId)?.money ?? 0) : p.money);
  for (const p of promotions.filter((x) => !playerFamily(x)).toSorted((a, b) => b.prestige - a.prestige)) {
    for (const role of ['Referee', 'PlayByPlay', 'Colour', 'RoadAgent'] as const) {
      if (next.some((s) => s.promotionId === p.id && s.role === role)) continue;
      const pick = next
        .filter((s) => s.promotionId === undefined && s.role === role)
        .toSorted((a, b) => roleScore(b) - roleScore(a))
        .find((s) => moneyOf(p) >= staffAskingWage(s) * STAFF.affordMonths);
      if (pick) next = hireStaff(next, pick.id, p.id);
    }
  }
  return next;
}

/** Membrii unei promoții care nu (mai) există devin liberi (pachete, salvări vechi). */
export function freeOrphans(staff: readonly StaffMember[], promotions: readonly Pick<Promotion, 'id'>[]): StaffMember[] {
  const ids = new Set(promotions.map((p) => p.id));
  return staff.map((s) => {
    if (s.promotionId === undefined || ids.has(s.promotionId)) return s;
    const { promotionId: _p, wagePerMonth: _w, ...free } = s;
    return free;
  });
}

/**
 * Anul nou pentru personal: toți îmbătrânesc cu 1 an. Tinerii (până la 35) câștigă 0-2 puncte de skill, cei de la 55
 * pierd 0-2. De la 62 de ani se retrag cu șansa `(vârsta - 60) × 10%` (la 75 sigur) și dispar din listă;
 * AI-ul își angajează apoi înlocuitori (`aiHireStaff`). Funcție pură (cu `rng`).
 */
export function ageStaff(staff: readonly StaffMember[], rng: Rng = Math.random): { staff: StaffMember[]; retired: StaffMember[] } {
  const retired: StaffMember[] = [];
  const next: StaffMember[] = [];
  for (const m of staff) {
    const age = m.age + 1;
    if (age >= STAFF.retireAt || (age >= STAFF.retireFrom && rng() < (age - 60) * STAFF.retirePerYear)) {
      retired.push(m);
      continue;
    }
    const change = age <= STAFF.growUntil ? Math.floor(rng() * 3) : age >= STAFF.declineFrom ? -Math.floor(rng() * 3) : 0;
    next.push({ ...m, age, skill: Math.max(0, Math.min(100, m.skill + change)) });
  }
  return { staff: next, retired };
}
