import { Crown } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { RatingBadge } from '@/components/RatingBadge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCalendar } from '@/engine/calendar';
import { emptyHistory, HISTORY, legendScore } from '@/engine/historyEngine';
import { isRecognized, rivalryAverage } from '@/engine/rivalryEngine';
import { reignLength } from '@/engine/titleEngine';
import { formatMoney } from '@/lib/format';
import type { TitleReign } from '@/types/game';
import { selectCurrentWeek, selectStartWeek, useGameStore } from '@/store/gameStore';

/** Faza W1: istoria fiecărei promoții (legende, campioni, storyline-uri, meciuri și show-uri record). */
export function HallOfFamePage() {
  const history = useGameStore((s) => s.history) ?? emptyHistory();
  const promotions = useGameStore((s) => s.promotions);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const titles = useGameStore((s) => s.titles);
  const contracts = useGameStore((s) => s.contracts);
  const week = useGameStore(selectCurrentWeek);
  const startWeek = useGameStore(selectStartWeek);
  const [promotionId, setPromotionId] = useState(playerPromotionId);

  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const person = (id: string) => (
    <Link key={id} to={`/roster/${id}`} className="hover:underline">
      {nameOf(id)}
    </Link>
  );
  const titleName = (id: string) => titles.find((t) => t.id === id)?.name ?? 'a title';

  const own = titles.filter((t) => t.promotionId === promotionId);
  const champions = useMemo(() => {
    const totals = new Map<string, { weeks: number; reigns: number }>();
    for (const t of titles.filter((x) => x.promotionId === promotionId)) {
      for (const r of t.history) {
        for (const id of r.holderIds) {
          const cur = totals.get(id) ?? { weeks: 0, reigns: 0 };
          totals.set(id, { weeks: cur.weeks + savedWeeks(r, week, startWeek), reigns: cur.reigns + 1 });
        }
      }
    }
    return [...totals.entries()].toSorted((a, b) => b[1].weeks - a[1].weeks).slice(0, 8);
  }, [titles, promotionId, week, startWeek]);
  const longest = own
    .flatMap((t) => t.history.map((r) => ({ title: t, reign: r, weeks: savedWeeks(r, week, startWeek) })))
    .toSorted((a, b) => b.weeks - a.weeks)
    .slice(0, 5);

  const legends = history.legends.filter((l) => l.promotionId === promotionId);
  const legendIds = new Set(legends.map((l) => l.wrestlerId));
  const contenders = contracts
    .filter((c) => c.promotionId === promotionId && !legendIds.has(c.wrestlerId))
    .map((c) => ({ id: c.wrestlerId, score: legendScore(c.wrestlerId, promotionId, titles, history, week) }))
    .filter((x) => x.score > 0)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, 5);
  const feuds = history.feuds.filter((f) => f.promotionId === promotionId).toSorted((a, b) => b.score - a.score).slice(0, 10);
  const matches = history.matches.filter((m) => m.promotionId === promotionId).toSorted((a, b) => b.rating - a.rating).slice(0, 10);
  const shows = history.shows.filter((s) => s.promotionId === promotionId);
  const bestShows = shows.toSorted((a, b) => b.rating - a.rating).slice(0, 10);
  const crowds = shows.toSorted((a, b) => b.attendance - a.attendance).slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Hall of Fame</h1>
          <p className="text-sm text-muted-foreground">The history of every promotion: legends, champions, storylines and record shows.</p>
        </div>
        <select
          aria-label="Promotion"
          value={promotionId}
          onChange={(e) => setPromotionId(e.target.value)}
          className="h-9 rounded-lg border bg-background px-2 text-sm"
        >
          {promotions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Legends" empty="No legends yet. Every January, wrestlers with enough titles, great matches and storylines are honoured.">
          {legends.length > 0 &&
            legends.map((l) => (
              <Row key={l.wrestlerId}>
                <Crown className="size-4 text-amber-300" /> {person(l.wrestlerId)}
                <span className="ml-auto text-xs text-muted-foreground">since {formatCalendar(l.sinceWeek)}</span>
              </Row>
            ))}
          {contenders.length > 0 && (
            <div className="pt-2 text-xs text-muted-foreground">
              On the way (score / {HISTORY.legendScore}, popularity {HISTORY.legendPopularity}+):{' '}
              {contenders.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ', '}
                  {nameOf(c.id)} {c.score}
                </span>
              ))}
            </div>
          )}
        </Section>

        <Section title="Greatest champions" empty="No title reigns yet.">
          {champions.map(([id, x]) => (
            <Row key={id}>
              {person(id)}
              <span className="ml-auto text-xs text-muted-foreground">
                {x.reigns} reign{x.reigns === 1 ? '' : 's'} · {x.weeks} weeks
              </span>
            </Row>
          ))}
          {longest.length > 0 && (
            <div className="pt-2 text-xs text-muted-foreground">
              Longest reigns:{' '}
              {longest.map((x, i) => (
                <span key={`${x.title.id}-${x.reign.wonWeek}-${i}`}>
                  {i > 0 && ' · '}
                  {x.reign.holderIds.map(nameOf).join(' & ')} ({x.title.name}, {x.weeks} wk)
                </span>
              ))}
            </div>
          )}
        </Section>

        <Section title="Great rivalries (all promotions)" empty="No recognised rivalry yet: pairs that keep having good matches, title fights and angles become one.">
          {(history.rivalries ?? [])
            .filter(isRecognized)
            .toSorted((a, b) => b.points - a.points)
            .slice(0, 10)
            .map((r) => (
              <Row key={`${r.aId}|${r.bId}`}>
                <span className="w-10 font-semibold tabular-nums">{Math.round(r.points)}</span>
                <span>
                  {person(r.aId)} vs {person(r.bId)}
                  <span className="block text-xs text-muted-foreground">
                    {r.matches} matches, avg {rivalryAverage(r)}, best {r.bestRating}
                    {r.titleMatches > 0 ? ` · ${r.titleMatches} for titles` : ''}
                    {r.revivals ? ` · revived ${r.revivals}×` : ''} · since {formatCalendar(r.firstWeek)}
                  </span>
                </span>
              </Row>
            ))}
        </Section>

        <Section title="Greatest storylines" empty="No storyline has ended yet.">
          {feuds.map((f) => (
            <Row key={f.id}>
              <span className="w-10 font-semibold tabular-nums">{f.score}</span>
              <span>
                {person(f.wrestlerIds[0])} vs {person(f.wrestlerIds[1])}
                <span className="block text-xs text-muted-foreground">
                  {formatCalendar(f.startedWeek)} – {formatCalendar(f.endedWeek)} · peak heat {f.peakHeat} · {f.segments} segments, avg {f.avgRating}
                  {f.blowOff ? ' · blow-off' : ''}
                  {f.titleIds.length > 0 ? ` · ${f.titleIds.map(titleName).join(', ')}` : ''}
                </span>
              </span>
            </Row>
          ))}
        </Section>

        <Section title="Best matches" empty="No matches yet.">
          {matches.map((m) => (
            <Row key={`${m.showId}-${m.participantIds.join('-')}`}>
              <RatingBadge rating={m.rating} />
              <span>
                {m.participantIds.map((id, i) => (
                  <span key={id}>
                    {i > 0 && ' vs '}
                    {person(id)}
                  </span>
                ))}
                <span className="block text-xs text-muted-foreground">
                  {m.showName} · {formatCalendar(m.week)}
                  {m.titleId ? ` · ${titleName(m.titleId)}` : ''}
                </span>
              </span>
            </Row>
          ))}
        </Section>

        <Section title="Best shows" empty="No shows yet.">
          {bestShows.map((s) => (
            <Row key={s.id}>
              <RatingBadge rating={s.rating} />
              <span>
                {s.name}
                <span className="block text-xs text-muted-foreground">
                  {s.type} · {formatCalendar(s.week)}
                </span>
              </span>
            </Row>
          ))}
        </Section>

        <Section title="Biggest crowds" empty="No shows yet.">
          {crowds.map((s) => (
            <Row key={s.id}>
              <span className="w-20 font-semibold tabular-nums">{s.attendance.toLocaleString('en-US')}</span>
              <span>
                {s.name}
                <span className="block text-xs text-muted-foreground">
                  {formatCalendar(s.week)} · revenue {formatMoney(s.revenue)}
                </span>
              </span>
            </Row>
          ))}
        </Section>
      </div>
    </div>
  );
}

/** Săptămânile unei domnii în această salvare (domniile de dinainte de start nu au o lungime cunoscută). */
function savedWeeks(r: TitleReign, week: number, startWeek: number): number {
  return reignLength(r, week, startWeek);
}

function Section({ title, empty, children }: { title: string; empty: string; children: ReactNode }) {
  const items = (Array.isArray(children) ? children.flat() : [children]).filter((c) => c !== false && c !== null && c !== undefined);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">{items.length > 0 ? children : <p className="text-muted-foreground">{empty}</p>}</CardContent>
    </Card>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex items-center gap-3">{children}</div>;
}
