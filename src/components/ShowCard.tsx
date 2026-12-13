import { Megaphone, Swords } from 'lucide-react';
import { Fragment } from 'react';
import { RatingBadge } from '@/components/RatingBadge';
import { Card, CardContent } from '@/components/ui/card';
import { cardPositionLabel, ROAD_AGENT_NOTE_LABELS } from '@/lib/card';
import { formatMoney, formatSignedMoney } from '@/lib/format';
import { showProfit } from '@/lib/show';
import { teamLabel } from '@/engine/tagTeamEngine';
import { cn } from '@/lib/utils';
import { useGameStore } from '@/store/gameStore';
import type { Segment, Show } from '@/types/game';

type NameOf = (id: string) => string;

/** Cardul complet al unui show rulat: fiecare segment cu nota, rezultatul și notele. */
export function SegmentResultList({ show, nameOf }: { show: Show; nameOf: NameOf }) {
  const total = show.segments.length;
  return (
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
                  {seg.teams ? 'Tag match' : seg.type}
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
  );
}

export function SegmentTitle({ segment, nameOf }: { segment: Segment; nameOf: NameOf }) {
  if (segment.type === 'Angle') {
    return <>{segment.participantIds.map(nameOf).join(', ')}</>;
  }
  const { winnerId, participantIds } = segment;
  if (segment.teams) return <TagMatchTitle teams={segment.teams} winnerId={winnerId} nameOf={nameOf} />;
  if (!winnerId) return <>{participantIds.map(nameOf).join(' vs ')}</>;
  const losers = participantIds.filter((id) => id !== winnerId);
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

/** „Echipa A def. Echipa B” (numele echipei sau „X & Y”), cu cel care a făcut pinul. */
function TagMatchTitle({ teams, winnerId, nameOf }: { teams: readonly string[][]; winnerId: string | undefined; nameOf: NameOf }) {
  const tagTeams = useGameStore((s) => s.tagTeams);
  const label = (ids: readonly string[]) => teamLabel(ids, tagTeams, nameOf);
  const winners = winnerId !== undefined ? teams.find((t) => t.includes(winnerId)) : undefined;
  if (!winners || winnerId === undefined) return <>{teams.map(label).join(' vs ')}</>;
  const losers = teams.filter((t) => t !== winners);
  return (
    <>
      <span className="text-foreground">{label(winners)}</span>
      <span className="text-muted-foreground"> def. </span>
      {losers.map(label).join(', ')}
      <span className="text-sm text-muted-foreground"> · {nameOf(winnerId)} got the pin</span>
    </>
  );
}

/** Venit / salarii / profit pentru un show. */
export function ShowFinances({ show, className }: { show: Show; className?: string }) {
  const profit = showProfit(show);
  return (
    <dl className={cn('grid grid-cols-3 gap-4 text-sm', className)}>
      <div>
        <dt className="text-muted-foreground">Revenue</dt>
        <dd className="font-medium tabular-nums">{formatMoney(show.revenue ?? 0)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Wages</dt>
        <dd className="font-medium tabular-nums">{formatMoney(show.expenses ?? 0)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Profit</dt>
        <dd className={cn('font-semibold tabular-nums', profit >= 0 ? 'text-emerald-400' : 'text-red-400')}>
          {formatSignedMoney(profit)}
        </dd>
      </div>
    </dl>
  );
}
