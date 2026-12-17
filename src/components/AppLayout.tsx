import { companySize, rosterStatus, SIZE_LABELS } from '@/engine/sizeEngine';
import { CalendarArrowUp, CheckCircle2, CircleDashed, CircleSlash, Clapperboard } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { Button } from '@/components/ui/button';
import { formatDate, nextShow } from '@/engine/calendar';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { selectSchedule, selectPlayerPromotion, selectTodayShow, useGameStore } from '@/store/gameStore';

const NAV = [
  { to: '/roster', label: 'Roster' },
  { to: '/booker', label: 'Booker' },
  { to: '/results', label: 'Results' },
  { to: '/titles', label: 'Titles' },
  { to: '/feuds', label: 'Feuds' },
  { to: '/contracts', label: 'Contracts' },
  { to: '/developmental', label: 'Developmental' },
  { to: '/staff', label: 'Staff' },
  { to: '/schools', label: 'Schools' },
  { to: '/scouting', label: 'Scouting' },
  { to: '/finances', label: 'Finances' },
  { to: '/broadcasting', label: 'Media' },
  { to: '/world', label: 'World' },
  { to: '/history', label: 'History' },
  { to: '/hall-of-fame', label: 'Hall of Fame' },
  { to: '/editor', label: 'Editor' },
  { to: '/save', label: 'Save' },
] as const;

export function AppLayout() {
  const day = useGameStore((s) => s.currentDay);
  const promotion = useGameStore(selectPlayerPromotion);
  const promotions = useGameStore((s) => s.promotions);
  const contracts = useGameStore((s) => s.contracts);
  const wrestlers = useGameStore((s) => s.wrestlers);
  // Mărimea companiei: câți wrestleri are (cu filialele) față de minimul mărimii.
  const roster = useMemo(
    () => (promotion ? rosterStatus(promotion, promotions, contracts, wrestlers) : { count: 0, minimum: 0 }),
    [promotion, promotions, contracts, wrestlers],
  );
  const todayShow = useGameStore(selectTodayShow);
  const schedule = useGameStore(selectSchedule);
  const next = useMemo(() => nextShow(day, schedule), [day, schedule]);
  const advanceDay = useGameStore((s) => s.advanceDay);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(t);
  }, [flash]);

  const showToday = next?.daysLeft === 0;
  const label = (type: string) => (type === 'PPV' ? 'PPV' : 'Show');
  // Programul are 1-3 show-uri TV pe săptămână plus PPV-urile; statusul arată show-ul de azi sau următorul.
  const status = todayShow
    ? { text: 'Show done today', icon: CheckCircle2, className: 'text-emerald-400' }
    : showToday && next
      ? { text: next.type === 'PPV' ? 'PPV tonight' : 'Show day today', icon: Clapperboard, className: 'text-amber-300' }
      : next
        ? {
            text: `${next.ppv ? next.ppv.name : label(next.type)} on ${next.day} (in ${next.daysLeft} day${next.daysLeft === 1 ? '' : 's'})`,
            icon: CircleDashed,
            className: 'text-muted-foreground',
          }
        : { text: 'No show scheduled', icon: CircleSlash, className: 'text-muted-foreground' };
  const StatusIcon = status.icon;

  function handleAdvance() {
    if (
      showToday &&
      !todayShow &&
      !window.confirm("Today is show day and the show hasn't been run. Skip today's show?")
    ) {
      return;
    }
    const result = advanceDay();
    if (result.weekEnded) {
      const expired = result.expired.length > 0 ? ` · contract expired: ${result.expired.join(', ')}` : '';
      const signed = result.aiSigned.length > 0 ? ` · signed elsewhere: ${result.aiSigned.join(', ')}` : '';
      setFlash(`New week · paid ${formatMoney(result.payroll)} in wages${expired}${signed}`);
    }
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-3 px-6 py-3">
          <div className="text-base font-semibold">{promotion?.name ?? 'No promotion'}</div>

          <dl className="flex items-center gap-6 text-sm">
            <HeaderStat label="Date" value={formatDate(day)} />
            <HeaderStat
              label="Budget"
              value={formatMoney(promotion?.money ?? 0)}
              valueClass={(promotion?.money ?? 0) < 0 ? 'text-red-400' : undefined}
            />
            <HeaderStat label="Prestige" value={String(promotion?.prestige ?? 0)} />
            <HeaderStat
              label="Size"
              value={promotion ? `${SIZE_LABELS[companySize(promotion)]}${roster.count < roster.minimum ? ` · roster ${roster.count}/${roster.minimum}` : ""}` : "—"}
              valueClass={roster.count < roster.minimum ? "text-red-400" : undefined}
            />
          </dl>

          <div className="ml-auto flex items-center gap-3">
            {flash && <span className="text-xs text-muted-foreground">{flash}</span>}
            <span className={cn('inline-flex items-center gap-1.5 text-xs', status.className)}>
              <StatusIcon className="size-3.5" />
              {status.text}
            </span>
            <Button onClick={handleAdvance}>
              <CalendarArrowUp /> Advance Day
            </Button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl flex-wrap gap-1 px-6 pb-2">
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
