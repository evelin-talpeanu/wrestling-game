import { Trophy } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Fragment } from 'react';
import { Link } from 'react-router';
import { StatBar } from '@/components/StatBar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatCalendar } from '@/engine/calendar';
import { byTier, isVacant, reignLength, TIER_LABELS, TITLES_II, titleMatchModifier } from '@/engine/titleEngine';
import { cn } from '@/lib/utils';
import { selectCurrentWeek, selectStartWeek, useGameStore } from '@/store/gameStore';
import type { Title, TitleReign } from '@/types/game';

function weeks(n: number): string {
  return `${n} week${n === 1 ? '' : 's'}`;
}

function wonLabel(week: number): string {
  return week === 0 ? 'Before the start' : formatCalendar(week);
}

export function TitlesPage() {
  const titles = useGameStore((s) => s.titles);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const ours = titles.filter((t) => t.promotionId === playerPromotionId).toSorted(byTier);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Titles"
        help={
          <p>
          Put a title on the line from the Booker. Singles champions must be in the match; tag team titles need a
          2-on-2 match with the champions together. Prestige adds (or takes away) up to 5 rating points. It moves with
          how good title matches are, drifts toward the champions' popularity, drops when the belt changes hands within{' '}
          {TITLES_II.quickChangeWeeks} weeks, and fades by {TITLES_II.inactivityPenalty} a week after{' '}
          {TITLES_II.inactivityWeeks} weeks without a defense.
          </p>
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {ours.map((title) => (
          <TitleCard key={title.id} title={title} />
        ))}
      </div>
    </div>
  );
}

function Holders({ ids }: { ids: readonly string[] }) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  return (
    <>
      {ids.map((id, i) => (
        <Fragment key={id}>
          {i > 0 && ' & '}
          <Link to={`/roster/${id}`} className="font-medium underline-offset-4 hover:underline">
            {wrestlers.find((w) => w.id === id)?.name ?? id}
          </Link>
        </Fragment>
      ))}
    </>
  );
}

/** Cel mai lung domn și cel mai des campion din istoria unui titlu. */
function lineageRecords(history: readonly TitleReign[], currentWeek: number, startWeek: number) {
  const longest = history.toSorted((a, b) => reignLength(b, currentWeek, startWeek) - reignLength(a, currentWeek, startWeek))[0];
  const counts = new Map<string, number>();
  for (const r of history) counts.set(r.holderIds.join('|'), (counts.get(r.holderIds.join('|')) ?? 0) + 1);
  const [mostKey, mostCount] = [...counts.entries()].toSorted((a, b) => b[1] - a[1])[0] ?? [];
  return { longest, most: mostKey !== undefined && mostCount !== undefined && mostCount > 1 ? { ids: mostKey.split('|'), count: mostCount } : undefined };
}

