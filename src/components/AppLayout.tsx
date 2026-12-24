import { companySize, rosterStatus, SIZE_LABELS } from '@/engine/sizeEngine';
import {
  Binoculars,
  Briefcase,
  CalendarArrowUp,
  CheckCircle2,
  CircleDashed,
  CircleSlash,
  Clapperboard,
  FileSignature,
  Flame,
  Globe,
  GraduationCap,
  History,
  Landmark,
  LayoutDashboard,
  Medal,
  PencilRuler,
  Save,
  Sprout,
  TriangleAlert,
  Trophy,
  Tv,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { Button } from '@/components/ui/button';
import { formatDate, nextShow } from '@/engine/calendar';
import { downloadSave } from '@/lib/downloadSave';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { selectSchedule, selectPlayerPromotion, selectTodayShow, useGameStore } from '@/store/gameStore';
import { useSaveStatus } from '@/store/saveStatus';

// Meniul pe grupe, ca biroul din TEW: ce faci săptămânal sus, administrarea și lumea mai jos.
interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: '', items: [{ to: '/office', label: 'Office', icon: LayoutDashboard }] },
  {
    label: 'Booking',
    items: [
      { to: '/booker', label: 'Booker', icon: Clapperboard },
      { to: '/results', label: 'Results', icon: Trophy },
      { to: '/feuds', label: 'Storylines', icon: Flame },
      { to: '/titles', label: 'Titles', icon: Medal },
      { to: '/history', label: 'Show history', icon: History },
    ],
  },
  {
    label: 'Talent',
    items: [
      { to: '/roster', label: 'Roster', icon: Users },
      { to: '/contracts', label: 'Contracts', icon: FileSignature },
      { to: '/scouting', label: 'Scouting', icon: Binoculars },
      { to: '/developmental', label: 'Developmental', icon: Sprout },
      { to: '/schools', label: 'Schools', icon: GraduationCap },
      { to: '/staff', label: 'Staff', icon: Briefcase },
    ],
  },
  {
    label: 'Business',
    items: [
      { to: '/finances', label: 'Finances', icon: Wallet },
      { to: '/broadcasting', label: 'Media & sponsors', icon: Tv },
    ],
  },
  {
    label: 'World',
    items: [
      { to: '/world', label: 'News & companies', icon: Globe },
      { to: '/hall-of-fame', label: 'Hall of Fame', icon: Landmark },
    ],
  },
  {
    label: 'Game',
    items: [
      { to: '/save', label: 'Save & load', icon: Save },
      { to: '/editor', label: 'Editor', icon: PencilRuler },
    ],
  },
];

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
  const saveFailed = useSaveStatus((s) => s.failed);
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
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col overflow-y-auto border-r bg-background md:flex">
        <div className="px-5 py-4 text-base font-semibold">{promotion?.name ?? 'No promotion'}</div>
        <nav aria-label="Main" className="flex flex-col gap-4 px-3 pb-6">
          {NAV_GROUPS.map((group) => (
            <div key={group.label || 'home'} className="flex flex-col gap-0.5">
              {group.label && <div className="px-2 pb-1 text-xs font-medium text-muted-foreground">{group.label}</div>}
              {group.items.map((item) => (
                <SideLink key={item.to} {...item} />
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
          {saveFailed && (
            <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-red-400/40 bg-red-950 px-6 py-2 text-sm text-red-200">
              <span className="inline-flex min-w-0 flex-1 basis-60 items-center gap-2">
                <TriangleAlert className="size-4 shrink-0" />
                Your progress is not being saved: the browser storage is full or blocked. Export your save before you close the game.
              </span>
              <Button size="sm" variant="outline" onClick={downloadSave}>
                Export save
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-3">
            <div className="text-base font-semibold md:hidden">{promotion?.name ?? 'No promotion'}</div>
            <dl className="flex flex-wrap items-center gap-6 text-sm">
              <HeaderStat label="Date" value={formatDate(day)} />
              <HeaderStat
                label="Budget"
                value={formatMoney(promotion?.money ?? 0)}
                valueClass={(promotion?.money ?? 0) < 0 ? 'text-red-400' : undefined}
              />
              <HeaderStat label="Prestige" value={String(promotion?.prestige ?? 0)} />
              <HeaderStat
                label="Size"
                value={promotion ? `${SIZE_LABELS[companySize(promotion)]}${roster.count < roster.minimum ? ` · roster ${roster.count}/${roster.minimum}` : ''}` : '—'}
                valueClass={roster.count < roster.minimum ? 'text-red-400' : undefined}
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
          {/* Pe ecrane înguste meniul lateral dispare; grupele devin un rând derulabil. */}
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
            {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted',
                    isActive ? 'bg-muted text-foreground' : 'text-muted-foreground',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-7xl px-6 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function SideLink({ to, label, icon: Icon }: { to: string; label: string; icon: LucideIcon }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors hover:bg-muted active:scale-[0.98]',
          isActive ? 'bg-muted text-foreground' : 'text-muted-foreground',
        )
      }
    >
      <Icon className="size-4 shrink-0" />
      {label}
    </NavLink>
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
