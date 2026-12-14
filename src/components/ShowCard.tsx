import { Megaphone, Swords } from 'lucide-react';
import { Fragment } from 'react';
import { RatingBadge } from '@/components/RatingBadge';
import { Card, CardContent } from '@/components/ui/card';
import { cardPositionLabel, ROAD_AGENT_NOTE_LABELS } from '@/lib/card';
import { formatMoney, formatSignedMoney } from '@/lib/format';
import { showProfit } from '@/lib/show';
import { VENUES } from '@/engine/economyEngine';
import {
  AIM_LABELS,
  FINISH_LABELS,
  finishOf,
  hasTeams,
  MATCH_TYPE_LABELS,
  matchTypeOf,
  sidesOf,
  STIPULATION_LABELS,
} from '@/engine/sidesEngine';
import { teamLabel } from '@/engine/tagTeamEngine';
import { ANGLE_TYPE_LABELS } from '@/engine/angleEngine';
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
                  {seg.type === 'Match'
                    ? MATCH_TYPE_LABELS[matchTypeOf(sidesOf(seg))]
                    : `${ANGLE_TYPE_LABELS[seg.angleType ?? 'Promo']} angle`}
                </span>
                {seg.stipulation && (
                  <span className="rounded border border-orange-500/40 px-1.5 py-px text-orange-300">
                    {STIPULATION_LABELS[seg.stipulation]}
                  </span>
                )}
                {seg.runInId && (
                  <span className="rounded border border-red-500/40 px-1.5 py-px text-red-300">
                    Run-in: {nameOf(seg.runInId)}
                  </span>
                )}
                {seg.aim && (
                  <span className="rounded border border-sky-500/40 px-1.5 py-px text-sky-300">{AIM_LABELS[seg.aim]}</span>
                )}
                {seg.crowdHeat !== undefined && (
                  <span className="rounded border px-1.5 py-px" title="Crowd heat after this segment (0-100)">
                    Crowd {seg.crowdHeat}
                  </span>
                )}
                {seg.type === 'Match' && finishOf(seg) !== 'Pinfall' && (
                  <span className="rounded border px-1.5 py-px">{FINISH_LABELS[finishOf(seg)]}</span>
                )}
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
  return <MatchTitle segment={segment} nameOf={nameOf} />;
}

/** „Latura A def. Latura B, C” (numele echipei, „X & Y” sau wrestlerul), cu cine a câștigat căderea și cum. */
function MatchTitle({ segment, nameOf }: { segment: Segment; nameOf: NameOf }) {
  const tagTeams = useGameStore((s) => s.tagTeams);
  const sides = sidesOf(segment);
  const { winnerId } = segment;
  const label = (ids: readonly string[]) => teamLabel(ids, tagTeams, nameOf);
  const winners = winnerId !== undefined ? sides.find((s) => s.includes(winnerId)) : undefined;
  if (!winners || winnerId === undefined) return <>{sides.map(label).join(' vs ')}</>;
  const losers = sides.filter((s) => s !== winners);
  const finish = finishOf(segment);
  const how =
    finish === 'Submission' ? 'by submission' : finish === 'DQ' ? 'by disqualification' : finish === 'CountOut' ? 'by count-out' : '';
  const detail = hasTeams(segment) ? `${nameOf(winnerId)} won the fall${how ? ` ${how}` : ''}` : how;
  return (
    <>
      <span className="text-foreground">{label(winners)}</span>
      <span className="text-muted-foreground"> def. </span>
      {losers.map((side, k) => (
        <Fragment key={side.join('|')}>
          {k > 0 && <span className="text-muted-foreground">, </span>}
          {label(side)}
        </Fragment>
      ))}
      {detail && <span className="text-sm text-muted-foreground"> · {detail}</span>}
    </>
  );
}

/** Venit / salarii / profit pentru un show. */
export function ShowFinances({ show, className }: { show: Show; className?: string }) {
  const profit = showProfit(show);
  const f = show.finance;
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
      {f && (
        <div className="col-span-3 text-xs text-muted-foreground">
          {VENUES[f.venueId].name}: {f.attendance.toLocaleString('en-US')} / {f.capacity.toLocaleString('en-US')} at{' '}
          {formatMoney(f.ticketPrice)} · tickets {formatMoney(f.tickets)} · merch {formatMoney(f.merch)} · TV{' '}
          {formatMoney(f.broadcast)} · production −{formatMoney(f.production)} · rent −{formatMoney(f.venueRent)}
          {f.lostToRival !== undefined && (
            <span className="text-amber-300"> · {f.lostToRival.toLocaleString('en-US')} fans went to a rival show the same day</span>
          )}
        </div>
      )}
    </dl>
  );
}
