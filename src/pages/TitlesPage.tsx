import { Trophy } from 'lucide-react';
import { Link } from 'react-router';
import { StatBar } from '@/components/StatBar';
import { Card, CardContent } from '@/components/ui/card';
import { formatCalendar } from '@/engine/calendar';
import { reignLength, titleMatchModifier } from '@/engine/titleEngine';
import { cn } from '@/lib/utils';
import { selectCurrentWeek, useGameStore } from '@/store/gameStore';
import type { Title } from '@/types/game';

function weeks(n: number): string {
  return `${n} week${n === 1 ? '' : 's'}`;
}

function wonLabel(week: number): string {
  return week === 0 ? 'Before Week 1' : formatCalendar(week);
}

export function TitlesPage() {
  const titles = useGameStore((s) => s.titles);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const ours = titles.filter((t) => t.promotionId === playerPromotionId).toSorted((a, b) => b.prestige - a.prestige);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Titles</h1>
        <p className="text-sm text-muted-foreground">
          Put a title on the line from the Booker. The champion must be in the match; prestige adds (or takes away) up
          to 5 rating points and moves with how good title matches are.
        </p>
      </div>
      <div className="space-y-4">
        {ours.map((title) => (
          <TitleCard key={title.id} title={title} />
        ))}
      </div>
    </div>
  );
}

function TitleCard({ title }: { title: Title }) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const currentWeek = useGameStore(selectCurrentWeek);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  const current = title.holderId ? title.history.at(-1) : undefined;
  const modifier = Math.round(titleMatchModifier(title));
  const lineage = title.history.toReversed();

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-start gap-4">
          <Trophy className={cn('mt-1 size-6 shrink-0', title.holderId ? 'text-amber-400' : 'text-muted-foreground')} />
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-lg font-semibold">{title.name}</h2>
            {title.holderId && current ? (
              <p className="text-sm">
                Champion:{' '}
                <Link to={`/roster/${title.holderId}`} className="font-medium underline-offset-4 hover:underline">
                  {nameOf(title.holderId)}
                </Link>
                <span className="text-muted-foreground">
                  {' '}
                  · {weeks(reignLength(current, currentWeek))} · {current.defenses} defense
                  {current.defenses === 1 ? '' : 's'}
                </span>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Vacant: book a match for it to crown a champion.</p>
            )}
          </div>
          <div className="w-56 space-y-1">
            <StatBar label="Prestige" value={title.prestige} />
            <p className="text-right text-xs text-muted-foreground">
              Title match bonus {modifier >= 0 ? '+' : ''}
              {modifier}
            </p>
          </div>
        </div>

        {lineage.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-4 font-medium">Champion</th>
                  <th className="py-1 pr-4 font-medium">Won</th>
                  <th className="py-1 pr-4 font-medium">Lost</th>
                  <th className="py-1 pr-4 text-right font-medium">Length</th>
                  <th className="py-1 text-right font-medium">Defenses</th>
                </tr>
              </thead>
              <tbody>
                {lineage.map((reign) => (
                  <tr key={`${reign.wrestlerId}-${reign.wonWeek}`} className="border-t">
                    <td className="py-1.5 pr-4 font-medium">{nameOf(reign.wrestlerId)}</td>
                    <td className="py-1.5 pr-4 text-muted-foreground">{wonLabel(reign.wonWeek)}</td>
                    <td className="py-1.5 pr-4 text-muted-foreground">
                      {reign.lostWeek === undefined ? (
                        <span className="text-emerald-400">Current</span>
                      ) : (
                        formatCalendar(reign.lostWeek)
                      )}
                    </td>
                    <td className="py-1.5 pr-4 text-right tabular-nums">{weeks(reignLength(reign, currentWeek))}</td>
                    <td className="py-1.5 text-right tabular-nums">{reign.defenses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
