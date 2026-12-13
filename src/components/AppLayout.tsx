import { CalendarArrowUp, CheckCircle2, CircleDashed } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { Button } from '@/components/ui/button';
import { toCalendar } from '@/engine/calendar';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { selectPlayerPromotion, selectWeekShow, useGameStore } from '@/store/gameStore';

const NAV = [
  { to: '/roster', label: 'Roster' },
  { to: '/booker', label: 'Booker' },
  { to: '/results', label: 'Results' },
  { to: '/history', label: 'History' },
  { to: '/save', label: 'Save' },
] as const;

export function AppLayout() {
  const week = useGameStore((s) => s.currentWeek);
  const promotion = useGameStore(selectPlayerPromotion);
  const weekShow = useGameStore(selectWeekShow);
  const advanceWeek = useGameStore((s) => s.advanceWeek);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(t);
  }, [flash]);

  const { year, week: weekOfYear } = toCalendar(week);

  function handleAdvance() {
    if (
      !weekShow &&
      !window.confirm('No show has been run this week. Skip it? Exclusive contracts will still be paid.')
    ) {
      return;
    }
    const payroll = advanceWeek();
    setFlash(`Paid ${formatMoney(payroll)} in wages`);
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-3 px-6 py-3">
          <div className="text-base font-semibold">{promotion?.name ?? 'No promotion'}</div>

          <dl className="flex items-center gap-6 text-sm">
            <HeaderStat label="Date" value={`Week ${weekOfYear}, Year ${year}`} />
            <HeaderStat
              label="Budget"
              value={formatMoney(promotion?.money ?? 0)}
              valueClass={(promotion?.money ?? 0) < 0 ? 'text-red-400' : undefined}
            />
            <HeaderStat label="Prestige" value={String(promotion?.prestige ?? 0)} />
          </dl>

          <div className="ml-auto flex items-center gap-3">
            {flash && <span className="text-xs text-muted-foreground">{flash}</span>}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-xs',
                weekShow ? 'text-emerald-400' : 'text-muted-foreground',
              )}
            >
              {weekShow ? <CheckCircle2 className="size-3.5" /> : <CircleDashed className="size-3.5" />}
              {weekShow ? 'Show done' : 'Show not run'}
            </span>
            <Button onClick={handleAdvance}>
              <CalendarArrowUp /> Advance Week
            </Button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 px-6 pb-2">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted',
                  isActive ? 'bg-muted text-foreground' : 'text-muted-foreground',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-6">
        <Outlet />
      </main>
    </div>
  );
}

function HeaderStat({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="leading-tight">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('font-medium tabular-nums', valueClass)}>{value}</dd>
    </div>
  );
}
