import {
  MEDIA_PARTNER_IDS,
  SPONSOR_IDS,
  type BroadcastSource,
  type DealMonths,
  type MediaDeal,
  type MediaPartnerId,
  type MediaType,
  type Promotion,
  type RegionId,
  type ShowType,
  type SponsorId,
  type Sponsorship,
} from '@/types/game';
import { MEDIA, MEDIA_PARTNERS, OWN_MEDIA, REGIONS, SPONSORS, SPONSORSHIP } from './balance';
import { homeRegion } from './regionEngine';

export { MEDIA, MEDIA_PARTNERS, OWN_MEDIA, SPONSORS, SPONSORSHIP } from './balance';

export function partnerType(id: MediaPartnerId): MediaType {
  return MEDIA_PARTNERS[id].type;
}

export function partnerRegions(id: MediaPartnerId): readonly RegionId[] {
  return MEDIA_PARTNERS[id].regions;
}

/** Săptămânile acoperite de un contract de `months` luni. */
export function monthsToWeeks(months: DealMonths): number {
  return Math.round((months * 52) / 12);
}

/** Cât cântăresc regiunile (suma ponderilor de piață, toată lumea = 1). */
export function regionReach(regions: readonly RegionId[]): number {
  return regions.reduce((sum, r) => sum + REGIONS[r].weight, 0);
}

function dealsOf(promotion: Promotion): MediaDeal[] {
  return promotion.mediaDeals ?? [];
}

/**
 * Regiunile pe care un partener i le mai poate oferi unei promoții: cele în care partenerul e prezent, minus cele
 * pe care le difuzează deja altei promoții și minus cele în care promoția are deja un contract de același tip.
 */
export function freeRegions(partnerId: MediaPartnerId, promotion: Promotion, promotions: readonly Promotion[]): RegionId[] {
  const type = partnerType(partnerId);
  const takenByOthers = new Set(
    promotions
      .filter((p) => p.id !== promotion.id)
      .flatMap((p) => dealsOf(p).filter((d) => d.partnerId === partnerId).flatMap((d) => d.regions)),
  );
  const ownCovered = new Set(dealsOf(promotion).filter((d) => partnerType(d.partnerId) === type).flatMap((d) => d.regions));
  return partnerRegions(partnerId).filter((r) => !takenByOthers.has(r) && !ownCovered.has(r));
}

/**
 * Oferta unui partener pentru regiunile alese. TV / streaming: taxa pe show TV =
 * `baseFee × notorietate/100 × reach × (0.5 + prestige/100) × durată`, rotunjită la $100.
 * PPV: $ pe cumpărare = `ppvShare × notorietate/100 × durată` (minim $8). `undefined` dacă prestigiul e prea mic.
 */
export function quoteDeal(
  partnerId: MediaPartnerId,
  regions: readonly RegionId[],
  months: DealMonths,
  prestige: number,
): number | undefined {
  const p = MEDIA_PARTNERS[partnerId];
  if (prestige < p.minPrestige || regions.length === 0) return undefined;
  const duration = MEDIA.durationFactor[months];
  if (p.type === 'PPV') return Math.max(15, Math.round(MEDIA.ppvShare * (p.fame / 100) * duration));
  const fee = MEDIA.baseFee[p.type] * (p.fame / 100) * regionReach(regions) * Math.pow(prestige / 100, MEDIA.prestigeExponent) * duration;
  return Math.round(fee / 1000) * 1000;
}

/** Semnează un contract media; returnează eroarea sau promoția nouă. */
export function signMediaDeal(
  promotion: Promotion,
  promotions: readonly Promotion[],
  partnerId: MediaPartnerId,
  regions: readonly RegionId[],
  months: DealMonths,
  week: number,
): Promotion | string {
  if (regions.length === 0) return 'Pick at least one region.';
  const free = new Set(freeRegions(partnerId, promotion, promotions));
  if (regions.some((r) => !free.has(r))) return 'One of those regions is not available.';
  const fee = quoteDeal(partnerId, regions, months, promotion.prestige);
  if (fee === undefined) return `${MEDIA_PARTNERS[partnerId].name} wants a more prestigious promotion.`;
  const deal: MediaDeal = {
    id: `${partnerId}-${week}-${regions.join('-')}`,
    partnerId,
    regions: [...regions],
    months,
    fee,
    minRating: MEDIA_PARTNERS[partnerId].minRating,
    startWeek: week,
    endWeek: week + monthsToWeeks(months) - 1,
    strikes: 0,
  };
  return { ...promotion, mediaDeals: [...dealsOf(promotion), deal] };
}

