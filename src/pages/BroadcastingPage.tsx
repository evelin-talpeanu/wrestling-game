import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCalendar } from '@/engine/calendar';
import {
  freeRegions,
  MEDIA,
  MEDIA_PARTNERS,
  OWN_MEDIA,
  partnerRegions,
  partnerType,
  quoteDeal,
  regionReach,
  SPONSORS,
  SPONSORSHIP,
  sponsorOffers,
} from '@/engine/broadcastEngine';
import { regionName } from '@/engine/regionEngine';
import { formatMoney } from '@/lib/format';
import { selectCurrentWeek, selectPlayerPromotion, useGameStore } from '@/store/gameStore';
import {
  DEAL_MONTHS,
  MEDIA_PARTNER_IDS,
  MEDIA_TYPES,
  type DealMonths,
  type MediaPartnerId,
  type MediaType,
  type RegionId,
} from '@/types/game';

const TYPE_LABELS: Record<MediaType, string> = { TV: 'TV channel', Streaming: 'Streaming service', PPV: 'PPV distributor' };

function lengthLabel(months: DealMonths): string {
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`;
  const years = months / 12;
  return `${years} year${years === 1 ? '' : 's'}`;
}

function feeLabel(type: MediaType, fee: number): string {
  return type === 'PPV' ? `${formatMoney(fee)} per buy` : `${formatMoney(fee)} per TV show`;
}

/** Parteneri media negociați pe regiuni și durate, plus sponsori (Faza 17). */
export function BroadcastingPage() {
  const promotion = useGameStore(selectPlayerPromotion);
  const promotions = useGameStore((s) => s.promotions);
  const week = useGameStore(selectCurrentWeek);
  const signMediaDeal = useGameStore((s) => s.signMediaDeal);
  const signSponsor = useGameStore((s) => s.signSponsor);

  const [partnerId, setPartnerId] = useState<MediaPartnerId>('Metro');
  const [picked, setPicked] = useState<RegionId[]>([]);
  const [months, setMonths] = useState<DealMonths>(12);
  const [error, setError] = useState<string | null>(null);

  const free = useMemo(
    () => (promotion ? freeRegions(partnerId, promotion, promotions) : []),
    [partnerId, promotion, promotions],
  );
  const sponsorList = useMemo(
    () => (promotion ? sponsorOffers(promotion, promotions, week) : []),
    [promotion, promotions, week],
  );
  if (!promotion) return null;

  const partner = MEDIA_PARTNERS[partnerId];
  const regions = picked.filter((r) => free.includes(r));
  const quote = quoteDeal(partnerId, regions, months, promotion.prestige);
  const deals = promotion.mediaDeals ?? [];
  const sponsors = promotion.sponsors ?? [];

  /** De ce nu se poate alege o regiune. */
  function blockedReason(region: RegionId): string | undefined {
    if (free.includes(region)) return undefined;
    const holder = promotions.find(
      (p) => p.id !== promotion?.id && (p.mediaDeals ?? []).some((d) => d.partnerId === partnerId && d.regions.includes(region)),
    );
    if (holder) return `airs ${holder.name}`;
    return `you already have a ${partnerType(partnerId) === 'PPV' ? 'PPV' : partnerType(partnerId)} deal there`;
  }

  function choosePartner(id: MediaPartnerId) {
    setPartnerId(id);
    setPicked([]);
    setError(null);
  }

  function handleSign() {
    const result = signMediaDeal(partnerId, regions, months);
    setError(result);
    if (!result) setPicked([]);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Media deals</h1>
        <p className="text-sm text-muted-foreground">
          TV channels and streaming services pay for every TV show in the regions they carry you; PPV distributors pay
          per buy. The better known the partner and the bigger the regions, the more they pay. Without a deal, TV shows
          go on your own stream ({OWN_MEDIA.perPrestigeCube} × (prestige / 10)³ + rating × {OWN_MEDIA.perRating}) and you sell PPVs
          yourself ({formatMoney(OWN_MEDIA.ppvShare)} per buy, fewer buys).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your deals</CardTitle>
        </CardHeader>
        <CardContent>
          {deals.length === 0 ? (
            <p className="text-sm text-muted-foreground">No media deals yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Partner</TableHead>
                  <TableHead>Regions</TableHead>
                  <TableHead>Pays</TableHead>
                  <TableHead>Min. rating</TableHead>
                  <TableHead>Warnings</TableHead>
                  <TableHead>Until</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deals.map((d) => {
                  const type = partnerType(d.partnerId);
                  return (
                    <TableRow key={d.id}>
                      <TableCell>
                        <div className="font-medium">{MEDIA_PARTNERS[d.partnerId].name}</div>
                        <div className="text-xs text-muted-foreground">
                          {TYPE_LABELS[type]} · {lengthLabel(d.months)}
                        </div>
                      </TableCell>
                      <TableCell>{d.regions.map(regionName).join(', ')}</TableCell>
                      <TableCell className="tabular-nums">{feeLabel(type, d.fee)}</TableCell>
                      <TableCell>{type === 'PPV' ? '–' : d.minRating}</TableCell>
                      <TableCell>{type === 'PPV' ? '–' : `${d.strikes} / ${MEDIA.maxStrikes}`}</TableCell>
                      <TableCell>{formatCalendar(d.endWeek)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Negotiate</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="flex flex-wrap items-end gap-4">
            <label className="space-y-1.5">
              <span className="block font-medium">Partner</span>
              <select
                aria-label="Media partner"
                className="h-9 rounded-md border bg-transparent px-2"
                value={partnerId}
                onChange={(e) => {
                  const id = MEDIA_PARTNER_IDS.find((p) => p === e.target.value);
                  if (id) choosePartner(id);
                }}
              >
                {MEDIA_TYPES.map((type) => (
                  <optgroup key={type} label={TYPE_LABELS[type]}>
                    {MEDIA_PARTNER_IDS.filter((id) => partnerType(id) === type).map((id) => (
                      <option key={id} value={id}>
                        {MEDIA_PARTNERS[id].name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="block font-medium">Length</span>
              <select
                aria-label="Deal length"
                className="h-9 rounded-md border bg-transparent px-2"
                value={months}
                onChange={(e) => setMonths(DEAL_MONTHS.find((m) => m === Number(e.target.value)) ?? 12)}
              >
                {DEAL_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {lengthLabel(m)} (×{MEDIA.durationFactor[m]})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="text-muted-foreground">
            {TYPE_LABELS[partner.type]} · fame {partner.fame} · needs prestige {partner.minPrestige}
            {partner.type === 'PPV' ? '' : ` · minimum rating ${partner.minRating}`} · available in{' '}
            {partnerRegions(partnerId).map(regionName).join(', ')}
          </p>

          <div className="flex flex-wrap gap-3">
            {partnerRegions(partnerId).map((r) => {
              const reason = blockedReason(r);
              return (
                <label key={r} className={`flex items-center gap-2 rounded-md border px-3 py-1.5 ${reason ? 'opacity-50' : ''}`}>
                  <input
                    type="checkbox"
                    disabled={reason !== undefined}
                    checked={regions.includes(r)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, r] : picked.filter((x) => x !== r))}
                  />
                  {regionName(r)}
                  {reason && <span className="text-xs text-muted-foreground">({reason})</span>}
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <span>
              {regions.length === 0
                ? 'Pick the regions you want.'
                : quote === undefined
                  ? `${partner.name} wants a promotion with prestige ${partner.minPrestige}.`
                  : `Offer: ${feeLabel(partner.type, quote)} · ${Math.round(regionReach(regions) * 100)}% of the world market`}
            </span>
            <Button variant="outline" disabled={quote === undefined} onClick={handleSign}>
              Sign deal
            </Button>
          </div>
          {error && <p className="text-red-400">{error}</p>}
          <p className="text-xs text-muted-foreground">
            In each region you can have one TV channel, one streaming service and one PPV distributor; each partner
            carries one promotion per region. Short deals pay more per show, long ones lock the money in. A TV show
            rated under a TV or streaming partner's minimum is a warning; the {MEDIA.maxStrikes}rd ends that deal.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sponsors</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {sponsors.length === 0 ? (
            <p className="text-muted-foreground">No sponsors yet.</p>
          ) : (
            <ul className="space-y-1">
              {sponsors.map((s) => (
                <li key={s.sponsorId}>
                  <span className="font-medium">{SPONSORS[s.sponsorId].name}</span> · {formatMoney(s.weeklyPay)} a week ·
                  until {formatCalendar(s.endWeek)}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Up to {SPONSORSHIP.maxPerPromotion} sponsors for {SPONSORSHIP.weeks} weeks. They pay at the end of each week
            and walk away if your prestige falls {SPONSORSHIP.leaveMargin} points under what they ask for.
          </p>
          {sponsors.length < SPONSORSHIP.maxPerPromotion && sponsorList.length > 0 && (
            <ul className="divide-y rounded-md border">
              {sponsorList.map((s) => (
                <li key={s.sponsorId} className="flex items-center gap-3 px-3 py-2">
                  <span className="w-44 font-medium">{SPONSORS[s.sponsorId].name}</span>
                  <span className="text-muted-foreground">needs prestige {SPONSORS[s.sponsorId].minPrestige}</span>
                  <span className="ml-auto tabular-nums">{formatMoney(s.weeklyPay)} / week</span>
                  <Button size="sm" variant="outline" onClick={() => setError(signSponsor(s.sponsorId))}>
                    Sign
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
