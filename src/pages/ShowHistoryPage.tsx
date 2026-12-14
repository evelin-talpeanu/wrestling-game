import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { RatingBadge } from '@/components/RatingBadge';
import { SegmentResultList, ShowFinances } from '@/components/ShowCard';
import { formatCalendar } from '@/engine/calendar';
import { formatMoney, formatSignedMoney } from '@/lib/format';
import { showCosts, showProfit } from '@/lib/show';
import { cn } from '@/lib/utils';
import { useGameStore } from '@/store/gameStore';

export function ShowHistoryPage() {
  const history = useGameStore((s) => s.showHistory);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  if (history.length === 0) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Show History</h1>
        <p className="text-muted-foreground">
          No shows yet.{' '}
          <Link to="/booker" className="text-foreground underline underline-offset-4">
            Book your first one
          </Link>
          .
        </p>
      </div>
    );
  }

  const newestFirst = history.toReversed();
  const totalProfit = history.reduce((sum, s) => sum + showProfit(s), 0);
  const avgRating = Math.round(history.reduce((sum, s) => sum + (s.overallRating ?? 0), 0) / history.length);
  const best = history.reduce((a, b) => ((b.overallRating ?? 0) > (a.overallRating ?? 0) ? b : a));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Show History</h1>

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Summary label="Shows" value={String(history.length)} />
        <Summary label="Average rating" value={String(avgRating)} />
        <Summary label="Best show" value={`${best.overallRating ?? 0} · ${best.name}`} />
        <Summary
          label="Total profit"
          value={formatSignedMoney(totalProfit)}
          valueClass={totalProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}
        />
      </dl>

      <div className="space-y-2">
        {newestFirst.map((show) => {
          const profit = showProfit(show);
          return (
            <details key={show.id} className="group rounded-lg border bg-card">
              <summary className="flex cursor-pointer list-none items-center gap-4 p-4 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                <RatingBadge rating={show.overallRating ?? 0} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {show.name}
                    {show.type && show.type !== 'TV' && (
                      <span className="ml-2 rounded border px-1.5 py-0.5 text-xs text-muted-foreground">{show.type}</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatCalendar(show.week)} · {show.segments.length} segment{show.segments.length === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="hidden text-right text-sm sm:block">
                  <div className="text-muted-foreground">
                    {formatMoney(show.revenue ?? 0)} − {formatMoney(showCosts(show))}
                  </div>
                </div>
                <div
                  className={cn(
                    'w-28 text-right font-semibold tabular-nums',
                    profit >= 0 ? 'text-emerald-400' : 'text-red-400',
                  )}
                >
                  {formatSignedMoney(profit)}
                </div>
              </summary>
              <div className="space-y-4 border-t p-4">
                <ShowFinances show={show} className="max-w-md" />
                <SegmentResultList show={show} nameOf={nameOf} />
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

function Summary({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 truncate text-lg font-semibold tabular-nums', valueClass)}>{value}</dd>
    </div>
  );
}
