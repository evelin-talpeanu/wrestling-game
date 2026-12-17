import { ArrowRight, Clapperboard } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { nextShow } from '@/engine/calendar';
import { weeksRemaining } from '@/engine/contractEngine';
import { formatMoney } from '@/lib/format';
import {
  selectCreativeEnergy,
  selectCurrentWeek,
  selectPlayerPromotion,
  selectSchedule,
  selectTodayShow,
  signedIdsOf,
  useGameStore,
} from '@/store/gameStore';

/** Biroul: pagina de start. Ce urmează, ce cere un răspuns și cum stă compania, cu legături spre ecranele care le rezolvă. */
export function OfficePage() {
  const state = useGameStore();
  const promotion = selectPlayerPromotion(state);
  const week = selectCurrentWeek(state);
  const schedule = selectSchedule(state);
  const todayShow = selectTodayShow(state);
  const next = nextShow(state.currentDay, schedule);
  const energy = selectCreativeEnergy(state);
  const nameOf = useMemo(() => new Map(state.wrestlers.map((w) => [w.id, w.name])), [state.wrestlers]);

  const signed = signedIdsOf(state);
  const roster = state.wrestlers.filter((w) => signed.has(w.id));
  const injured = roster.filter((w) => w.injury);
  const tired = roster.filter((w) => !w.injury && w.fatigue > 60);
  const lowMorale = roster.filter((w) => w.morale < 35);
  const expiring = state.contracts
    .filter((c) => c.promotionId === state.playerPromotionId && weeksRemaining(c, week) <= 4)
    .toSorted((a, b) => a.expiresWeek - b.expiresWeek);
  const requests = Object.keys(state.releaseRequests ?? {});
  const pitches = (state.pitches ?? []).filter((p) => p.status === 'Open');
  const lastShow = state.showHistory.filter((s) => s.type !== 'House').at(-1);
  const news = state.worldNews.slice(-5).toReversed();

  // Ce cere o decizie, în ordinea urgenței; fiecare rând duce la ecranul unde se rezolvă.
  const todo = [
    ...requests.map((id) => ({ key: `r-${id}`, text: `${nameOf.get(id) ?? id} asked to be released`, to: '/contracts' })),
    ...expiring.map((c) => ({
      key: `c-${c.id}`,
      text: `${nameOf.get(c.wrestlerId) ?? c.wrestlerId}: contract ends in ${weeksRemaining(c, week)} wk`,
      to: '/contracts',
    })),
    ...pitches.map((p) => ({ key: `p-${p.id}`, text: `${nameOf.get(p.wrestlerId) ?? p.wrestlerId} pitched an idea`, to: '/booker' })),
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Next show</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          {todayShow ? (
            <p className="text-sm">Today's show is done: rated {todayShow.overallRating ?? '—'}.</p>
          ) : next ? (
            <div>
              <div className="text-2xl font-semibold">{next.ppv ? next.ppv.name : next.type === 'PPV' ? 'PPV' : 'TV show'}</div>
              <div className="text-sm text-muted-foreground">
                {next.daysLeft === 0 ? 'Tonight' : `${next.day}, in ${next.daysLeft} day${next.daysLeft === 1 ? '' : 's'}`} ·{' '}
                {state.booking.segments.length} segment{state.booking.segments.length === 1 ? '' : 's'} booked
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No show this week.</p>
          )}
          <div className="flex gap-2">
            {todayShow ? (
              <Link to="/results" className={buttonVariants({ variant: 'outline' })}>
                Results
              </Link>
            ) : (
              <Link to="/booker" className={buttonVariants()}>
                <Clapperboard /> Book the card
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Company</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Stat label="Money" value={formatMoney(promotion?.money ?? 0)} bad={(promotion?.money ?? 0) < 0} />
            <Stat label="Prestige" value={String(promotion?.prestige ?? 0)} />
            <Stat label="Roster" value={String(roster.length)} />
            <Stat label="Creative energy" value={String(Math.round(energy))} bad={energy < 40} />
            <Stat label="Last show" value={lastShow?.overallRating !== undefined ? String(lastShow.overallRating) : '—'} />
            <Stat label="Last attendance" value={lastShow?.finance ? lastShow.finance.attendance.toLocaleString('en-US') : '—'} />
          </dl>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Needs your decision {todo.length > 0 && <span className="text-muted-foreground">({todo.length})</span>}</CardTitle>
        </CardHeader>
        <CardContent>
          {todo.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <ul className="divide-y">
              {todo.slice(0, 8).map((t) => (
                <li key={t.key}>
                  <Link to={t.to} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-foreground">
                    <span>{t.text}</span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Locker room</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <Group label="Injured" names={injured.map((w) => w.name)} />
          <Group label="Tired (fatigue over 60)" names={tired.map((w) => w.name)} />
          <Group label="Unhappy (morale under 35)" names={lowMorale.map((w) => w.name)} />
          <Link to="/roster" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
            Open roster <ArrowRight className="size-3.5" />
          </Link>
        </CardContent>
      </Card>

      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>Around the world</CardTitle>
        </CardHeader>
        <CardContent>
          {news.length === 0 ? (
            <p className="text-sm text-muted-foreground">No news yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {news.map((n, i) => (
                <li key={i} className="flex justify-between gap-3 py-2">
                  <span>
                    {nameOf.get(n.wrestlerId) ?? n.showName ?? ''} <span className="text-muted-foreground">· {newsLabel(n.kind)}</span>
                  </span>
                  <span className="text-muted-foreground">{state.promotions.find((p) => p.id === n.promotionId)?.name}</span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/world" className="mt-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            All news <ArrowRight className="size-3.5" />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

function newsLabel(kind: string): string {
  return kind.replace(/([A-Z])/g, ' $1').toLowerCase();
}

function Stat({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={bad ? 'font-medium tabular-nums text-red-400' : 'font-medium tabular-nums'}>{value}</dd>
    </div>
  );
}

function Group({ label, names }: { label: string; names: string[] }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">
        {label} · {names.length}
      </div>
      <div>{names.length > 0 ? names.slice(0, 6).join(', ') + (names.length > 6 ? ` +${names.length - 6}` : '') : '—'}</div>
    </div>
  );
}
