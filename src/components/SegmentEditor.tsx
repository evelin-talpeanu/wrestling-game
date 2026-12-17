import { ArrowDown, ArrowUp, ChevronDown, Flame, Trash2, Trophy, Users, X } from 'lucide-react';
import { RatingBadge } from '@/components/RatingBadge';
import { useMemo, useState } from 'react';
import { AlignmentBadge } from '@/components/AlignmentBadge';
import { InjuryBadge } from '@/components/InjuryBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DURATION_LIMITS, toggleRoadAgentNote } from '@/engine/bookingValidation';
import { signedIds } from '@/engine/contractEngine';
import { feudForSegment, feudModifier } from '@/engine/feudEngine';
import { feudStage } from '@/engine/storylineEngine';
import { ANGLE_TYPE_HINTS, ANGLE_TYPE_LABELS, angleHasWinner, turnedAlignment } from '@/engine/angleEngine';
import { SHORT_AND_SWEET_MAX_MINUTES, STIPULATION_RULES } from '@/engine/balance';
import {
  AIM_HINTS,
  AIM_LABELS,
  FINISH_LABELS,
  finishOf,
  isNonFinish,
  STIPULATION_LABELS,
  MATCH_PRESETS,
  MATCH_TYPE_LABELS,
  matchTypeOf,
  MAX_SIDE_SIZE,
  MAX_SIDES,
  reshapeSides,
  sidesOf,
} from '@/engine/sidesEngine';
import { activeTagTeams, tagTeamOf } from '@/engine/tagTeamEngine';
import { cardPositionLabel, ROAD_AGENT_NOTE_LABELS } from '@/lib/card';
import { cn } from '@/lib/utils';
import { playerTitlesOf, selectBookableIds, useGameStore } from '@/store/gameStore';
import {
  ANGLE_TYPES,
  MATCH_AIMS,
  MATCH_FINISHES,
  ROAD_AGENT_NOTES,
  STIPULATIONS,
  type MatchFinish,
  type MatchType,
  type Segment,
} from '@/types/game';

const NO_TITLE = 'none';
const NO_STIPULATION = 'normal';
const NO_AIM = 'none';
const NO_ONE = 'nobody';

interface SegmentEditorProps {
  segment: Segment;
  index: number;
  total: number;
  errors: string[];
  /** Id-urile wrestlerilor deja folosiți în alte segmente (doar pentru avertizare). */
  bookedElsewhere: ReadonlySet<string>;
  /** Nota estimată (previziunea din Booker), dacă segmentul e valid. */
  estimate?: number;
  /** Deschis = toate câmpurile; închis = un rând de rezumat. Lipsă = deschis. */
  expanded?: boolean;
  onToggle?: () => void;
}

