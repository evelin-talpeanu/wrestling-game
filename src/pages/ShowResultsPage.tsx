import type { ShowCrew } from '@/types/game';
import { PageHeader } from '@/components/PageHeader';
import { Link } from 'react-router';
import { RatingBadge } from '@/components/RatingBadge';
import { SegmentResultList, ShowFinances } from '@/components/ShowCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCalendar } from '@/engine/calendar';
import { formatDelta } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useGameStore } from '@/store/gameStore';

export function ShowResultsPage() {
  const show = useGameStore((s) => s.showHistory.at(-1));
  const wrestlers = useGameStore((s) => s.wrestlers);
  const changes = useGameStore((s) => s.lastShowChanges);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  if (!show) {
    return (
      <div className="space-y-3">
        <PageHeader title="Results" />
        <p className="text-muted-foreground">
          No show has been run yet.{' '}
          <Link to="/booker" className="text-foreground underline underline-offset-4">
            Book one
          </Link>
          .
        </p>
      </div>
    );
  }

  const changed = Object.entries(changes).toSorted(([a], [b]) => nameOf(a).localeCompare(nameOf(b)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-6">
        <RatingBadge rating={show.overallRating ?? 0} size="lg" />
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{formatCalendar(show.week)} · Final show rating</p>
          <h1 className="text-3xl font-semibold tracking-tight">{show.name}</h1>
          {show.crew && <CrewLine crew={show.crew} />}
        </div>
        <ShowFinances show={show} className="ml-auto min-w-80" />
      </div>

      <SegmentResultList show={show} nameOf={nameOf} />

      {changed.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Roster changes</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="pb-2 font-medium">Wrestler</th>
                  <th className="pb-2 text-right font-medium">Popularity</th>
                  <th className="pb-2 text-right font-medium">Momentum</th>
                  <th className="pb-2 text-right font-medium">Fatigue</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {changed.map(([id, c]) => (
                  <tr key={id}>
                    <td className="py-1.5">
                      <Link to={`/roster/${id}`} className="hover:underline">
                        {nameOf(id)}
                      </Link>
                    </td>
                    <DeltaCell value={c.popularity} />
                    <DeltaCell value={c.momentum} />
                    <DeltaCell value={c.fatigue} inverted />
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DeltaCell({ value, inverted = false }: { value: number; inverted?: boolean }) {
  const good = inverted ? value < 0 : value > 0;
  return (
    <td
      className={cn(
        'py-1.5 text-right tabular-nums',
        value === 0 ? 'text-muted-foreground' : good ? 'text-emerald-400' : 'text-red-400',
      )}
    >
      {formatDelta(value)}
    </td>
  );
}

/** Cine a lucrat la show și cât a contat comentariul. */
function CrewLine({ crew }: { crew: ShowCrew }) {
  const staff = useGameStore((s) => s.staff);
  const nameOf = (id?: string) => (id ? (staff?.find((x) => x.id === id)?.name ?? id) : undefined);
  const commentators = [nameOf(crew.playByPlayId), nameOf(crew.colourId)].filter((x): x is string => x !== undefined);
  const parts = [
    commentators.length > 0 ? `Commentary: ${commentators.join(' & ')}` : 'No commentary',
    crew.refereeId ? `Referee: ${nameOf(crew.refereeId)}` : 'No referee',
    crew.roadAgentId ? `Road agent: ${nameOf(crew.roadAgentId)}` : undefined,
  ].filter((x): x is string => x !== undefined);
  return (
    <p className="text-xs text-muted-foreground">
      {parts.join(' · ')}
      {crew.commentary !== 0 && (
        <span className={crew.commentary > 0 ? 'text-emerald-400' : 'text-red-400'}>
          {' '}
          ({crew.commentary > 0 ? '+' : ''}
          {crew.commentary} from commentary)
        </span>
      )}
    </p>
  );
}
