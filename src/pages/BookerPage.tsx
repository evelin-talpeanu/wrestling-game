import { PitchesPanel } from '@/components/PitchesPanel';
import { PageHeader } from '@/components/PageHeader';
import { CreativeCard } from '@/components/CreativeCard';
import { AssistantPanel } from '@/components/AssistantPanel';
import { assistantReach } from '@/engine/assistantEngine';
import { bestIn } from '@/engine/staffEngine';
import { crewOf } from '@/engine/staffEngine';
import { Copy, Megaphone, Play, Plus, Sparkles, Swords } from 'lucide-react';
import { RatingBadge } from '@/components/RatingBadge';
import { homeRegion, regionName } from '@/engine/regionEngine';
import { previewCard } from '@/engine/showPipeline';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router';
import { SegmentEditor } from '@/components/SegmentEditor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { validateCard } from '@/engine/bookingValidation';
import { signedIds } from '@/engine/contractEngine';
import { nextShow } from '@/engine/calendar';
import { ScheduleCard } from '@/components/ScheduleCard';
import { VenueCard } from '@/components/VenueCard';
import { playerTitlesOf, selectPlayerPromotion, selectSchedule, selectTodayShow, selectBookableIds, selectCreativeEnergy, useGameStore } from '@/store/gameStore';

