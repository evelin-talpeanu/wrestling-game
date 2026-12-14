import { Megaphone, Play, Plus, Swords } from 'lucide-react';
import { regionName } from '@/engine/regionEngine';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { SegmentEditor } from '@/components/SegmentEditor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { validateCard } from '@/engine/bookingValidation';
import { signedIds } from '@/engine/contractEngine';
import { formatDate, nextShow } from '@/engine/calendar';
import { ScheduleCard } from '@/components/ScheduleCard';
import { VenueCard } from '@/components/VenueCard';
import { playerTitlesOf, selectSchedule, selectTodayShow, useGameStore } from '@/store/gameStore';

export function BookerPage() {
  const navigate = useNavigate();
  const wrestlers = useGameStore((s) => s.wrestlers);
  const booking = useGameStore((s) => s.booking);
  const day = useGameStore((s) => s.currentDay);
  const todayShow = useGameStore(selectTodayShow);
  const schedule = useGameStore(selectSchedule);
  const next = useMemo(() => nextShow(day, schedule), [day, schedule]);
  const setShowName = useGameStore((s) => s.setShowName);
  const addSegment = useGameStore((s) => s.addSegment);
  const clearCard = useGameStore((s) => s.clearCard);
  const runShow = useGameStore((s) => s.runShow);

  const { segments } = booking;
  const allTitles = useGameStore((s) => s.titles);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const titles = useMemo(() => playerTitlesOf({ titles: allTitles, playerPromotionId }), [allTitles, playerPromotionId]);
  const signed = useMemo(() => signedIds(contracts, playerPromotionId), [contracts, playerPromotionId]);
  const { cardErrors, segmentErrors } = useMemo(
    () => validateCard(segments, wrestlers, titles, signed),
    [segments, wrestlers, titles, signed],
  );
  const invalidCount = Object.keys(segmentErrors).length;
  const cardValid = cardErrors.length === 0 && invalidCount === 0;
  const showToday = next?.daysLeft === 0;
  const nextIsPpv = next?.type === 'PPV';
  const canRun = cardValid && showToday;

  /** Pentru fiecare segment: wrestlerii care apar și în alt segment. */
  const bookedElsewhere = useMemo(() => {
    const result = new Map<string, Set<string>>();
    for (const seg of segments) {
      const others = new Set(segments.filter((o) => o.id !== seg.id).flatMap((o) => o.participantIds));
      result.set(seg.id, new Set(seg.participantIds.filter((id) => others.has(id))));
    }
    return result;
  }, [segments]);

  function handleRun() {
    if (runShow()) navigate('/results');
  }

  if (todayShow) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Show Booker</h1>
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-6">
          <p className="font-medium">Today's show is done: {todayShow.name} scored {todayShow.overallRating ?? 0}.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Use <span className="font-medium text-foreground">Advance Day</span> in the header to book the next show on the
            schedule. Wrestlers only rest when a week ends, so rotate the roster between shows.
          </p>
          <Button variant="outline" className="mt-4" onClick={() => navigate('/results')}>
            View results
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Show Booker</h1>
          <p className="text-sm text-muted-foreground">
            {formatDate(day)} · The card runs top to bottom: the last segment is the Main Event.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!showToday && (
            <span className="text-sm text-muted-foreground">
              {next
                ? `Next: ${next.ppv ? `PPV ${next.ppv.name}` : 'TV show'} on ${next.day} (in ${next.daysLeft} day${next.daysLeft === 1 ? '' : 's'})`
                : 'No show on the schedule'}
            </span>
          )}
          {segments.length > 0 && (
            <Button variant="ghost" onClick={clearCard}>
              Clear card
            </Button>
          )}
          <Button size="lg" disabled={!canRun} onClick={handleRun}>
            <Play /> Run Show
          </Button>
        </div>
      </div>

      {nextIsPpv && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          The next show is a pay-per-view{next?.ppv ? `: ${next.ppv.name}` : ''}
          {next?.ppv?.region ? ` in ${regionName(next.ppv.region)}` : ''}. Popularity it builds stays in that region. Bigger crowd, bigger gate, and the place to blow off your storylines.
        </p>
      )}

      <ScheduleCard />

      <VenueCard />

      <label className="block max-w-md space-y-1.5">
        <span className="text-sm font-medium">Show name</span>
        <Input value={booking.showName} onChange={(e) => setShowName(e.target.value)} />
      </label>

      <div className="space-y-3">
        {segments.map((seg, i) => (
          <SegmentEditor
            key={seg.id}
            segment={seg}
            index={i}
            total={segments.length}
            errors={segmentErrors[seg.id] ?? []}
            bookedElsewhere={bookedElsewhere.get(seg.id) ?? new Set()}
          />
        ))}

        {segments.length === 0 && (
          <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
            The card is empty. Add a match or an angle to start booking.
          </div>
        )}

        <div className="flex gap-2">
          <Button variant="outline" onClick={() => addSegment('Match')}>
            <Plus /> <Swords /> Add match
          </Button>
          <Button variant="outline" onClick={() => addSegment('Angle')}>
            <Plus /> <Megaphone /> Add angle
          </Button>
        </div>
      </div>

      {!cardValid && segments.length > 0 && (
        <div className="space-y-1 text-sm">
          {cardErrors.map((e) => (
            <p key={e} className="text-red-400">
              • {e}
            </p>
          ))}
          {invalidCount > 0 && (
            <p className="text-muted-foreground">
              Fix {invalidCount} segment{invalidCount === 1 ? '' : 's'} above to run the show.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
