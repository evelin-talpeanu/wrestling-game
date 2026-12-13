import type { Chemistry, Contract, Feud, FeudStage, Segment, Show, Stable, TagTeam, Wrestler } from '@/types/game';
import { feudForSegment, isActive } from './feudEngine';
import { sidesOf } from './sidesEngine';
import { GIMMICK, STABLES, STORYLINE, TEAMWORK } from './balance';

export { GIMMICK, STABLES, STORYLINE, TEAMWORK } from './balance';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// ─── Storylines ────────────────────────────────────────────────────────────

/** Etapa unui storyline după heat: Build (< 40), Rising (40-69), Climax (70+). */
export function feudStage(feud: Feud): FeudStage {
  if (feud.heat >= STORYLINE.climaxHeat) return 'Climax';
  if (feud.heat >= STORYLINE.risingHeat) return 'Rising';
  return 'Build';
}

export { feudMembers, feudSides } from './feudEngine';

/**
 * Blow-off: meciul care încheie storyline-ul. În etapa Climax `+3`, mai devreme `-3`.
 * Doar pentru meciuri marcate `blowOff` cu ambii rivali.
 */
export function blowOffModifier(segment: Segment, feuds: readonly Feud[]): { modifier: number; note?: string } {
  if (segment.type !== 'Match' || !segment.blowOff) return { modifier: 0 };
  const feud = feuds.find(
    (f) => isActive(f) && f.wrestlerIds.every((id) => segment.participantIds.includes(id)),
  );
  if (!feud) return { modifier: 0 };
  return feudStage(feud) === 'Climax'
    ? { modifier: STORYLINE.blowOffBonus, note: 'A satisfying blow-off to the storyline.' }
    : { modifier: -STORYLINE.earlyBlowOffPenalty, note: 'The blow-off came too soon.' };
}

/** După show: storyline-urile cu un meci de blow-off se încheie în săptămâna show-ului. */
export function endBlownOffFeuds(show: Show, feuds: readonly Feud[]): Feud[] {
  const ended = new Set(
    show.segments
      .filter((s) => s.type === 'Match' && s.blowOff && s.rating !== undefined)
      .flatMap((s) => {
        const f = feudForSegment(s, feuds);
        return f && f.wrestlerIds.every((id) => s.participantIds.includes(id)) ? [f.id] : [];
      }),
  );
  return feuds.map((f) => (ended.has(f.id) && isActive(f) ? { ...f, endedWeek: show.week } : f));
}

// ─── Gimmick-uri ───────────────────────────────────────────────────────────

/** Modificatorul de gimmick al unui segment: media `(rating - 50) / 10` a participanților, limitată la ±3. */
export function gimmickModifier(participants: readonly Wrestler[]): number {
  if (participants.length === 0) return 0;
  const avg = participants.reduce((sum, w) => sum + (w.gimmick.rating - GIMMICK.neutral), 0) / participants.length;
  return clamp(avg / GIMMICK.divisor, -GIMMICK.maxModifier, GIMMICK.maxModifier);
}

/**
 * După show: gimmick-ul fiecărui wrestler apărut se apropie cu 10% de media notelor segmentelor lui.
 * După 52 de săptămâni cu același gimmick, pierde în plus 1 punct la fiecare apariție (se învechește).
 */
export function applyGimmickProgress(show: Show, wrestlers: readonly Wrestler[]): Wrestler[] {
  const ratings = new Map<string, number[]>();
  for (const s of show.segments) {
    if (s.rating === undefined) continue;
    for (const id of s.participantIds) ratings.set(id, [...(ratings.get(id) ?? []), s.rating]);
  }
  return wrestlers.map((w) => {
    const list = ratings.get(w.id);
    if (!list) return w;
    const avg = list.reduce((a, b) => a + b, 0) / list.length;
    const stale = show.week - w.gimmick.sinceWeek > GIMMICK.staleAfterWeeks ? GIMMICK.stalePerShow : 0;
    const rating = clamp(w.gimmick.rating + (avg - w.gimmick.rating) * GIMMICK.follow - stale, 0, 100);
    return { ...w, gimmick: { ...w.gimmick, rating: Math.round(rating * 10) / 10 } };
  });
}

/** Un gimmick nou: pornește de la 40 (publicul trebuie să-l accepte). */
export function newGimmick(name: string, week: number): Wrestler['gimmick'] {
  return { name: name.trim(), rating: GIMMICK.newRating, sinceWeek: week };
}

// ─── Stables ───────────────────────────────────────────────────────────────

/** Grupurile de wrestleri care fac echipă într-un segment: laturile unui meci sau tot angle-ul. */
function groupsOf(segment: Segment): string[][] {
  return segment.type === 'Match' ? sidesOf(segment) : [segment.participantIds];
}

/** Bonusul de facțiune: `+1` pentru fiecare membru în plus pe aceeași latură (sau în același angle), cel mult `+2`. */
export function stableModifier(segment: Segment, stables: readonly Stable[]): { bonus: number; names: string[] } {
  let bonus = 0;
  const names: string[] = [];
  for (const stable of stables) {
    for (const group of groupsOf(segment)) {
      const together = group.filter((id) => stable.memberIds.includes(id)).length;
      if (together >= 2) {
        bonus += (together - 1) * STABLES.bonusPerExtraMember;
        if (!names.includes(stable.name)) names.push(stable.name);
      }
    }
  }
  return { bonus: Math.min(STABLES.maxBonus, bonus), names };
}