function TitleCard({ title }: { title: Title }) {
  const currentWeek = useGameStore(selectCurrentWeek);
  const startWeek = useGameStore(selectStartWeek);
  const current = isVacant(title) ? undefined : title.history.at(-1);
  const modifier = Math.round(titleMatchModifier(title));
  const lineage = title.history.toReversed();
  const records = lineageRecords(title.history, currentWeek, startWeek);

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-start gap-4">
          <Trophy className={cn('mt-1 size-6 shrink-0', current ? 'text-amber-400' : 'text-muted-foreground')} />
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {title.name} <Badge variant="secondary">{TIER_LABELS[title.tier]}</Badge>
            </h2>
            {current ? (
              <p className="text-sm">
                Champion{title.holderIds.length > 1 ? 's' : ''}: <Holders ids={title.holderIds} />
                <span className="text-muted-foreground">
                  {' '}
                  · {weeks(reignLength(current, currentWeek, startWeek))} · {current.defenses} defense
                  {current.defenses === 1 ? '' : 's'}
                </span>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Vacant: book a match for it to crown a champion.</p>
            )}
            {title.history.length > 1 && records.longest && (
              <p className="text-xs text-muted-foreground">
                {title.history.length} reigns · longest: <Holders ids={records.longest.holderIds} /> (
                {weeks(reignLength(records.longest, currentWeek, startWeek))})
                {records.most && (
                  <>
                    {' '}
                    · most reigns: <Holders ids={records.most.ids} /> ({records.most.count})
                  </>
                )}
              </p>
            )}
            {current && <DefenseLine title={title} currentWeek={currentWeek} startWeek={startWeek} />}
          </div>
          <div className="w-full space-y-1 sm:w-48">
            <StatBar label="Prestige" value={title.prestige} />
            <p className="text-right text-xs text-muted-foreground">
              Title match bonus {modifier >= 0 ? '+' : ''}
              {modifier}
            </p>
          </div>
        </div>

        {lineage.length > 0 && (
          <details className="group">
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
            Lineage ({lineage.length} reign{lineage.length === 1 ? '' : 's'})
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-4 font-medium">#</th>
                  <th className="py-1 pr-4 font-medium">Champion</th>
                  <th className="py-1 pr-4 font-medium">Won</th>
                  <th className="py-1 pr-4 font-medium">Lost</th>
                  <th className="py-1 pr-4 text-right font-medium">Length</th>
                  <th className="py-1 text-right font-medium">Defenses</th>
                </tr>
              </thead>
              <tbody>
                {lineage.map((reign, i) => (
                  <tr key={`${reign.holderIds.join('-')}-${reign.wonWeek}`} className="border-t">
                    <td className="py-1.5 pr-4 tabular-nums text-muted-foreground">{lineage.length - i}</td>
                    <td className="py-1.5 pr-4">
                      <Holders ids={reign.holderIds} />
                    </td>
                    <td className="py-1.5 pr-4 text-muted-foreground">{wonLabel(reign.wonWeek)}</td>
                    <td className="py-1.5 pr-4 text-muted-foreground">
                      {reign.lostWeek === undefined ? (
                        <span className="text-emerald-400">Current</span>
                      ) : (
                        formatCalendar(reign.lostWeek)
                      )}
                    </td>
                    <td className="py-1.5 pr-4 text-right tabular-nums">{weeks(reignLength(reign, currentWeek, startWeek))}</td>
                    <td className="py-1.5 text-right tabular-nums">{reign.defenses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Când a fost pus în joc ultima dată (ca `titleInactivity`: fără apărare, de la câștigarea titlului). De la
 * `inactivityWeeks` săptămâni, titlul pierde prestigiu la finalul săptămânii dacă nu e apărat până atunci.
 */
function DefenseLine({ title, currentWeek, startWeek }: { title: Title; currentWeek: number; startWeek: number }) {
  const won = title.history.at(-1)?.wonWeek ?? 0;
  const base = title.lastDefendedWeek ?? (won === 0 ? startWeek : won);
  const since = currentWeek - base;
  const fading = since >= TITLES_II.inactivityWeeks;
  const soon = since === TITLES_II.inactivityWeeks - 1;
  const label =
    title.lastDefendedWeek === undefined
      ? won === 0
        ? since <= 0
          ? 'Not defended yet this game'
          : `Not defended since the game began, ${weeks(since)} ago`
        : `Not defended since it was won, ${weeks(since)} ago`
      : since <= 0
        ? 'Defended this week'
        : `Last defended ${weeks(since)} ago`;
  return (
    <p className={cn('text-xs', fading ? 'text-red-400' : soon ? 'text-amber-300' : 'text-muted-foreground')}>
      {label}
      {fading && ` · loses ${TITLES_II.inactivityPenalty} prestige at the end of the week unless defended`}
      {soon && ' · defend it by next week to keep its prestige'}
      {(fading || soon) && (
        <>
          {' '}
          <Link to="/booker" className="underline underline-offset-4">
            Book it
          </Link>
        </>
      )}
    </p>
  );
}
