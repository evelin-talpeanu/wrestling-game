import { Flame, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlignmentBadge } from '@/components/AlignmentBadge';
import { StatBar } from '@/components/StatBar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCalendar } from '@/engine/calendar';
import { signedIds } from '@/engine/contractEngine';
import { activeFeudOf, FEUDS, feudModifier, isActive } from '@/engine/feudEngine';
import { feudStage, stableOf, STABLES, STORYLINE } from '@/engine/storylineEngine';
import { playerFeudsOf, selectCurrentWeek, useGameStore } from '@/store/gameStore';
import type { Feud, Stable } from '@/types/game';

export function FeudsPage() {
  const allFeuds = useGameStore((s) => s.feuds);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  // Feud-urile promoțiilor AI apar pe pagina World.
  const feuds = useMemo(
    () => playerFeudsOf({ feuds: allFeuds, playerPromotionId }),
    [allFeuds, playerPromotionId],
  );
  const active = feuds.filter(isActive).toSorted((a, b) => b.heat - a.heat);
  const ended = feuds.filter((f) => !isActive(f)).toReversed();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Feuds</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Rivals in the same match or angle get up to +10 rating from heat. Angles build heat (+{FEUDS.angleHeat}, +
          {FEUDS.angleHeat + FEUDS.goodAngleBonus} if rated {FEUDS.goodAngleRating}+), good matches add +
          {FEUDS.goodMatchHeat}, bad ones cost {FEUDS.badMatchHeat}. A feud left off the week's show loses{' '}
          {FEUDS.weeklyDecay} heat and ends at 0. Heat sets the stage (Build, Rising, Climax at{' '}
          {STORYLINE.climaxHeat}+). Each side can bring up to {STORYLINE.maxAlliesPerSide} allies. A blow-off match at Climax
          earns +{STORYLINE.blowOffBonus}, earlier it costs {STORYLINE.earlyBlowOffPenalty}, and it ends the storyline.
        </p>
      </div>

      <StartFeudForm />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Active</h2>
        {active.length === 0 ? (
          <p className="text-sm text-muted-foreground">No active feuds. Start one above.</p>
        ) : (
          active.map((f) => <FeudCard key={f.id} feud={f} />)
        )}
      </section>

      <StablesSection />

      {ended.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Ended</h2>
          {ended.map((f) => (
            <FeudCard key={f.id} feud={f} />
          ))}
        </section>
      )}
    </div>
  );
}