export function BookerPage() {
  const navigate = useNavigate();
  const wrestlers = useGameStore((s) => s.wrestlers);
  const booking = useGameStore((s) => s.booking);
  const day = useGameStore((s) => s.currentDay);
  const todayShow = useGameStore(selectTodayShow);
  const creativeEnergy = useGameStore(selectCreativeEnergy);
  const schedule = useGameStore(selectSchedule);
  const next = useMemo(() => nextShow(day, schedule), [day, schedule]);
  const setShowName = useGameStore((s) => s.setShowName);
  const addSegment = useGameStore((s) => s.addSegment);
  const clearCard = useGameStore((s) => s.clearCard);
  const runShow = useGameStore((s) => s.runShow);
  const copyLastCard = useGameStore((s) => s.copyLastCard);
  const assistantBook = useGameStore((s) => s.assistantBook);
  const booker = useGameStore((s) => bestIn(s.staff ?? [], s.playerPromotionId, 'Booker'));
  const [assistantMessage, setAssistantMessage] = useState<string | null>(null);
  const hasLastShow = useGameStore((s) => s.showHistory.some((x) => x.promotionId === s.playerPromotionId && x.type !== 'House'));
  const promotion = useGameStore(selectPlayerPromotion);
  const chemistry = useGameStore((s) => s.chemistry);
  const feuds = useGameStore((s) => s.feuds);
  const showHistory = useGameStore((s) => s.showHistory);
  const tagTeams = useGameStore((s) => s.tagTeams);
  const stables = useGameStore((s) => s.stables);
  const { segments } = booking;
  const allTitles = useGameStore((s) => s.titles);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const staff = useGameStore((s) => s.staff);
  const relationships = useGameStore((s) => s.relationships);
  const titles = useMemo(() => playerTitlesOf({ titles: allTitles, playerPromotionId }), [allTitles, playerPromotionId]);
  // Împrumuturile săptămânii se programează ca wrestlerii cu contract.
  const bookable = useGameStore(selectBookableIds);
  const signed = useMemo(() => new Set([...signedIds(contracts, playerPromotionId), ...bookable]), [contracts, playerPromotionId, bookable]);
  const { cardErrors, segmentErrors } = useMemo(
    () => validateCard(segments, wrestlers, titles, signed),
    [segments, wrestlers, titles, signed],
  );
  const invalidCount = Object.keys(segmentErrors).length;
  const cardValid = cardErrors.length === 0 && invalidCount === 0;
  const showToday = next?.daysLeft === 0;
  // Faza 20: previziunea notelor (varianța la mijloc), pentru show-ul următor din program.
  const preview = useMemo(() => {
    if (!promotion || segments.length === 0) return undefined;
    const valid = new Set(segments.filter((s) => !segmentErrors[s.id]).map((s) => s.id));
    return previewCard(
      {
        draft: {
          id: 'preview',
          name: booking.showName,
          week: 0,
          promotionId: promotion.id,
          segments,
          type: next?.type ?? 'TV',
          region: next?.ppv?.region ?? homeRegion(promotion),
        },
        wrestlers,
        promotion,
        chemistry,
        titles: allTitles,
        feuds,
        recentShows: showHistory,
        tagTeams,
        stables,
        crew: crewOf(staff ?? [], promotion.id),
        relationships: relationships ?? [],
        creativeEnergy,
      },
      valid,
    );
  }, [promotion, segments, segmentErrors, booking.showName, next, wrestlers, chemistry, allTitles, feuds, showHistory, tagTeams, stables, staff, relationships, creativeEnergy]);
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

  // Un singur segment deschis odată; unul nou (adăugat de jucător) se deschide singur.
  const [openId, setOpenId] = useState<string | null>(null);
  const knownIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    const added = knownIds.current ? segments.filter((s) => !knownIds.current?.has(s.id)) : [];
    if (added.length === 1 && added[0]) setOpenId(added[0].id);
    knownIds.current = new Set(segments.map((s) => s.id));
  }, [segments]);
  function handleRun() {
    if (runShow()) navigate('/results');
  }

  if (todayShow) {
    return (
      <div className="space-y-4">
        <PageHeader title="Booker" />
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
      <PageHeader title="Booker" status="The card runs top to bottom: the last segment is the Main Event.">
        <div className="flex items-center gap-2">
          {!showToday && (
            <span className="text-sm text-muted-foreground">
              {next
                ? `Next: ${next.ppv ? `PPV ${next.ppv.name}` : 'TV show'} on ${next.day} (in ${next.daysLeft} day${next.daysLeft === 1 ? '' : 's'})`
                : 'No show on the schedule'}
            </span>
          )}
          {hasLastShow && (
            <Button
              variant="ghost"
              onClick={() => {
                if (segments.length > 0 && !window.confirm('Replace the current card with the last show\'s card?')) return;
                copyLastCard();
              }}
            >
              <Copy /> Copy last card
            </Button>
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
      </PageHeader>

      {/* Cardul în lucru e sarcina paginii: primul pe ecrane înguste, coloana largă pe desktop. */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <label className="block max-w-md space-y-1.5">
            <span className="text-sm font-medium">Show name</span>
            <Input value={booking.showName} onChange={(e) => setShowName(e.target.value)} />
          </label>

          <div className="space-y-3">
            {preview && Object.keys(preview.segments).length > 0 && (
              <p className="text-sm text-muted-foreground">
                Estimated ratings (no luck either way)
                {preview.overall !== undefined && (
                  <>
                    {' '}
                    · show <RatingBadge rating={preview.overall} />
                  </>
                )}
              </p>
            )}
            {segments.map((seg, i) => (
              <SegmentEditor
                key={seg.id}
                segment={seg}
                index={i}
                total={segments.length}
                errors={segmentErrors[seg.id] ?? []}
                bookedElsewhere={bookedElsewhere.get(seg.id) ?? new Set()}
                {...(preview?.segments[seg.id] !== undefined ? { estimate: preview.segments[seg.id] } : {})}
                expanded={openId === seg.id}
                onToggle={() => setOpenId((id) => (id === seg.id ? null : seg.id))}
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

        <aside className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-2 text-sm">
              <Sparkles className="size-4 text-muted-foreground" />
              {booker ? (
                <span>
                  Assistant booker <span className="font-medium">{booker.name}</span>{' '}
                  <span className="text-muted-foreground">
                    (skill {booker.skill}
                    {assistantReach(booker.skill).style ? ': storylines and house style' : assistantReach(booker.skill).storylines ? ': uses storylines' : ': only the top title'})
                  </span>
                </span>
              ) : (
                <span className="text-muted-foreground">No assistant booker: hire one on the Staff page.</span>
              )}
              <div className="ml-auto flex flex-wrap gap-1">
                {(
                  [
                    ['card', 'Book whole card'],
                    ['fill', 'Fill the card'],
                    ['match', 'Add a match'],
                    ['angle', 'Add an angle'],
                  ] as const
                ).map(([mode, label]) => (
                  <Button
                    key={mode}
                    size="sm"
                    variant="outline"
                    disabled={!booker}
                    onClick={() => {
                      if (mode === 'card' && segments.length > 0 && !window.confirm('Replace the current card with the assistant\'s card?')) return;
                      setAssistantMessage(assistantBook(mode, nextIsPpv ? 'PPV' : 'TV'));
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              {assistantMessage && <p className="w-full text-xs text-red-400">{assistantMessage}</p>}
            </CardContent>
          </Card>

          {nextIsPpv && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
              The next show is a pay-per-view{next?.ppv ? `: ${next.ppv.name}` : ''}
              {next?.ppv?.region ? ` in ${regionName(next.ppv.region)}` : ''}. Popularity it builds stays in that region. Bigger crowd, bigger gate, and the place to blow off your storylines.
            </p>
          )}

          <ScheduleCard />

          <VenueCard />
          <PitchesPanel />
          <AssistantPanel />
          <CreativeCard />
        </aside>
      </div>
    </div>
  );
}
