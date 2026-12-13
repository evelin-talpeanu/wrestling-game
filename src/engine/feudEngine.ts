import type { Feud, Segment, Show, Wrestler } from '@/types/game';

/** Constantele pentru feud-uri (CLAUDE.md §8, Faza 4). */
export const FEUDS = {
  startHeat: 20,
  /** Bonus de rating = heat / 10 → între 0 și +10. */
  bonusDivisor: 10,
  /** Angle cu ambii rivali: +10 heat, plus încă +5 dacă angle-ul are nota >= 70. */
  angleHeat: 10,
  goodAngleRating: 70,
  goodAngleBonus: 5,
  /** Meci între rivali: +5 heat dacă nota >= 60, -5 dacă nota < 40. */
  goodMatchRating: 60,
  goodMatchHeat: 5,
  badMatchRating: 40,
  badMatchHeat: -5,
  /** La final de săptămână, un feud absent din show pierde 5 heat; la 0 se încheie. */
  weeklyDecay: 5,
} as const;

function clampHeat(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function isActive(feud: Feud): boolean {
  return feud.endedWeek === undefined;
}

/** Feud-ul activ în care sunt ambii rivali din segment (cel mult unul, vezi validateNewFeud). */
export function feudForSegment(segment: Segment, feuds: readonly Feud[]): Feud | undefined {
  return feuds.find((f) => isActive(f) && f.wrestlerIds.every((id) => segment.participantIds.includes(id)));
}

/** Feud-ul activ al unui wrestler, dacă are unul. */
export function activeFeudOf(wrestlerId: string, feuds: readonly Feud[]): Feud | undefined {
  return feuds.find((f) => isActive(f) && f.wrestlerIds.includes(wrestlerId));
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

/** Feud-urile active ale wrestlerilor care au plecat se încheie în `week`. */
export function endFeudsOf(feuds: readonly Feud[], leftIds: ReadonlySet<string>, week: number): Feud[] {
  return feuds.map((f) => (f.wrestlerIds.some((id) => leftIds.has(id)) ? endFeud(f, week) : f));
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
): { show: Show; feuds: Feud[] } {
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  let next: Feud[] = [...feuds];

  const segments = show.segments.map((segment) => {
    const feud = next.find((f) => f.id === feudForSegment(segment, next)?.id);
    if (!feud || segment.rating === undefined) return segment;
    const change = segmentHeatChange(segment);
    const updated: Feud = { ...feud, heat: clampHeat(feud.heat + change) };
    next = next.map((f) => (f.id === updated.id ? updated : f));
    const [a, b] = feud.wrestlerIds.map(nameOf);
    const note =
      change > 0
        ? `The feud between ${a} and ${b} heated up (+${change} heat).`
        : change < 0
          ? `The feud between ${a} and ${b} cooled off (${change} heat).`
          : `The feud between ${a} and ${b} held steady.`;
    return { ...segment, notes: [...(segment.notes ?? []), note] };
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
  weekShow: Show | undefined,
  week: number,
  promotionId?: string,
): Feud[] {
  const featured = new Set(
    (weekShow?.segments ?? []).flatMap((s) => {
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
