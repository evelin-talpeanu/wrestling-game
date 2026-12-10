import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/utils';
import { useGameStore } from '@/store/gameStore';

const NAV = [
  { to: '/roster', label: 'Roster', enabled: true },
  { to: '/booker', label: 'Booker', enabled: true },
  { to: '/results', label: 'Results', enabled: true },
  { to: '/finances', label: 'Finances', enabled: false },
] as const;

export function AppLayout() {
  const week = useGameStore((s) => s.currentWeek);
  const promotion = useGameStore((s) => s.promotions.find((p) => p.id === s.playerPromotionId));

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card/60">
        <div className="mx-auto flex max-w-7xl items-center gap-8 px-6 py-3">
          <div className="leading-tight">
            <div className="text-base font-semibold">{promotion?.name ?? 'No promotion'}</div>
            <div className="text-xs text-muted-foreground">
              Week {week}
              {promotion && <> · Prestige {promotion.prestige} · ${promotion.money.toLocaleString('en-US')}</>}
            </div>
          </div>
          <nav className="flex gap-1">
            {NAV.map((item) =>
              item.enabled ? (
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
              ) : (
                <span
                  key={item.to}
                  title="Coming in a later phase"
                  className="cursor-not-allowed rounded-md px-3 py-1.5 text-sm text-muted-foreground/50"
                >
                  {item.label}
                </span>
              ),
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-6">
        <Outlet />
      </main>
    </div>
  );
}
