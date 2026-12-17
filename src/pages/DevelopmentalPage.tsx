import { DEV_FOCUSES } from '@/types/game';
import { FOCUS_LABELS, gainsText } from '@/lib/development';
import { trainerFactor } from '@/engine/developmentEngine';
import { ArrowDownToLine, ArrowUpFromLine, GraduationCap, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { RatingBadge } from '@/components/RatingBadge';
import { StatBar } from '@/components/StatBar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DEVELOPMENT } from '@/engine/developmentEngine';
import { weeksRemaining } from '@/engine/contractEngine';
import { formatMoney } from '@/lib/format';
import { primaryStyle } from '@/lib/roster';
import { selectCurrentWeek, useGameStore } from '@/store/gameStore';
import type { Promotion, Wrestler } from '@/types/game';

/**
 * Developmental (ca child companies din TEW IX): filialele jucătorului își rulează singure show-urile; jucătorul
 * trimite wrestleri acolo să se antreneze și să prindă experiență, apoi îi aduce în rosterul principal.
 */
export function DevelopmentalPage() {
  const promotions = useGameStore((s) => s.promotions);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const children = useMemo(() => promotions.filter((p) => p.parentId === playerPromotionId), [promotions, playerPromotionId]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <GraduationCap className="size-6" /> Developmental
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Your developmental promotion runs its own weekly show with the wrestlers you send there. It has no money of
          its own: each week its profit or loss lands in your budget, and you pay the contracts. Wrestlers there train
          every week (up to {DEVELOPMENT.youngUntil}: {Math.round(DEVELOPMENT.youngChance * 100)}% chance of +1 to a
          ring skill; up to {DEVELOPMENT.midUntil}: {Math.round(DEVELOPMENT.midChance * 100)}%; training stops at{' '}
          {DEVELOPMENT.trainingCap}) and build popularity on its shows. Pick a focus to double the chance on one skill (mic, basics and experience too) at the cost of the others; a trainer speeds everything up, and youngsters who appear on its shows gain experience. Call them up when they are ready; a called-up
          champion gives up the developmental title.
        </p>
      </div>
      {children.length === 0 ? (
        <p className="text-sm text-muted-foreground">Your promotion has no developmental promotion. You can add one in the Editor.</p>
      ) : (
        children.map((child) => <ChildCard key={child.id} child={child} />)
      )}
    </div>
  );
}

function ChildCard({ child }: { child: Promotion }) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const titles = useGameStore((s) => s.titles);
  const worldShows = useGameStore((s) => s.worldShows);
  const ledger = useGameStore((s) => s.ledger);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const currentWeek = useGameStore(selectCurrentWeek);
  const moveDevelopmental = useGameStore((s) => s.moveDevelopmental);
  const staff = useGameStore((s) => s.staff);
  const devFocus = useGameStore((s) => s.devFocus);
  const devGains = useGameStore((s) => s.devGains);
  const setDevFocus = useGameStore((s) => s.setDevFocus);
  const trainer = (staff ?? []).filter((m) => m.role === 'Trainer' && m.promotionId === child.id).toSorted((a, b) => b.skill - a.skill)[0];
  const [sendId, setSendId] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const rosterAt = (promotionId: string) => {
    const ids = new Set(contracts.filter((c) => c.promotionId === promotionId).map((c) => c.wrestlerId));
    return wrestlers.filter((w) => ids.has(w.id));
  };
  const roster = rosterAt(child.id).toSorted((a, b) => b.popularity - a.popularity);
  const main = rosterAt(playerPromotionId).toSorted((a, b) => a.age - b.age || a.popularity - b.popularity);
  const shows = worldShows.filter((s) => s.promotionId === child.id);
  const last = shows.at(-1);
  const childTitles = titles.filter((t) => t.promotionId === child.id);
  const lastWeekMoney = ledger?.filter((e) => e.category === 'Developmental').at(-1)?.amount;
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const weeksLeft = (w: Wrestler) => {
    const c = contracts.find((x) => x.wrestlerId === w.id && x.promotionId === child.id);
    return c ? weeksRemaining(c, currentWeek) : 0;
  };

  function move(w: Wrestler, to: string) {
    const error = moveDevelopmental(w.id, to);
    setMessage(error ?? (to === child.id ? `${w.name} was sent to ${child.name}.` : `${w.name} was called up.`));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-3 text-xl">
          {child.name}
          <Badge variant="secondary">Prestige {child.prestige}</Badge>
        </CardTitle>
        <dl className="flex flex-wrap gap-x-8 gap-y-2 pt-1 text-sm">
          <Stat label="Roster" value={String(roster.length)} />
          <Stat label="Trainer" value={trainer ? `${trainer.name} (${trainer.skill}) · training ×${trainerFactor(staff, child.id).toFixed(2)}` : 'None: hire one on the Staff page'} />
          <Stat label="Last show" value={last ? `${last.name} · ${last.overallRating ?? 0}` : '—'} />
          <Stat label="Last week's result" value={lastWeekMoney !== undefined ? formatMoney(lastWeekMoney) : '—'} />
          {childTitles.map((t) => (
            <Stat key={t.id} label={t.name} value={t.holderIds.map(nameOf).join(' & ') || 'Vacant'} />
          ))}
        </dl>
      </CardHeader>
      <CardContent className="space-y-4">
        {message && <p className="text-sm text-emerald-400">{message}</p>}
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Wrestler</TableHead>
                <TableHead className="text-right">Age</TableHead>
                <TableHead>Style</TableHead>
                <TableHead>Popularity</TableHead>
                <TableHead>Psychology</TableHead>
                <TableHead>Mic</TableHead>
                <TableHead>Morale</TableHead>
                <TableHead>Focus</TableHead>
                <TableHead className="text-right">Last year</TableHead>
                <TableHead className="text-right">Contract</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {roster.map((w) => {
                const style = primaryStyle(w);
                const champion = childTitles.some((t) => t.holderIds.includes(w.id));
                return (
                  <TableRow key={w.id}>
                    <TableCell className="font-medium">
                      <Link to={`/roster/${w.id}`} className="inline-flex items-center gap-1.5 hover:underline">
                        {w.name}
                        {champion && <Trophy className="size-3.5 text-amber-400" />}
                      </Link>
                      {w.popularity >= DEVELOPMENT.callUpPopularity && <div className="text-xs text-emerald-400">Ready for the main roster</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{w.age}</TableCell>
                    <TableCell>
                      {style.style} <span className="text-muted-foreground tabular-nums">({style.value})</span>
                    </TableCell>
                    <TableCell><StatBar value={w.popularity} compact /></TableCell>
                    <TableCell><StatBar value={w.inRing.psychology} compact /></TableCell>
                    <TableCell><StatBar value={w.entertainment.mic} compact /></TableCell>
                    <TableCell><StatBar value={w.morale} compact /></TableCell>
                    <TableCell>
                      <select
                        aria-label={`Training focus of ${w.name}`}
                        value={devFocus?.[w.id] ?? ''}
                        onChange={(e) => setDevFocus(w.id, DEV_FOCUSES.find((x) => x === e.target.value) ?? null)}
                        className="h-8 rounded-lg border bg-background px-2 text-sm"
                      >
                        <option value="">No focus</option>
                        {DEV_FOCUSES.map((x) => (
                          <option key={x} value={x}>
                            {FOCUS_LABELS[x]}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell className="text-right tabular-nums" title={gainsText(devGains?.[w.id])}>
                      +{devGains?.[w.id]?.length ?? 0}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{weeksLeft(w)} wks</TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (champion && !window.confirm(`${w.name} will give up the ${child.name} title. Call up?`)) return;
                          move(w, playerPromotionId);
                        }}
                      >
                        <ArrowUpFromLine /> Call up
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {roster.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} className="py-8 text-center text-muted-foreground">
                    Nobody here yet. Send some prospects down.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Send down from your roster:</span>
          <select
            aria-label="Wrestler to send down"
            value={sendId}
            onChange={(e) => setSendId(e.target.value)}
            className="h-8 rounded-lg border bg-background px-2 text-sm"
          >
            <option value="">Choose a wrestler…</option>
            {main.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {w.age} · pop {w.popularity}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            disabled={sendId === ''}
            onClick={() => {
              const w = main.find((x) => x.id === sendId);
              if (!w) return;
              move(w, child.id);
              setSendId('');
            }}
          >
            <ArrowDownToLine /> Send down
          </Button>
          <span className="text-xs text-muted-foreground">They leave your titles, storylines and stables, and keep their contract.</span>
        </div>
        {last && (
          <div className="text-sm">
            <div className="mb-1 font-medium">Last show</div>
            <ul className="space-y-0.5">
              {last.segments.map((seg) => (
                <li key={seg.id} className="flex items-center gap-2">
                  <RatingBadge rating={seg.rating ?? 0} />
                  {seg.participantIds.map(nameOf).join(seg.type === 'Match' ? ' vs ' : ', ')}
                  {seg.winnerId && <span className="text-muted-foreground">· {nameOf(seg.winnerId)} won</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
