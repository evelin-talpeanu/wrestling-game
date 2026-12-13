import { ArrowDown, ArrowUp, Flame, Trash2, Trophy, Users, X } from 'lucide-react';
import { useMemo } from 'react';
import { AlignmentBadge } from '@/components/AlignmentBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DURATION_LIMITS, toggleRoadAgentNote } from '@/engine/bookingValidation';
import { signedIds } from '@/engine/contractEngine';
import { feudForSegment, feudModifier } from '@/engine/feudEngine';
import { activeTagTeams, TAG_TEAM_SIZE, tagTeamOf } from '@/engine/tagTeamEngine';
import { cardPositionLabel, ROAD_AGENT_NOTE_LABELS } from '@/lib/card';
import { cn } from '@/lib/utils';
import { playerTitlesOf, useGameStore } from '@/store/gameStore';
import { ROAD_AGENT_NOTES, type Segment } from '@/types/game';

const NO_TITLE = 'none';

interface SegmentEditorProps {
  segment: Segment;
  index: number;
  total: number;
  errors: string[];
  /** Id-urile wrestlerilor deja folosiți în alte segmente (doar pentru avertizare). */
  bookedElsewhere: ReadonlySet<string>;
}

export function SegmentEditor({ segment, index, total, errors, bookedElsewhere }: SegmentEditorProps) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const allTitles = useGameStore((s) => s.titles);
  const feuds = useGameStore((s) => s.feuds);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const titles = useMemo(() => playerTitlesOf({ titles: allTitles, playerPromotionId }), [allTitles, playerPromotionId]);
  const signed = useMemo(() => signedIds(contracts, playerPromotionId), [contracts, playerPromotionId]);
  const tagTeams = useGameStore((s) => s.tagTeams);
  const activeTeams = useMemo(
    () => activeTagTeams(tagTeams, contracts, playerPromotionId),
    [tagTeams, contracts, playerPromotionId],
  );
  const feud = feudForSegment(segment, feuds);
  const updateSegment = useGameStore((s) => s.updateSegment);
  const removeSegment = useGameStore((s) => s.removeSegment);
  const moveSegment = useGameStore((s) => s.moveSegment);

  const isMatch = segment.type === 'Match';
  const position = cardPositionLabel(index, total);
  const isMain = index === total - 1;
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const available = wrestlers.filter((w) => signed.has(w.id) && !segment.participantIds.includes(w.id));

  const update = (patch: Parameters<typeof updateSegment>[1]) => updateSegment(segment.id, patch);

  /** Singles ↔ Tag: la Tag, primii 4 participanți devin echipele (2 + 2). */
  const setTag = (on: boolean) => {
    if (on === (segment.teams !== undefined)) return;
    const ids = segment.participantIds;
    update(on ? { teams: [ids.slice(0, TAG_TEAM_SIZE), ids.slice(TAG_TEAM_SIZE, TAG_TEAM_SIZE * 2)] } : { teams: undefined });
  };
  const setTeam = (index: number, ids: string[]) => {
    if (!segment.teams) return;
    const [a, b] = segment.teams;
    update({ teams: index === 0 ? [ids, b] : [a, ids] });
  };
  // Echipele care se pot alege: active la promoția jucătorului și fără membri deja în meci.
  const teamChoices = activeTeams.filter((t) => t.wrestlerIds.every((id) => !segment.participantIds.includes(id)));

  const chip = (id: string, onRemove: () => void) => {
    const w = wrestlers.find((x) => x.id === id);
    return (
      <span key={id} className="inline-flex items-center gap-2 rounded-full border bg-muted/40 py-1 pr-1 pl-3 text-sm">
        {nameOf(id)}
        {titles.some((t) => t.holderId === id) && <Trophy className="size-3.5 text-amber-400" aria-label="Champion" />}
        {w && <AlignmentBadge alignment={w.alignment} />}
        {bookedElsewhere.has(id) && (
          <span className="text-xs text-amber-400" title="Also booked in another segment">
            ×2
          </span>
        )}
        <button
          type="button"
          aria-label={`Remove ${nameOf(id)}`}
          className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onRemove}
        >
          <X className="size-3.5" />
        </button>
      </span>
    );
  };

  const addSelect = (onAdd: (id: string) => void) => (
    <Select
      value={null}
      onValueChange={(v) => {
        if (typeof v === 'string') onAdd(v);
      }}
    >
      <SelectTrigger className="w-48" aria-label="Add wrestler">
        <SelectValue>{() => '+ Add wrestler'}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {available.map((w) => (
          <SelectItem key={w.id} value={w.id}>
            {w.name}
            <span className="text-xs text-muted-foreground">{w.push}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Card className={cn(isMain && 'ring-1 ring-amber-500/40')}>
      <CardContent className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={cn(
              'rounded-md px-2 py-0.5 text-xs font-semibold uppercase',
              isMain ? 'bg-amber-500/15 text-amber-300' : 'bg-muted text-muted-foreground',
            )}
          >
            {position}
          </span>
          <div className="flex rounded-lg border p-0.5" role="group" aria-label="Segment type">
            {(['Match', 'Angle'] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={segment.type === type}
                onClick={() => update({ type })}
                className={cn(
                  'rounded-md px-3 py-1 text-sm font-medium transition-colors',
                  segment.type === type ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {type}
              </button>
            ))}
          </div>
          {feud && (
            <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 px-2 py-0.5 text-xs font-medium text-orange-300">
              <Flame className="size-3.5" /> Feud · heat {feud.heat} · +{Math.round(feudModifier(feud))}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Move up (earlier on the card)"
              disabled={index === 0}
              onClick={() => moveSegment(segment.id, -1)}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Move down (later on the card)"
              disabled={index === total - 1}
              onClick={() => moveSegment(segment.id, 1)}
            >
              <ArrowDown />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Remove segment" onClick={() => removeSegment(segment.id)}>
              <Trash2 />
            </Button>
          </div>
        </div>

        {/* Participanți */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-sm font-medium">{isMatch ? 'Wrestlers' : 'Participants'}</div>
            {isMatch && (
              <div className="flex rounded-lg border p-0.5" role="group" aria-label="Match type">
                {(['Singles', 'Tag'] as const).map((kind) => {
                  const active = (kind === 'Tag') === (segment.teams !== undefined);
                  return (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTag(kind === 'Tag')}
                      className={cn(
                        'rounded-md px-2.5 py-0.5 text-xs font-medium transition-colors',
                        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {kind}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {segment.teams ? (
            <div className="space-y-2">
              {segment.teams.map((team, i) => {
                const known = tagTeamOf(team, tagTeams);
                return (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <span className="w-14 text-xs font-semibold text-muted-foreground uppercase">Team {i === 0 ? 'A' : 'B'}</span>
                    {team.map((id) => chip(id, () => setTeam(i, team.filter((p) => p !== id))))}
                    {known && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-300">
                        <Users className="size-3.5" /> {known.name}
                      </span>
                    )}
                    {team.length < TAG_TEAM_SIZE && addSelect((id) => setTeam(i, [...team, id]))}
                    {teamChoices.length > 0 && (
                      <Select
                        value={null}
                        onValueChange={(v) => {
                          const picked = teamChoices.find((t) => t.id === v);
                          if (picked) setTeam(i, [...picked.wrestlerIds]);
                        }}
                      >
                        <SelectTrigger className="w-44" aria-label={`Pick a tag team for team ${i === 0 ? 'A' : 'B'}`}>
                          <SelectValue>{() => 'Use a tag team'}</SelectValue>
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          {teamChoices.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.name}
                              <span className="text-xs text-muted-foreground">{t.wrestlerIds.map(nameOf).join(' & ')}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {segment.participantIds.map((id) =>
                chip(id, () => update({ participantIds: segment.participantIds.filter((p) => p !== id) })),
              )}
              {addSelect((id) => update({ participantIds: [...segment.participantIds, id] }))}
            </div>
          )}
        </div>

        {/* Câștigător + durată */}
        <div className="flex flex-wrap items-end gap-4">
          {isMatch && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">{segment.teams ? 'Winner (gets the pin)' : 'Winner'}</div>
              <Select
                value={segment.winnerId ?? null}
                onValueChange={(v) => update({ winnerId: typeof v === 'string' ? v : undefined })}
                disabled={segment.participantIds.length === 0}
              >
                <SelectTrigger className="w-48" aria-label="Winner">
                  <SelectValue>{(v: string | null) => (v ? nameOf(v) : 'Pick a winner')}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {segment.participantIds.map((id) => (
                    <SelectItem key={id} value={id}>
                      {nameOf(id)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isMatch && !segment.teams && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Title</div>
              <Select
                value={segment.titleId ?? NO_TITLE}
                onValueChange={(v) =>
                  update({ titleId: typeof v === 'string' && v !== NO_TITLE ? v : undefined })
                }
              >
                <SelectTrigger className="w-60" aria-label="Title on the line">
                  <SelectValue>
                    {(v: string | null) => titles.find((t) => t.id === v)?.name ?? 'Non-title match'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="min-w-80">
                  <SelectItem value={NO_TITLE}>Non-title match</SelectItem>
                  {titles.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                      <span className="text-xs text-muted-foreground">
                        {t.holderId ? nameOf(t.holderId) : 'Vacant'}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <label className="space-y-1.5">
            <div className="text-sm font-medium">Duration (min)</div>
            <Input
              type="number"
              min={DURATION_LIMITS.min}
              max={DURATION_LIMITS.max}
              step={1}
              value={Number.isFinite(segment.durationMinutes) ? segment.durationMinutes : ''}
              onChange={(e) => update({ durationMinutes: e.target.valueAsNumber })}
              className="w-24"
            />
          </label>
        </div>

        {/* Road Agent Notes */}
        {isMatch && (
          <div className="space-y-2">
            <div className="text-sm font-medium">Road Agent Notes</div>
            <div className="flex flex-wrap gap-2">
              {ROAD_AGENT_NOTES.map((note) => {
                const active = segment.roadAgentNotes.includes(note);
                return (
                  <button
                    key={note}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ roadAgentNotes: toggleRoadAgentNote(segment.roadAgentNotes, note) })}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:border-foreground/30 hover:text-foreground',
                    )}
                  >
                    {ROAD_AGENT_NOTE_LABELS[note]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {errors.length > 0 && (
          <ul className="space-y-0.5 text-sm text-red-400">
            {errors.map((e) => (
              <li key={e}>• {e}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
