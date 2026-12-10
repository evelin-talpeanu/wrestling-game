import { Megaphone, Play, Plus, Swords } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { SegmentEditor } from '@/components/SegmentEditor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { validateCard } from '@/engine/bookingValidation';
import { useGameStore } from '@/store/gameStore';

export function BookerPage() {
  const navigate = useNavigate();
  const wrestlers = useGameStore((s) => s.wrestlers);
  const booking = useGameStore((s) => s.booking);
  const week = useGameStore((s) => s.currentWeek);
  const setShowName = useGameStore((s) => s.setShowName);
  const addSegment = useGameStore((s) => s.addSegment);
  const clearCard = useGameStore((s) => s.clearCard);
  const runShow = useGameStore((s) => s.runShow);

  const { segments } = booking;
  const { cardErrors, segmentErrors } = useMemo(() => validateCard(segments, wrestlers), [segments, wrestlers]);
  const invalidCount = Object.keys(segmentErrors).length;
  const canRun = cardErrors.length === 0 && invalidCount === 0;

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Show Booker</h1>
          <p className="text-sm text-muted-foreground">
            Week {week} · The card runs top to bottom: the last segment is the Main Event.
          </p>
        </div>
        <div className="flex items-center gap-2">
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

      {!canRun && segments.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Fix {invalidCount} segment{invalidCount === 1 ? '' : 's'} above to run the show.
        </p>
      )}
    </div>
  );
}
