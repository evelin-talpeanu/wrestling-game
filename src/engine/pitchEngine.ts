import type { Feud, Segment, Show, Stipulation, Title, Wrestler } from '@/types/game';
import type { Pitch, PitchStatus } from '@/types/pitch';
import type { Rng } from '@/types/simulation';
import { PITCHES } from './balance';
import { feudMembers, isActive } from './feudEngine';

export { PITCHES };

/** Câte propuneri închise se păstrează (istoric). */
const CLOSED_KEPT = 30;

export function trustOf(trust: Readonly<Record<string, number>> | undefined, wrestlerId: string): number {
  return trust?.[wrestlerId] ?? PITCHES.trust.start;
}

export function trustLabel(t: number): string {
  if (t >= 85) return 'Trusts you completely';
  if (t >= PITCHES.highTrust) return 'Trusts you';
  if (t > PITCHES.lowTrust) return 'Neutral';
  if (t > 10) return 'Doubts you';
  return 'No trust left';
}

/** Factorul din cererea salarială: încredere 100 → ×0.9, 0 → ×1.1. */
export function trustWageFactor(t: number): number {
  return 1 - (t - PITCHES.trust.start) * PITCHES.wagePerTrust;
}

/** Stipulația pe care o vrea un wrestler, după stilul lui. */
export function favouriteStipulation(w: Wrestler): Stipulation {
  const { brawling, technical, aerial } = w.inRing;
  if (aerial >= brawling && aerial >= technical && aerial >= 60) return 'Ladder';
  if (technical >= brawling && technical >= 60) return 'SubmissionMatch';
  if (brawling >= 70) return 'Hardcore';
  return 'Cage';
}