/** Cumpărările PPV printr-un distribuitor: cererea PPV × 3 × notorietate/100 × reach. */
export function ppvBuysFor(deal: MediaDeal, ppvDemand: number): number {
  return Math.round(ppvDemand * MEDIA.ppvBuysPerReach * (MEDIA_PARTNERS[deal.partnerId].fame / 100) * regionReach(deal.regions));
}

/**
 * Banii de difuzare ai unui show. TV: suma taxelor contractelor TV și de streaming (fără niciunul: streamingul
 * propriu). PPV: cumpărările prin distribuitori (fără niciunul: vândut singur, mai puțin). House show: nimic.
 */
export function broadcastIncome(
  type: ShowType,
  promotion: Promotion,
  rating: number,
  ppvDemand: number,
): { amount: number; source: BroadcastSource; ppvBuys?: number } {
  if (type === 'House') return { amount: 0, source: 'None' };
  const deals = dealsOf(promotion);
  if (type === 'PPV') {
    const ppvDeals = deals.filter((d) => partnerType(d.partnerId) === 'PPV');
    if (ppvDeals.length === 0) {
      const ppvBuys = Math.round(ppvDemand * OWN_MEDIA.ppvBuysFactor);
      return { amount: ppvBuys * OWN_MEDIA.ppvShare, source: 'Own', ppvBuys };
    }
    const ppvBuys = ppvDeals.reduce((sum, d) => sum + ppvBuysFor(d, ppvDemand), 0);
    const amount = ppvDeals.reduce((sum, d) => sum + ppvBuysFor(d, ppvDemand) * d.fee, 0);
    return { amount, source: 'Deals', ppvBuys };
  }
  const tvDeals = deals.filter((d) => partnerType(d.partnerId) !== 'PPV');
  if (tvDeals.length === 0) {
    return { amount: Math.round(OWN_MEDIA.perPrestigeCube * Math.pow(promotion.prestige / 10, 3) + rating * OWN_MEDIA.perRating), source: 'Own' };
  }
  return { amount: tvDeals.reduce((sum, d) => sum + d.fee, 0), source: 'Deals' };
}

/** După un show TV: fiecare contract TV / streaming cu rating minim nerespectat primește un avertisment. */
export function applyTvRating(promotion: Promotion, type: ShowType, rating: number): Promotion {
  if (type !== 'TV' || !promotion.mediaDeals) return promotion;
  const deals = promotion.mediaDeals
    .map((d) => (partnerType(d.partnerId) !== 'PPV' && rating < d.minRating ? { ...d, strikes: d.strikes + 1 } : d))
    .filter((d) => d.strikes < MEDIA.maxStrikes);
  return { ...promotion, mediaDeals: deals };
}

/** Ofertele de sponsorizare disponibile (sponsori liberi, prestigiu suficient). */
export function sponsorOffers(promotion: Promotion, promotions: readonly Promotion[], week: number): Sponsorship[] {
  const taken = new Set(promotions.flatMap((p) => (p.sponsors ?? []).map((s) => s.sponsorId)));
  return SPONSOR_IDS.filter((id) => !taken.has(id) && promotion.prestige >= SPONSORS[id].minPrestige).map((id) => ({
    sponsorId: id,
    weeklyPay: SPONSORS[id].weeklyPay,
    endWeek: week + SPONSORSHIP.weeks - 1,
  }));
}

/** Semnează un sponsor (cel mult `maxPerPromotion`). */
export function signSponsor(
  promotion: Promotion,
  promotions: readonly Promotion[],
  sponsorId: SponsorId,
  week: number,
): Promotion | string {
  if ((promotion.sponsors ?? []).length >= SPONSORSHIP.maxPerPromotion) return `At most ${SPONSORSHIP.maxPerPromotion} sponsors.`;
  const offer = sponsorOffers(promotion, promotions, week).find((s) => s.sponsorId === sponsorId);
  if (!offer) return 'That sponsor is not available.';
  return { ...promotion, sponsors: [...(promotion.sponsors ?? []), offer] };
}

