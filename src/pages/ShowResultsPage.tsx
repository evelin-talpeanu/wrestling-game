import { Megaphone, RotateCcw, Swords } from 'lucide-react';
import { Fragment } from 'react';
import { Link, useNavigate } from 'react-router';
import { RatingBadge } from '@/components/RatingBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cardPositionLabel, ROAD_AGENT_NOTE_LABELS } from '@/lib/card';
import { useGameStore } from '@/store/gameStore';
import type { Segment } from '@/types/game';

export function ShowResultsPage() {
  const navigate = useNavigate();
  const show = useGameStore((s) => s.lastShow);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const runShow = useGameStore((s) => s.runShow);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  if (!show) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Show Results</h1>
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

  const total = show.segments.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-6">
        <RatingBadge rating={show.overallRating ?? 0} size="lg" />
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">Week {show.week} · Final show rating</p>
          <h1 className="text-3xl font-semibold tracking-tight">{show.name}</h1>
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => navigate('/booker')}>
            Back to Booker
          </Button>
          <Button variant="ghost" onClick={() => runShow()} title="Simulate the same card again">
            <RotateCcw /> Re-run
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        {show.segments.map((seg, i) => (
          <Card key={seg.id}>
            <CardContent className="flex gap-4">
              <RatingBadge rating={seg.rating ?? 0} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-semibold uppercase">{cardPositionLabel(i, total)}</span>
                  <span className="inline-flex items-center gap-1">
                    {seg.type === 'Match' ? <Swords className="size-3.5" /> : <Megaphone className="size-3.5" />}
                    {seg.type}
                  </span>
                  <span>{seg.durationMinutes} min</span>
                  {seg.roadAgentNotes.map((n) => (
                    <span key={n} className="rounded border px-1.5 py-px">
                      {ROAD_AGENT_NOTE_LABELS[n]}
                    </span>
                  ))}
                </div>
                <div className="text-base font-medium">
                  <SegmentTitle segment={seg} nameOf={nameOf} />
                </div>
                {seg.notes && seg.notes.length > 0 ? (
                  <ul className="space-y-0.5 text-sm text-muted-foreground">
                    {seg.notes.map((note, k) => (
                      <li key={k}>— {note}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground/60">No notes from the road agents.</p>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function SegmentTitle({ segment, nameOf }: { segment: Segment; nameOf: (id: string) => string }) {
  if (segment.type === 'Angle') {
    return <>{segment.participantIds.map(nameOf).join(', ')}</>;
  }
  const { winnerId, participantIds } = segment;
  const losers = participantIds.filter((id) => id !== winnerId);
  if (!winnerId) return <>{participantIds.map(nameOf).join(' vs ')}</>;
  return (
    <>
      <span className="text-foreground">{nameOf(winnerId)}</span>
      <span className="text-muted-foreground"> def. </span>
      {losers.map((id, k) => (
        <Fragment key={id}>
          {k > 0 && <span className="text-muted-foreground">, </span>}
          {nameOf(id)}
        </Fragment>
      ))}
    </>
  );
}