export function SegmentEditor({ segment, index, total, errors, bookedElsewhere, estimate, expanded = true, onToggle }: SegmentEditorProps) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const allTitles = useGameStore((s) => s.titles);
  const feuds = useGameStore((s) => s.feuds);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const titles = useMemo(() => playerTitlesOf({ titles: allTitles, playerPromotionId }), [allTitles, playerPromotionId]);
  // Împrumuturile săptămânii se programează ca wrestlerii cu contract.
  const bookable = useGameStore(selectBookableIds);
  const signed = useMemo(() => new Set([...signedIds(contracts, playerPromotionId), ...bookable]), [contracts, playerPromotionId, bookable]);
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
  // Blow-off: doar un meci cu ambii rivali ai unui storyline activ.
  const blowOffFeud = feuds.find(
    (f) => f.endedWeek === undefined && f.wrestlerIds.every((id) => segment.participantIds.includes(id)),
  );
  const angleType = segment.angleType ?? 'Promo';
  const position = cardPositionLabel(index, total);
  const isMain = index === total - 1;
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const available = wrestlers.filter((w) => signed.has(w.id) && !segment.participantIds.includes(w.id));

  const update = (patch: Parameters<typeof updateSegment>[1]) => updateSegment(segment.id, patch);

  // Laturile meciului. Cu un wrestler pe latură se editează ca o listă simplă; cu echipe, latură cu latură.
  const sides = sidesOf(segment);
  const [chosenPreset, setChosenPreset] = useState<MatchType | undefined>(undefined);
  const teamMode = sides.some((side) => side.length !== 1);
  // Formatul activ: cel cu exact aceste laturi; altfel, cât timp echipele se completează, ultimul ales (sau primul compatibil).
  const fits = (shape: readonly number[]) =>
    teamMode &&
    shape.some((n) => n > 1) &&
    shape.length === sides.length &&
    shape.every((n, i) => (sides[i]?.length ?? 0) <= n);
  const activePreset =
    MATCH_PRESETS.find((p) => p.shape.length === sides.length && p.shape.every((n, i) => sides[i]?.length === n)) ??
    MATCH_PRESETS.find((p) => p.type === chosenPreset && fits(p.shape)) ??
    MATCH_PRESETS.find((p) => fits(p.shape));
  const setSides = (next: string[][]) => update({ sides: next });
  const setSide = (index: number, ids: string[]) => setSides(sides.map((side, i) => (i === index ? ids : side)));
  const sideName = (i: number) => `Side ${String.fromCharCode(65 + i)}`;
  // Echipele care se pot alege: active la promoția jucătorului și fără membri deja în meci.
  const teamChoices = activeTeams.filter((t) => t.wrestlerIds.every((id) => !segment.participantIds.includes(id)));

  const chip = (id: string, onRemove: () => void) => {
    const w = wrestlers.find((x) => x.id === id);
    return (
      <span key={id} className="inline-flex items-center gap-2 rounded-full border bg-muted/40 py-1 pr-1 pl-3 text-sm">
        {nameOf(id)}
        {titles.some((t) => t.holderIds.includes(id)) && <Trophy className="size-3.5 text-amber-400" aria-label="Champion" />}
        {w && <AlignmentBadge alignment={w.alignment} />}
        {w?.injury && <InjuryBadge injury={w.injury} />}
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
          <SelectItem key={w.id} value={w.id} disabled={w.injury !== undefined}>
            {w.name}
            <span className="text-xs text-muted-foreground">
              {w.injury ? `injured · ${w.injury.weeksLeft} wk` : w.push}
            </span>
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
            {estimate !== undefined && <RatingBadge rating={estimate} />}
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
            {onToggle && (
              <Button variant="ghost" size="icon-sm" aria-label={expanded ? 'Collapse segment' : 'Edit segment'} aria-expanded={expanded} onClick={onToggle}>
                <ChevronDown className={cn('transition-transform duration-150', expanded && 'rotate-180')} />
              </Button>
            )}
          </div>
        </div>

        {!expanded && (
          <button type="button" onClick={onToggle} className="block w-full text-left text-sm hover:text-foreground">
            <SegmentSummary segment={segment} nameOf={nameOf} titleName={titles.find((t) => t.id === segment.titleId)?.name} />
            {errors.length > 0 && <span className="mt-1 block text-red-400">{errors.length} problem{errors.length === 1 ? '' : 's'}: {errors[0]}</span>}
          </button>
        )}

        {expanded && (
        <>

        {/* Participanți */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-sm font-medium">{isMatch ? 'Wrestlers' : 'Participants'}</div>
            {isMatch && (
              <div className="flex flex-wrap rounded-lg border p-0.5" role="group" aria-label="Match type">
                {MATCH_PRESETS.map((preset) => {
                  const active = activePreset?.type === preset.type;
                  return (
                    <button
                      key={preset.type}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setChosenPreset(preset.type);
                        setSides(reshapeSides(segment.participantIds, preset.shape));
                      }}
                      className={cn(
                        'rounded-md px-2.5 py-0.5 text-xs font-medium transition-colors',
                        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {MATCH_TYPE_LABELS[preset.type]}
                    </button>
                  );
                })}
              </div>
            )}
            {isMatch && sides.length > 1 && sides.every((s) => s.length > 0) && !activePreset && (
              <span className="text-xs text-muted-foreground">{MATCH_TYPE_LABELS[matchTypeOf(sides)]}</span>
            )}
          </div>
          {isMatch && teamMode ? (
            <div className="space-y-2">
              {sides.map((team, i) => {
                const known = tagTeamOf(team, tagTeams);
                return (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <span className="w-14 text-xs font-semibold text-muted-foreground uppercase">{sideName(i)}</span>
                    {team.map((id) => chip(id, () => setSide(i, team.filter((p) => p !== id))))}
                    {known && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-300">
                        <Users className="size-3.5" /> {known.name}
                      </span>
                    )}
                    {team.length < MAX_SIDE_SIZE && addSelect((id) => setSide(i, [...team, id]))}
                    {sides.length > 2 && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${sideName(i)}`}
                        onClick={() => setSides(sides.filter((_, k) => k !== i))}
                      >
                        <X />
                      </Button>
                    )}
                    {teamChoices.length > 0 && (
                      <Select
                        value={null}
                        onValueChange={(v) => {
                          const picked = teamChoices.find((t) => t.id === v);
                          if (picked) setSide(i, [...picked.wrestlerIds]);
                        }}
                      >
                        <SelectTrigger className="w-44" aria-label={`Pick a tag team for ${sideName(i)}`}>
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
              {sides.length < MAX_SIDES && (
                <Button variant="outline" size="sm" onClick={() => setSides([...sides, []])}>
                  + Add side
                </Button>
              )}
            </div>
          ) : isMatch ? (
            // Un wrestler pe latură (singles, triple threat, fatal 4-way): fiecare wrestler adăugat e o latură nouă.
            <div className="flex flex-wrap items-center gap-2">
              {segment.participantIds.map((id) =>
                chip(id, () => setSides(sides.filter((side) => !side.includes(id)))),
              )}
              {sides.length < MAX_SIDES && addSelect((id) => setSides([...sides, [id]]))}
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
          {!isMatch && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Angle type</div>
              <Select
                value={angleType}
                onValueChange={(v) => {
                  const next = ANGLE_TYPES.find((t) => t === v);
                  update({ angleType: next === 'Promo' ? undefined : next });
                }}
              >
                <SelectTrigger className="w-40" aria-label="Angle type">
                  <SelectValue>
                    {(v: string | null) => ANGLE_TYPE_LABELS[ANGLE_TYPES.find((t) => t === v) ?? 'Promo']}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="min-w-72">
                  {ANGLE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {ANGLE_TYPE_LABELS[t]}
                      <span className="text-xs text-muted-foreground">{ANGLE_TYPE_HINTS[t]}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {!isMatch && angleHasWinner(angleType) && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Comes out on top</div>
              <Select
                value={segment.angleWinnerId ?? NO_ONE}
                onValueChange={(v) => update({ angleWinnerId: typeof v === 'string' && v !== NO_ONE ? v : undefined })}
              >
                <SelectTrigger className="w-48" aria-label="Comes out on top">
                  <SelectValue>{(v: string | null) => (v && v !== NO_ONE ? nameOf(v) : 'Nobody (even)')}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_ONE}>Nobody (even)</SelectItem>
                  {segment.participantIds.map((id) => (
                    <SelectItem key={id} value={id}>
                      {nameOf(id)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {!isMatch && angleType === 'Turn' && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Who turns</div>
              <Select
                value={segment.turnId ?? null}
                onValueChange={(v) => update({ turnId: typeof v === 'string' ? v : undefined })}
                disabled={segment.participantIds.length === 0}
              >
                <SelectTrigger className="w-56" aria-label="Who turns">
                  <SelectValue>{(v: string | null) => (v ? nameOf(v) : 'Pick who turns')}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {segment.participantIds.map((id) => {
                    const w = wrestlers.find((x) => x.id === id);
                    return (
                      <SelectItem key={id} value={id}>
                        {nameOf(id)}
                        {w && (
                          <span className="text-xs text-muted-foreground">
                            {w.alignment} → {turnedAlignment(w.alignment)} · charisma {w.entertainment.charisma}
                          </span>
                        )}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          )}
          {isMatch && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">{teamMode ? 'Winner (wins the fall)' : 'Winner'}</div>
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
          {isMatch && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Finish</div>
              <Select
                value={finishOf(segment)}
                onValueChange={(v) => {
                  const finish = MATCH_FINISHES.find((f) => f === v);
                  update({ finish: finish === 'Pinfall' ? undefined : finish });
                }}
              >
                <SelectTrigger className="w-40" aria-label="Finish">
                  <SelectValue>{(v: MatchFinish | null) => FINISH_LABELS[v ?? 'Pinfall']}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {MATCH_FINISHES.map((f) => (
                    <SelectItem
                      key={f}
                      value={f}
                      disabled={
                        ((f === 'DQ' || f === 'CountOut') && (sides.length !== 2 || segment.stipulation !== undefined)) ||
                        (segment.stipulation === 'SubmissionMatch' && f !== 'Submission')
                      }
                    >
                      {FINISH_LABELS[f]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isMatch && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Stipulation</div>
              <Select
                value={segment.stipulation ?? NO_STIPULATION}
                onValueChange={(v) => {
                  const stipulation = STIPULATIONS.find((s) => s === v);
                  // O stipulație nu are DQ / count-out; un Submission Match se termină prin submission.
                  const finish =
                    stipulation === 'SubmissionMatch'
                      ? 'Submission'
                      : stipulation && isNonFinish(segment)
                        ? undefined
                        : segment.finish;
                  update({ stipulation, finish });
                }}
              >
                <SelectTrigger className="w-48" aria-label="Stipulation">
                  <SelectValue>
                    {(v: string | null) => {
                      const s = STIPULATIONS.find((x) => x === v);
                      return s ? STIPULATION_LABELS[s] : 'Normal match';
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="min-w-72">
                  <SelectItem value={NO_STIPULATION}>Normal match</SelectItem>
                  {STIPULATIONS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {STIPULATION_LABELS[s]}
                      <span className="text-xs text-muted-foreground">
                        +{STIPULATION_RULES[s].ratingBonus} · {STIPULATION_RULES[s].featured} ·{' '}
                        {Math.round(STIPULATION_RULES[s].injuryChance * 100)}% injury risk
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isMatch && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Aim</div>
              <Select
                value={segment.aim ?? NO_AIM}
                onValueChange={(v) => {
                  const aim = MATCH_AIMS.find((a) => a === v);
                  // Short and Sweet: cel mult 8 minute.
                  const durationMinutes =
                    aim === 'ShortAndSweet'
                      ? Math.min(segment.durationMinutes, SHORT_AND_SWEET_MAX_MINUTES)
                      : segment.durationMinutes;
                  update({ aim, durationMinutes });
                }}
              >
                <SelectTrigger className="w-44" aria-label="Match aim">
                  <SelectValue>
                    {(v: string | null) => {
                      const a = MATCH_AIMS.find((x) => x === v);
                      return a ? AIM_LABELS[a] : 'No aim';
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="min-w-80">
                  <SelectItem value={NO_AIM}>No aim</SelectItem>
                  {MATCH_AIMS.map((a) => (
                    <SelectItem key={a} value={a}>
                      {AIM_LABELS[a]}
                      <span className="text-xs text-muted-foreground">{AIM_HINTS[a]}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isMatch && (
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Run-in</div>
              <Select
                value={segment.runInId ?? NO_ONE}
                onValueChange={(v) => update({ runInId: typeof v === 'string' && v !== NO_ONE ? v : undefined })}
              >
                <SelectTrigger className="w-44" aria-label="Run-in">
                  <SelectValue>{(v: string | null) => (v && v !== NO_ONE ? nameOf(v) : 'No run-in')}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="min-w-64">
                  <SelectItem value={NO_ONE}>No run-in</SelectItem>
                  {available.map((w) => (
                    <SelectItem key={w.id} value={w.id} disabled={w.injury !== undefined}>
                      {w.name}
                      <span className="text-xs text-muted-foreground">dirty finish · -1 rating</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isMatch && blowOffFeud && (
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                checked={segment.blowOff === true}
                onChange={(e) => update({ blowOff: e.target.checked || undefined })}
              />
              Blow-off <span className="text-xs text-muted-foreground">({feudStage(blowOffFeud)}: ends the storyline)</span>
            </label>
          )}
          {isMatch && (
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
                  {titles
                    .filter((t) => (t.tier === 'Tag') === teamMode)
                    .map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                      <span className="text-xs text-muted-foreground">
                        {t.holderIds.length > 0 ? t.holderIds.map(nameOf).join(' & ') : 'Vacant'}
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
        </>
        )}
      </CardContent>
    </Card>
  );
}

/** Rezumatul unui segment închis: laturile (sau participanții), câștigătorul, titlul și durata. */
function SegmentSummary({ segment, nameOf, titleName }: { segment: Segment; nameOf: (id: string) => string; titleName: string | undefined }) {
  const who =
    segment.type === 'Match'
      ? sidesOf(segment)
          .map((side) => side.map(nameOf).join(' & '))
          .join(' vs ')
      : segment.participantIds.map(nameOf).join(', ');
  const winner = segment.type === 'Match' ? segment.winnerId : segment.angleWinnerId;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className="font-medium">{who || (segment.type === 'Match' ? 'No wrestlers yet' : 'No participants yet')}</span>
      <span className="text-muted-foreground">
        {segment.type === 'Angle' ? (segment.angleType ?? 'Promo') : ''}
        {winner ? `${segment.type === 'Angle' ? ' · ' : ''}${nameOf(winner)} wins` : ''}
        {titleName ? ` · ${titleName}` : ''} · {segment.durationMinutes} min
      </span>
    </span>
  );
}
