import { Ticket } from 'lucide-react';
import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { nextShow } from '@/engine/calendar';
import { baseDemand, bestVenue, ECONOMY, financeFor, referencePrice, showProfit, starPower, VENUES } from '@/engine/economyEngine';
import { SIZE } from '@/engine/balance';
import { showMerchFactor } from '@/engine/merchEngine';
import { companySize } from '@/engine/sizeEngine';
import { homeRegion, localize } from '@/engine/regionEngine';
import { formatMoney } from '@/lib/format';
import { selectPlayerPromotion, selectSchedule, useGameStore } from '@/store/gameStore';
import { VENUE_IDS, type VenueId } from '@/types/game';

const AUTO = 'auto';

/** Sala și prețul biletului pentru show-ul în lucru, cu o estimare a încasărilor (Faza 16). */
export function VenueCard() {
  const booking = useGameStore((s) => s.booking);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const day = useGameStore((s) => s.currentDay);
  const promotion = useGameStore(selectPlayerPromotion);
  const schedule = useGameStore(selectSchedule);
  const setVenue = useGameStore((s) => s.setVenue);
  const setTicketPrice = useGameStore((s) => s.setTicketPrice);
  const next = useMemo(() => nextShow(day, schedule), [day, schedule]);

  const estimate = useMemo(() => {
    if (!promotion) return undefined;
    const type = next?.type ?? 'TV';
    const region = next?.ppv?.region ?? homeRegion(promotion);
    const star = starPower(booking, localize(wrestlers, region));
    const base = baseDemand(promotion.prestige, star, type);
    const ref = referencePrice(promotion.prestige);
    const recommended = bestVenue(base, star, type, ref);
    const venueId = booking.venueId ?? recommended;
    const raw = financeFor(venueId, booking.ticketPrice ?? ref, base, star, type, 0, ref);
    // Producția în dolari vine din mărimea companiei, merchandise-ul din nivelul ei (ca la show-ul real).
    const finance = { ...raw, production: Math.round(raw.production * SIZE.production[companySize(promotion)]), merch: Math.round(raw.merch * showMerchFactor(promotion)) };
    return { recommended, finance, ref };
  }, [promotion, next, booking, wrestlers]);

  if (!estimate) return null;
  const { recommended, finance, ref } = estimate;

  return (
    <Card>
      <CardContent className="space-y-3 text-sm">
        <div className="flex items-center gap-2 font-medium">
          <Ticket className="size-4" /> Venue and tickets
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <label className="space-y-1.5">
            <span className="block font-medium">Venue</span>
            <select
              aria-label="Venue"
              className="h-9 rounded-md border bg-transparent px-2"
              value={booking.venueId ?? AUTO}
              onChange={(e) => setVenue(VENUE_IDS.find((v) => v === e.target.value))}
            >
              <option value={AUTO}>Recommended ({VENUES[recommended].name})</option>
              {VENUE_IDS.map((v: VenueId) => (
                <option key={v} value={v}>
                  {VENUES[v].name} · {VENUES[v].capacity.toLocaleString('en-US')} seats · {formatMoney(VENUES[v].rent)} rent
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="block font-medium">Ticket price ($)</span>
            <Input
              aria-label="Ticket price"
              type="number"
              className="w-28"
              min={ECONOMY.minPrice}
              max={ECONOMY.maxPrice}
              value={booking.ticketPrice ?? ref}
              onChange={(e) => setTicketPrice(e.target.value === '' ? undefined : Number(e.target.value))}
            />
          </label>
        </div>
        <p className="text-muted-foreground">
          Expected crowd {finance.attendance.toLocaleString('en-US')} / {finance.capacity.toLocaleString('en-US')}
          {finance.demand > finance.capacity ? ` (${finance.demand.toLocaleString('en-US')} wanted in: sold out)` : ''} ·
          tickets {formatMoney(finance.tickets)} · merch {formatMoney(finance.merch)} · production{' '}
          {formatMoney(finance.production)} · rent {formatMoney(finance.venueRent)} ·{' '}
          <span className="font-medium text-foreground">{formatMoney(showProfit(finance))} before TV money and wages</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Demand comes from prestige and the star power of the card (its four most popular names, in the show's region),
          bigger for a PPV. Higher prices sell fewer tickets. Each fan also buys merchandise.
        </p>
      </CardContent>
    </Card>
  );
}