export interface WeeklyBroadcastOutcome {
  promotion: Promotion;
  sponsorIncome: number;
  expiredDeals: MediaPartnerId[];
  lostSponsors: SponsorId[];
}

/**
 * Finalul săptămânii `week`: sponsorii plătesc, apoi pleacă dacă le-a expirat contractul sau dacă prestigiul a
 * scăzut sub minimul lor (minus `leaveMargin`); contractele media expirate se încheie.
 */
export function weeklyBroadcasting(promotion: Promotion, week: number): WeeklyBroadcastOutcome {
  const sponsors = promotion.sponsors ?? [];
  const sponsorIncome = sponsors.reduce((sum, s) => sum + s.weeklyPay, 0);
  const keep = sponsors.filter(
    (s) => s.endWeek > week && promotion.prestige >= SPONSORS[s.sponsorId].minPrestige - SPONSORSHIP.leaveMargin,
  );
  const lostSponsors = sponsors.filter((s) => !keep.includes(s)).map((s) => s.sponsorId);
  let next: Promotion = { ...promotion, money: promotion.money + sponsorIncome };
  if (sponsors.length > 0) next = { ...next, sponsors: keep };
  const deals = promotion.mediaDeals ?? [];
  const expiredDeals = deals.filter((d) => d.endWeek <= week).map((d) => d.partnerId);
  if (expiredDeals.length > 0) next = { ...next, mediaDeals: deals.filter((d) => d.endWeek > week) };
  return { promotion: next, sponsorIncome, lostSponsors, expiredDeals };
}

/**
 * AI-ul (la începutul săptămânii `week`), în ordinea prestigiului: pentru fiecare tip de partener (TV, streaming,
 * PPV) fără contract, semnează pe un an oferta cea mai bună pentru regiunea ei de bază (restul lumii rămâne liber); apoi
 * sponsorul liber care plătește cel mai mult, dacă are loc.
 */
export function aiBroadcastDeals(promotions: readonly Promotion[], playerPromotionId: string, week: number): Promotion[] {
  let all = [...promotions];
  // Filialele (developmental) nu semnează parteneri media sau sponsori: folosesc streamingul propriu.
  const order = all.filter((p) => p.id !== playerPromotionId && p.parentId === undefined).toSorted((a, b) => b.prestige - a.prestige);
  for (const ai of order) {
    let p = all.find((x) => x.id === ai.id) ?? ai;
    for (const type of ['TV', 'Streaming', 'PPV'] as const) {
      if (dealsOf(p).some((d) => partnerType(d.partnerId) === type)) continue;
      const current = p;
      const best = MEDIA_PARTNER_IDS.filter((id) => partnerType(id) === type)
        .map((id) => {
          const home = homeRegion(current);
          const regions = freeRegions(id, current, all).filter((r) => r === home);
          const fee = quoteDeal(id, regions, 12, current.prestige);
          // PPV: comparăm după cumpărări × taxă la o cerere de referință.
          const value = fee === undefined ? -1 : type === 'PPV' ? fee * MEDIA_PARTNERS[id].fame * regionReach(regions) : fee;
          return { id, regions, value };
        })
        .filter((o) => o.value > 0)
        .toSorted((a, b) => b.value - a.value)[0];
      if (best) {
        const signed = signMediaDeal(p, all, best.id, best.regions, 12, week);
        if (typeof signed !== 'string') p = signed;
      }
    }
    if ((p.sponsors ?? []).length < SPONSORSHIP.maxPerPromotion) {
      const offer = sponsorOffers(p, all, week).toSorted((a, b) => b.weeklyPay - a.weeklyPay)[0];
      if (offer) p = { ...p, sponsors: [...(p.sponsors ?? []), offer] };
    }
    const updated = p;
    all = all.map((x) => (x.id === updated.id ? updated : x));
  }
  return all;
}