function StartFeudForm() {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const feuds = useGameStore((s) => s.feuds);
  const startFeud = useGameStore((s) => s.startFeud);
  const [a, setA] = useState<string | null>(null);
  const [b, setB] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const signed = signedIds(contracts, playerPromotionId);
  const free = wrestlers.filter((w) => signed.has(w.id) && !activeFeudOf(w.id, feuds));
  const nameOf = (id: string | null) => wrestlers.find((w) => w.id === id)?.name;

  function pick(id: string | null, other: string | null) {
    return (
      <SelectContent alignItemWithTrigger={false}>
        {free
          .filter((w) => w.id !== other)
          .map((w) => (
            <SelectItem key={w.id} value={w.id}>
              {w.name}
              <span className="text-xs text-muted-foreground">{w.alignment}</span>
            </SelectItem>
          ))}
        {id === null && free.length < 2 && <div className="p-2 text-sm text-muted-foreground">Nobody is free.</div>}
      </SelectContent>
    );
  }

  function handleStart() {
    if (!a || !b) return;
    const errs = startFeud([a, b]);
    setErrors(errs);
    if (errs.length === 0) {
      setA(null);
      setB(null);
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <div className="text-sm font-medium">Start a feud</div>
          <Select value={a} onValueChange={(v) => setA(typeof v === 'string' ? v : null)}>
            <SelectTrigger className="w-52" aria-label="First wrestler">
              <SelectValue>{() => nameOf(a) ?? 'Pick a wrestler'}</SelectValue>
            </SelectTrigger>
            {pick(a, b)}
          </Select>
        </div>
        <span className="pb-2 text-sm text-muted-foreground">vs</span>
        <Select value={b} onValueChange={(v) => setB(typeof v === 'string' ? v : null)}>
          <SelectTrigger className="w-52" aria-label="Second wrestler">
            <SelectValue>{() => nameOf(b) ?? 'Pick a rival'}</SelectValue>
          </SelectTrigger>
          {pick(b, a)}
        </Select>
        <Button disabled={!a || !b} onClick={handleStart}>
          <Plus /> Start feud
        </Button>
        {errors.length > 0 && <p className="w-full text-sm text-red-400">{errors.join(' ')}</p>}
      </CardContent>
    </Card>
  );
}

function FeudCard({ feud }: { feud: Feud }) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const currentWeek = useGameStore(selectCurrentWeek);
  const endFeud = useGameStore((s) => s.endFeud);
  const active = isActive(feud);
  const bonus = Math.round(feudModifier(feud));
  const weeks = (feud.endedWeek ?? currentWeek) - feud.startedWeek;

  return (
    <Card className={active ? undefined : 'opacity-70'}>
      <CardContent className="flex flex-wrap items-center gap-4">
        <Flame className={active ? 'size-5 text-orange-400' : 'size-5 text-muted-foreground'} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-medium">
            {feud.wrestlerIds.map((id, i) => {
              const w = wrestlers.find((x) => x.id === id);
              return (
                <span key={id} className="inline-flex items-center gap-2">
                  {i > 0 && <span className="text-muted-foreground">vs</span>}
                  <Link to={`/roster/${id}`} className="hover:underline">
                    {w?.name ?? id}
                  </Link>
                  {w && <AlignmentBadge alignment={w.alignment} />}
                </span>
              );
            })}
          </div>
          {active && <AlliesRow feud={feud} />}
          <div className="text-xs text-muted-foreground">
            Started {formatCalendar(feud.startedWeek)}
            {feud.endedWeek !== undefined && ` · ended ${formatCalendar(feud.endedWeek)}`} · {weeks} week
            {weeks === 1 ? '' : 's'}
          </div>
        </div>
        <div className="w-56 space-y-1">
          <StatBar label={active ? `Heat · ${feudStage(feud)}` : 'Heat'} value={feud.heat} />
          {active && <p className="text-right text-xs text-muted-foreground">Rating bonus +{bonus}</p>}
          {active && feud.expectation !== undefined && (
            <p className="text-right text-xs text-orange-300" title="Matches between the rivals at or above this rating add heat; 10 below it cost heat">
              Revival: fans expect {feud.expectation}+
            </p>
          )}
        </div>
        {active && (
          <Button variant="ghost" onClick={() => endFeud(feud.id)}>
            End feud
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function AlliesRow({ feud }: { feud: Feud }) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const feuds = useGameStore((s) => s.feuds);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const addAlly = useGameStore((s) => s.addAlly);
  const removeAlly = useGameStore((s) => s.removeAlly);
  const [errors, setErrors] = useState<string[]>([]);
  const signed = signedIds(contracts, playerPromotionId);
  const free = wrestlers.filter((w) => signed.has(w.id) && !activeFeudOf(w.id, feuds));
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      {([0, 1] as const).map((side) => (
        <div key={side} className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground">{nameOf(feud.wrestlerIds[side])}'s allies:</span>
          {(feud.allies?.[side] ?? []).map((id) => (
            <button
              key={id}
              type="button"
              className="rounded border px-1.5 py-0.5 hover:line-through"
              title="Remove ally"
              onClick={() => removeAlly(feud.id, id)}
            >
              {nameOf(id)}
            </button>
          ))}
          {(feud.allies?.[side] ?? []).length < STORYLINE.maxAlliesPerSide && (
            <Select
              value={null}
              onValueChange={(v) => {
                if (typeof v === 'string') setErrors(addAlly(feud.id, side, v));
              }}
            >
              <SelectTrigger className="h-7 w-36 text-xs" aria-label={`Add ally for ${nameOf(feud.wrestlerIds[side])}`}>
                <SelectValue>{() => '+ Add ally'}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {free.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
                {free.length === 0 && <div className="p-2 text-sm text-muted-foreground">Nobody is free.</div>}
              </SelectContent>
            </Select>
          )}
        </div>
      ))}
      {errors.length > 0 && <span className="text-red-400">{errors.join(' ')}</span>}
    </div>
  );
}

function StablesSection() {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const allStables = useGameStore((s) => s.stables);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const createStable = useGameStore((s) => s.createStable);
  const disbandStable = useGameStore((s) => s.disbandStable);
  const stables = useMemo(
    () => allStables.filter((s) => s.promotionId === playerPromotionId),
    [allStables, playerPromotionId],
  );
  const [name, setName] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const signed = signedIds(contracts, playerPromotionId);
  const free = wrestlers.filter((w) => signed.has(w.id) && !stableOf(w.id, allStables) && !members.includes(w.id));
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  function handleCreate() {
    const errs = createStable(name, members);
    setErrors(errs);
    if (errs.length === 0) {
      setName('');
      setMembers([]);
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Stables</h2>
      <p className="text-sm text-muted-foreground">
        Stablemates on the same side of a match, or together in an angle, earn +{STABLES.bonusPerExtraMember} per extra
        member (max +{STABLES.maxBonus}). A stable has {STABLES.minMembers}-{STABLES.maxMembers} members; one stable per
        wrestler.
      </p>
      {stables.map((s: Stable) => (
        <Card key={s.id}>
          <CardContent className="flex flex-wrap items-center gap-3">
            <span className="font-medium">{s.name}</span>
            <span className="flex-1 text-sm text-muted-foreground">{s.memberIds.map(nameOf).join(', ')}</span>
            <Button variant="ghost" onClick={() => disbandStable(s.id)}>
              Disband
            </Button>
          </CardContent>
        </Card>
      ))}
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3">
          <label className="space-y-1.5 text-sm font-medium">
            <div>Form a stable</div>
            <input
              className="h-9 w-48 rounded-md border bg-transparent px-3 text-sm"
              placeholder="Stable name"
              aria-label="Stable name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {members.map((id) => (
            <button
              key={id}
              type="button"
              className="rounded border px-2 py-1 text-sm hover:line-through"
              onClick={() => setMembers(members.filter((m) => m !== id))}
            >
              {nameOf(id)}
            </button>
          ))}
          {members.length < STABLES.maxMembers && (
            <Select value={null} onValueChange={(v) => typeof v === 'string' && setMembers([...members, v])}>
              <SelectTrigger className="w-44" aria-label="Add stable member">
                <SelectValue>{() => '+ Add member'}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {free.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button disabled={members.length < STABLES.minMembers || name.trim() === ''} onClick={handleCreate}>
            <Plus /> Form stable
          </Button>
          {errors.length > 0 && <p className="w-full text-sm text-red-400">{errors.join(' ')}</p>}
        </CardContent>
      </Card>
    </section>
  );
}