export interface PitchInput {
  week: number;
  /** Wrestlerii din rosterul jucătorului (cu contract), neretrași. */
  roster: readonly Wrestler[];
  feuds: readonly Feud[];
  /** Titlurile jucătorului. */
  titles: readonly Title[];
  pitches: readonly Pitch[];
  /** Perechile de rivali recunoscuți (Faza W2), ca `a|b` sortat; un rival preferat pentru feud. */
  rivals?: ReadonlySet<string>;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Ideea unui wrestler, dacă are una potrivită acum. */
function ideaFor(w: Wrestler, input: PitchInput, taken: ReadonlySet<string>): Omit<Pitch, 'id' | 'week' | 'expiresWeek' | 'status'> | undefined {
  const active = input.feuds.filter(isActive);
  const myFeud = active.find((f) => f.wrestlerIds.includes(w.id));
  const busy = new Set(active.flatMap(feudMembers));
  const healthy = input.roster.filter((x) => !x.injury && x.id !== w.id);

  // În feud fierbinte: un meci cu stipulația lui.
  if (myFeud && myFeud.heat >= PITCHES.stipulationHeat) {
    const rival = myFeud.wrestlerIds.find((id) => id !== w.id);
    if (rival && healthy.some((x) => x.id === rival)) return { wrestlerId: w.id, kind: 'Stipulation', targetId: rival, stipulation: favouriteStipulation(w) };
  }
  // O șansă la un titlu individual al cărui campion nu e mult mai popular.
  const title = input.titles
    .filter((t) => t.tier !== 'Tag' && t.holderIds.length === 1 && !t.holderIds.includes(w.id) && !taken.has(`title:${t.id}`))
    .filter((t) => {
      const champ = input.roster.find((x) => x.id === t.holderIds[0]);
      return champ && !champ.injury && w.popularity >= champ.popularity - PITCHES.titleShotGap;
    })
    .toSorted((a, b) => b.prestige - a.prestige)[0];
  if (title) return { wrestlerId: w.id, kind: 'TitleShot', titleId: title.id, targetId: title.holderIds[0] as string };
  // Momentum sau gimmick slab: vrea un turn.
  if (w.momentum < PITCHES.turnMomentum || (w.gimmick?.rating ?? 50) < PITCHES.turnGimmick) return { wrestlerId: w.id, kind: 'Turn' };
  // Fără feud: vrea un feud, de preferat cu un rival recunoscut, altfel cu cel mai popular adversar liber de aliniere opusă.
  if (!myFeud) {
    const free = healthy.filter((x) => !busy.has(x.id) && !taken.has(`feud:${pairKey(w.id, x.id)}`));
    const rival =
      free.find((x) => input.rivals?.has(pairKey(w.id, x.id))) ??
      free.filter((x) => x.alignment !== w.alignment).toSorted((a, b) => b.popularity - a.popularity)[0];
    if (rival) return { wrestlerId: w.id, kind: 'Feud', targetId: rival.id };
  }
  return undefined;
}

/**
 * Propunerile noi ale săptămânii: fiecare wrestler sănătos din roster, cu moral `>= 35` și fără o propunere
 * deschisă sau promisă, vine cu o idee cu șansa 4% (+3% cu momentum `>= 60`). Cel mult 2 noi pe săptămână
 * și 4 deschise în total. Fiecare așteaptă răspuns 2 săptămâni.
 */
export function generatePitches(input: PitchInput, rng: Rng = Math.random): Pitch[] {
  const pending = input.pitches.filter((p) => p.status === 'Open' || p.status === 'Accepted');
  const open = pending.filter((p) => p.status === 'Open').length;
  const room = Math.min(PITCHES.maxNewPerWeek, PITCHES.maxOpen - open);
  if (room <= 0) return [];
  const busy = new Set(pending.map((p) => p.wrestlerId));
  const taken = new Set(
    pending.flatMap((p) => [
      ...(p.titleId ? [`title:${p.titleId}`] : []),
      ...(p.kind === 'Feud' && p.targetId ? [`feud:${pairKey(p.wrestlerId, p.targetId)}`] : []),
    ]),
  );
  const out: Pitch[] = [];
  for (const w of input.roster) {
    if (out.length >= room) break;
    if (w.injury || w.retired || busy.has(w.id) || w.morale < PITCHES.minMorale) continue;
    const chance = PITCHES.chance + (w.momentum >= PITCHES.hotMomentum ? PITCHES.hotChance : 0);
    if (rng() >= chance) continue;
    const idea = ideaFor(w, input, taken);
    if (!idea) continue;
    if (idea.titleId) taken.add(`title:${idea.titleId}`);
    if (idea.kind === 'Feud' && idea.targetId) taken.add(`feud:${pairKey(w.id, idea.targetId)}`);
    out.push({ ...idea, id: `pitch-${input.week}-${w.id}`, week: input.week, expiresWeek: input.week + PITCHES.answerWeeks - 1, status: 'Open' });
  }
  return out;
}

/** Schimbarea de încredere și de moral pentru un wrestler, când propunerea lui își schimbă starea. */
export interface PitchEffect {
  wrestlerId: string;
  trust: number;
  morale: number;
}

const EFFECTS: Partial<Record<PitchStatus, { trust: number; morale: number }>> = {
  Done: { trust: PITCHES.trust.done, morale: PITCHES.morale.done },
  Flopped: { trust: PITCHES.trust.flopped, morale: 0 },
  Declined: { trust: PITCHES.trust.declined, morale: PITCHES.morale.declined },
  Expired: { trust: PITCHES.trust.expired, morale: 0 },
  Broken: { trust: PITCHES.trust.broken, morale: PITCHES.morale.broken },
};

export function effectOf(p: Pitch): PitchEffect | undefined {
  const e = EFFECTS[p.status];
  return e ? { wrestlerId: p.wrestlerId, ...e } : undefined;
}

/** Răspunsul jucătorului: o propunere deschisă devine promisă (de livrat în 4 săptămâni) sau refuzată. */
export function answerPitch(pitches: readonly Pitch[], id: string, accept: boolean, week: number): { pitches: Pitch[]; effect?: PitchEffect } {
  let effect: PitchEffect | undefined;
  const next = pitches.map((p) => {
    if (p.id !== id || p.status !== 'Open') return p;
    const updated: Pitch = accept ? { ...p, status: 'Accepted', dueWeek: week + PITCHES.deliverWeeks - 1 } : { ...p, status: 'Declined' };
    effect = effectOf(updated);
    return updated;
  });
  return { pitches: next, ...(effect ? { effect } : {}) };
}

/** Segmentul din show care livrează o propunere promisă. */
export function deliveringSegment(p: Pitch, show: Show): Segment | undefined {
  return show.segments.find((s) => {
    if (s.rating === undefined || !s.participantIds.includes(p.wrestlerId)) return false;
    switch (p.kind) {
      case 'Feud':
        return p.targetId !== undefined && s.participantIds.includes(p.targetId);
      case 'TitleShot':
        return s.type === 'Match' && s.titleId === p.titleId;
      case 'Turn':
        return s.type === 'Angle' && s.angleType === 'Turn' && s.turnId === p.wrestlerId;
      case 'Stipulation':
        return s.type === 'Match' && s.stipulation === p.stipulation && p.targetId !== undefined && s.participantIds.includes(p.targetId);
    }
  });
}

/**
 * După un show al jucătorului: propunerile promise livrate în show se închid. Cu nota segmentului `>= 60`
 * sunt Done (încredere +10, moral +5), altfel Flopped (încredere -3).
 */
export function resolvePitches(pitches: readonly Pitch[], show: Show): { pitches: Pitch[]; effects: PitchEffect[] } {
  const effects: PitchEffect[] = [];
  const next = pitches.map((p) => {
    if (p.status !== 'Accepted') return p;
    const seg = deliveringSegment(p, show);
    if (!seg || seg.rating === undefined) return p;
    const updated: Pitch = { ...p, status: seg.rating >= PITCHES.goodRating ? 'Done' : 'Flopped', rating: seg.rating };
    const e = effectOf(updated);
    if (e) effects.push(e);
    return updated;
  });
  return { pitches: next, effects };
}

/**
 * Final de săptămână: propunerile fără răspuns după termen expiră (încredere -2), cele promise și nelivrate
 * devin promisiuni încălcate (încredere -8, moral -4). Cele ale wrestlerilor plecați din roster dispar.
 * Se păstrează ultimele 30 de propuneri închise.
 */
export function expirePitches(pitches: readonly Pitch[], finishedWeek: number, roster: ReadonlySet<string>): { pitches: Pitch[]; effects: PitchEffect[] } {
  const effects: PitchEffect[] = [];
  const next = pitches
    .filter((p) => roster.has(p.wrestlerId) || (p.status !== 'Open' && p.status !== 'Accepted'))
    .map((p) => {
      let updated = p;
      if (p.status === 'Open' && finishedWeek >= p.expiresWeek) updated = { ...p, status: 'Expired' };
      else if (p.status === 'Accepted' && p.dueWeek !== undefined && finishedWeek >= p.dueWeek) updated = { ...p, status: 'Broken' };
      if (updated !== p) {
        const e = effectOf(updated);
        if (e) effects.push(e);
      }
      return updated;
    });
  const live = next.filter((p) => p.status === 'Open' || p.status === 'Accepted');
  const closed = next.filter((p) => p.status !== 'Open' && p.status !== 'Accepted').slice(-CLOSED_KEPT);
  return { pitches: [...closed, ...live], effects };
}

/** Aplică efectele: încrederea (0-100) și moralul wrestlerilor. */
export function applyPitchEffects(
  trust: Readonly<Record<string, number>> | undefined,
  wrestlers: readonly Wrestler[],
  effects: readonly PitchEffect[],
): { trust: Record<string, number>; wrestlers: Wrestler[] } {
  const nextTrust: Record<string, number> = { ...trust };
  const morale = new Map<string, number>();
  for (const e of effects) {
    nextTrust[e.wrestlerId] = Math.max(0, Math.min(100, trustOf(nextTrust, e.wrestlerId) + e.trust));
    morale.set(e.wrestlerId, (morale.get(e.wrestlerId) ?? 0) + e.morale);
  }
  const nextWrestlers = wrestlers.map((w) => {
    const m = morale.get(w.id);
    return m ? { ...w, morale: Math.max(0, Math.min(100, w.morale + m)) } : w;
  });
  return { trust: nextTrust, wrestlers: nextWrestlers };
}

/** Moralul săptămânal din încredere: +1 de la 75, -1 sub 25, pentru wrestlerii din roster. */
export function trustMorale(trust: Readonly<Record<string, number>> | undefined, wrestlers: readonly Wrestler[], roster: ReadonlySet<string>): Wrestler[] {
  return wrestlers.map((w) => {
    if (!roster.has(w.id)) return w;
    const t = trustOf(trust, w.id);
    const d = t >= PITCHES.highTrust ? 1 : t < PITCHES.lowTrust ? -1 : 0;
    return d === 0 ? w : { ...w, morale: Math.max(0, Math.min(100, w.morale + d)) };
  });
}

/** Textul unei propuneri. */
export function pitchText(p: Pitch, nameOf: (id: string) => string, titleName: (id: string) => string): string {
  const me = nameOf(p.wrestlerId);
  switch (p.kind) {
    case 'Feud':
      return `${me} wants a storyline with ${nameOf(p.targetId ?? '')}.`;
    case 'TitleShot':
      return `${me} wants a shot at the ${titleName(p.titleId ?? '')} (held by ${nameOf(p.targetId ?? '')}).`;
    case 'Turn':
      return `${me} feels stuck and wants to turn.`;
    case 'Stipulation':
      return `${me} wants to settle things with ${nameOf(p.targetId ?? '')} in a ${p.stipulation === 'SubmissionMatch' ? 'Submission' : p.stipulation} match.`;
  }
}
