import { creativeHeatFactor } from './creativeEngine';
import { expectationHeat } from './rivalryEngine';
import type { Feud, Segment, Show, Wrestler } from '@/types/game';
import { FEUDS, STORYLINE } from './balance';

export { FEUDS } from './balance';

function clampHeat(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function isActive(feud: Feud): boolean {
  return feud.endedWeek === undefined;
}

/** Cele două tabere ale unui storyline (Faza 11): fiecare rival cu aliații lui. */
export function feudSides(feud: Feud): [string[], string[]] {
  const [a, b] = feud.wrestlerIds;
  return [[a, ...(feud.allies?.[0] ?? [])], [b, ...(feud.allies?.[1] ?? [])]];
}

/** Toți wrestlerii implicați într-un storyline (rivali și aliați). */
export function feudMembers(feud: Feud): string[] {
  return feudSides(feud).flat();
}

/**
 * Feud-ul activ prezent în segment: cel puțin câte un membru din fiecare tabără (rivalii sau aliații lor).
 * Fără aliați, asta înseamnă ambii rivali, ca înainte.
 */
export function feudForSegment(segment: Segment, feuds: readonly Feud[]): Feud | undefined {
  return feuds.find((f) => {
    if (!isActive(f)) return false;
    const [a, b] = feudSides(f);
    return a.some((id) => segment.participantIds.includes(id)) && b.some((id) => segment.participantIds.includes(id));
  });
}

/** Feud-ul activ al unui wrestler (ca rival sau aliat), dacă are unul. */
export function activeFeudOf(wrestlerId: string, feuds: readonly Feud[]): Feud | undefined {
  return feuds.find((f) => isActive(f) && feudMembers(f).includes(wrestlerId));
}

export function feudModifier(feud: Feud): number {
  return feud.heat / FEUDS.bonusDivisor;
}

/** Erorile pentru pornirea unui feud nou (listă goală = ok). Un wrestler poate avea un singur feud activ. */
export function validateNewFeud(
  wrestlerIds: readonly string[],
  feuds: readonly Feud[],
  wrestlers: readonly Wrestler[],
): string[] {
  const [a, b] = wrestlerIds;
  if (wrestlerIds.length !== 2 || a === undefined || b === undefined) return ['Pick two wrestlers.'];
  if (a === b) return ['Pick two different wrestlers.'];
  const errors: string[] = [];
  for (const id of [a, b]) {
    const w = wrestlers.find((x) => x.id === id);
    if (!w) errors.push('Unknown wrestler.');
    else if (activeFeudOf(id, feuds)) errors.push(`${w.name} is already in a feud.`);
  }
  return errors;
}

export function createFeud(id: string, promotionId: string, wrestlerIds: [string, string], week: number): Feud {
  return { id, promotionId, wrestlerIds, heat: FEUDS.startHeat, startedWeek: week };
}

export function endFeud(feud: Feud, week: number): Feud {
  return isActive(feud) ? { ...feud, endedWeek: week } : feud;
}

/** Feud-urile active ale rivalilor care au plecat se încheie în `week`; aliații care au plecat ies din storyline. */
export function endFeudsOf(feuds: readonly Feud[], leftIds: ReadonlySet<string>, week: number): Feud[] {
  return feuds.map((f) => {
    if (f.wrestlerIds.some((id) => leftIds.has(id))) return endFeud(f, week);
    if (!f.allies || !feudMembers(f).some((id) => leftIds.has(id))) return f;
    const [a, b] = f.allies;
    return { ...f, allies: [a.filter((id) => !leftIds.has(id)), b.filter((id) => !leftIds.has(id))] };
  });
}

/** Erorile pentru adăugarea unui aliat în tabăra `side` (0 sau 1) a unui storyline. */
export function validateAlly(feud: Feud, side: 0 | 1, wrestlerId: string, feuds: readonly Feud[]): string[] {
  if (!isActive(feud)) return ['The storyline has ended.'];
  if (activeFeudOf(wrestlerId, feuds)) return ['That wrestler is already in a storyline.'];
  if ((feud.allies?.[side] ?? []).length >= STORYLINE.maxAlliesPerSide) {
    return [`A side has at most ${STORYLINE.maxAlliesPerSide} allies.`];
  }
  return [];
}

/** Schimbarea de heat produsă de un segment simulat dintre rivali. */
export function segmentHeatChange(segment: Segment): number {
  const rating = segment.rating ?? 0;
  if (segment.type === 'Angle') {
    return FEUDS.angleHeat + (rating >= FEUDS.goodAngleRating ? FEUDS.goodAngleBonus : 0);
  }
  if (rating >= FEUDS.goodMatchRating) return FEUDS.goodMatchHeat;
  if (rating < FEUDS.badMatchRating) return FEUDS.badMatchHeat;
  return 0;
}

/**
 * După show: fiecare segment cu ambii rivali schimbă heat-ul feud-ului și primește o notă.
 * Funcție pură.
 */
export function applyShowHeat(
  show: Show,
  feuds: readonly Feud[],
  wrestlers: readonly Wrestler[],
  creativeEnergy?: number,
): { show: Show; feuds: Feud[] } {
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  let next: Feud[] = [...feuds];

  const segments = show.segments.map((segment) => {
    const feud = next.find((f) => f.id === feudForSegment(segment, next)?.id);
    if (!feud || segment.rating === undefined) return segment;
    // Faza W2: un feud reluat se compară cu amintirea rivalității.
    const expected = expectationHeat(feud, segment);
    // Faza W4: o echipă creativă obosită construiește storyline-urile mai încet (doar câștigurile).
    const raw = segmentHeatChange(segment) + expected.change;
    const change = raw > 0 ? Math.round(raw * creativeHeatFactor(creativeEnergy)) : raw;
    const updated: Feud = { ...feud, heat: clampHeat(feud.heat + change) };
    next = next.map((f) => (f.id === updated.id ? updated : f));
    const [a, b] = feud.wrestlerIds.map(nameOf);
    const note =
      change > 0
        ? `The feud between ${a} and ${b} heated up (+${change} heat).`
        : change < 0
          ? `The feud between ${a} and ${b} cooled off (${change} heat).`
          : `The feud between ${a} and ${b} held steady.`;
    return { ...segment, notes: [...(segment.notes ?? []), ...(expected.note ? [expected.note] : []), note] };
  });

  return { show: { ...show, segments }, feuds: next };
}

/**
 * Final de săptămână: feud-urile active care n-au apărut în show-ul săptămânii pierd heat;
 * cele ajunse la 0 se încheie în săptămâna respectivă.
 * Cu `promotionId`, sunt atinse doar feud-urile acelei promoții (fiecare promoție are show-ul ei).
 */
export function weeklyFeudDecay(
  feuds: readonly Feud[],
  weekShows: Show | readonly Show[] | undefined,
  week: number,
  promotionId?: string,
): Feud[] {
  const shows: readonly Show[] = weekShows === undefined ? [] : Array.isArray(weekShows) ? weekShows : [weekShows];
  const featured = new Set(
    shows.flatMap((sh) => sh.segments).flatMap((s) => {
      const f = feudForSegment(s, feuds);
      return f ? [f.id] : [];
    }),
  );
  return feuds.map((f) => {
    if (promotionId !== undefined && f.promotionId !== promotionId) return f;
    if (!isActive(f) || featured.has(f.id)) return f;
    const heat = clampHeat(f.heat - FEUDS.weeklyDecay);
    return heat === 0 ? { ...f, heat, endedWeek: week } : { ...f, heat };
  });
}