/** Facțiunea activă a unui wrestler, dacă are una. */
export function stableOf(wrestlerId: string, stables: readonly Stable[]): Stable | undefined {
  return stables.find((s) => s.memberIds.includes(wrestlerId));
}

/** Erorile pentru o facțiune nouă (listă goală = ok). */
export function validateNewStable(name: string, memberIds: readonly string[], stables: readonly Stable[]): string[] {
  const errors: string[] = [];
  if (name.trim() === '') errors.push('Give the stable a name.');
  if (memberIds.length < STABLES.minMembers || memberIds.length > STABLES.maxMembers) {
    errors.push(`A stable has ${STABLES.minMembers}-${STABLES.maxMembers} members.`);
  }
  if (new Set(memberIds).size !== memberIds.length) errors.push('A wrestler is listed twice.');
  if (memberIds.some((id) => stableOf(id, stables))) errors.push('A wrestler can be in only one stable.');
  return errors;
}

/**
 * Membrii fără contract la promoția facțiunii ies din ea; o facțiune cu mai puțin de 2 membri se desființează.
 */
export function pruneStables(stables: readonly Stable[], contracts: readonly Contract[]): Stable[] {
  const promotionOf = new Map(contracts.map((c) => [c.wrestlerId, c.promotionId]));
  return stables
    .map((s) => ({ ...s, memberIds: s.memberIds.filter((id) => promotionOf.get(id) === s.promotionId) }))
    .filter((s) => s.memberIds.length >= STABLES.minMembers);
}

// ─── Tag team-uri și chimie ────────────────────────────────────────────────

/** Echipa care formează exact o latură a meciului, dacă există. */
function teamForSide(side: readonly string[], tagTeams: readonly TagTeam[]): TagTeam | undefined {
  if (side.length !== 2) return undefined;
  return tagTeams.find((t) => t.wrestlerIds.every((id) => side.includes(id)));
}

/** Bonusul de experiență: pentru fiecare latură care e exact o echipă, `experience / 25` (0-4); cel mai mare contează. */
export function teamExperienceModifier(segment: Segment, tagTeams: readonly TagTeam[]): { bonus: number; team?: TagTeam } {
  if (segment.type !== 'Match') return { bonus: 0 };
  let best: { bonus: number; team?: TagTeam } = { bonus: 0 };
  for (const side of sidesOf(segment)) {
    const team = teamForSide(side, tagTeams);
    if (!team) continue;
    const bonus = (team.experience ?? 0) / TEAMWORK.experienceDivisor;
    if (bonus > best.bonus) best = { bonus, team };
  }
  return best;
}

/** După show: fiecare echipă care a luptat ca latură primește `+5` experiență (cel mult 100). */
export function gainTeamExperience(show: Show, tagTeams: readonly TagTeam[]): TagTeam[] {
  const worked = new Set(
    show.segments
      .filter((s) => s.type === 'Match' && s.rating !== undefined)
      .flatMap((s) => sidesOf(s).flatMap((side) => teamForSide(side, tagTeams)?.id ?? [])),
  );
  return tagTeams.map((t) =>
    worked.has(t.id) ? { ...t, experience: Math.min(100, (t.experience ?? 0) + TEAMWORK.experiencePerMatch) } : t,
  );
}

/**
 * Chimia evoluează (Faza 11): după fiecare meci cu nota `>= 70`, fiecare pereche primește `+1`; cu nota `<= 40`, `-1`.
 * Adversarii (laturi diferite) → chimie `Opponent`, partenerii (aceeași latură) → `TagTeam`.
 * Perechile fără chimie primesc o intrare nouă. Modificatorul rămâne în [-10, +10].
 */
export function evolveChemistry(show: Show, chemistry: readonly Chemistry[]): Chemistry[] {
  let next = [...chemistry];
  const bump = (a: string, b: string, type: Chemistry['type'], step: number) => {
    const i = next.findIndex(
      (c) => c.type === type && ((c.wrestlerAId === a && c.wrestlerBId === b) || (c.wrestlerAId === b && c.wrestlerBId === a)),
    );
    const current = i >= 0 ? next[i] : undefined;
    if (current) {
      const modifier = clamp(current.modifier + step, -10, 10);
      next = next.map((c, j) => (j === i ? { ...c, modifier } : c));
    } else {
      next = [...next, { wrestlerAId: a, wrestlerBId: b, type, modifier: step }];
    }
  };
  for (const s of show.segments) {
    if (s.type !== 'Match' || s.rating === undefined) continue;
    const step =
      s.rating >= TEAMWORK.chemistryGoodRating
        ? TEAMWORK.chemistryStep
        : s.rating <= TEAMWORK.chemistryBadRating
          ? -TEAMWORK.chemistryStep
          : 0;
    if (step === 0) continue;
    const sides = sidesOf(s);
    sides.forEach((side, i) => {
      for (let x = 0; x < side.length; x++) {
        for (let y = x + 1; y < side.length; y++) {
          const a = side[x];
          const b = side[y];
          if (a !== undefined && b !== undefined) bump(a, b, 'TagTeam', step);
        }
      }
      for (const other of sides.slice(i + 1)) {
        for (const a of side) for (const b of other) bump(a, b, 'Opponent', step);
      }
    });
  }
  return next;
}
