import { REGION_IDS, type Contract, type Promotion, type RegionId, type Wrestler } from '@/types/game';
import { REGIONAL, REGIONS } from './balance';

export { REGIONAL, REGIONS } from './balance';

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function regionName(region: RegionId): string {
  return REGIONS[region].name;
}

/** Regiunea de bază a unei promoții (lipsă = NorthAmerica). */
export function homeRegion(promotion: Pick<Promotion, 'region'>): RegionId {
  return promotion.region ?? REGIONAL.defaultRegion;
}

export function areNeighbors(a: RegionId, b: RegionId): boolean {
  return (REGIONS[a].neighbors as readonly RegionId[]).includes(b);
}

/** Popularitatea unui wrestler într-o regiune (o regiune fără valoare = popularitatea globală). */
export function popularityIn(wrestler: Wrestler, region: RegionId): number {
  return wrestler.regionalPopularity?.[region] ?? wrestler.popularity;
}

/** Popularitatea globală = media ponderată (după mărimea pieței) a regiunilor. */
export function overallPopularity(wrestler: Wrestler): number {
  if (!wrestler.regionalPopularity) return wrestler.popularity;
  return clamp(REGION_IDS.reduce((sum, r) => sum + popularityIn(wrestler, r) * REGIONS[r].weight, 0));
}

function withMap(wrestler: Wrestler, map: Record<RegionId, number>): Wrestler {
  const next = { ...wrestler, regionalPopularity: map };
  return { ...next, popularity: overallPopularity(next) };
}

function fullMap(wrestler: Wrestler): Record<RegionId, number> {
  return Object.fromEntries(REGION_IDS.map((r) => [r, popularityIn(wrestler, r)])) as Record<RegionId, number>;
}

/** Joc nou: harta pornește din regiunea de acasă (acasă mai cunoscut, departe mai puțin). */
export function seedRegionalPopularity(wrestler: Wrestler, home: RegionId): Wrestler {
  const map = Object.fromEntries(
    REGION_IDS.map((r) => {
      const offset = r === home ? REGIONAL.seedHome : areNeighbors(home, r) ? REGIONAL.seedNeighbor : REGIONAL.seedFar;
      return [r, clamp(wrestler.popularity + offset)];
    }),
  ) as Record<RegionId, number>;
  return withMap(wrestler, map);
}

/** Înainte de show: fiecare wrestler „are” popularitatea din regiunea show-ului. */
export function localize(wrestlers: readonly Wrestler[], region: RegionId): Wrestler[] {
  return wrestlers.map((w) => {
    const local = popularityIn(w, region);
    return local === w.popularity ? w : { ...w, popularity: local };
  });
}

/**
 * După show: schimbarea de popularitate (față de versiunea localizată) se aplică doar regiunii show-ului,
 * iar popularitatea globală se recalculează. Wrestlerii fără schimbare își păstrează valorile.
 */
export function globalize(original: readonly Wrestler[], after: readonly Wrestler[], region: RegionId): Wrestler[] {
  const byId = new Map(original.map((w) => [w.id, w]));
  return after.map((w) => {
    const before = byId.get(w.id);
    if (!before) return w;
    const delta = w.popularity - popularityIn(before, region);
    if (delta === 0 && w.popularity === before.popularity && w.regionalPopularity === before.regionalPopularity) return w;
    // Restul câmpurilor (oboseală, moral...) vin din `after`; popularitatea și harta din `before`.
    const restored = { ...w, popularity: before.popularity, regionalPopularity: before.regionalPopularity };
    if (delta === 0) return restored;
    const map = fullMap(restored);
    map[region] = clamp(map[region] + delta);
    return withMap(restored, map);
  });
}

/** Final de săptămână: popularitatea se răspândește încet spre regiunile vecine mai puțin populare. */
export function spreadPopularity(wrestlers: readonly Wrestler[]): Wrestler[] {
  return wrestlers.map((w) => {
    if (!w.regionalPopularity) return w;
    const map = fullMap(w);
    const next = { ...map };
    let changed = false;
    for (const r of REGION_IDS) {
      const best = Math.max(...(REGIONS[r].neighbors as readonly RegionId[]).map((n) => map[n]));
      const gain = Math.round((best - map[r]) * REGIONAL.spreadRate);
      if (gain > 0) {
        next[r] = clamp(map[r] + gain);
        changed = true;
      }
    }
    return changed ? withMap(w, next) : w;
  });
}

/** Joc nou: fiecare wrestler pornește de acasă = regiunea promoției cu care are contract (agenții liberi: implicit). */
export function seedRegions(
  wrestlers: readonly Wrestler[],
  contracts: readonly Contract[],
  promotions: readonly Promotion[],
): Wrestler[] {
  return wrestlers.map((w) => {
    const promotionId = contracts.find((c) => c.wrestlerId === w.id)?.promotionId;
    const promotion = promotions.find((p) => p.id === promotionId);
    return seedRegionalPopularity(structuredClone(w), promotion ? homeRegion(promotion) : REGIONAL.defaultRegion);
  });
}