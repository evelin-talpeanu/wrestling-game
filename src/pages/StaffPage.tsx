import { Headset } from 'lucide-react';
import { useMemo, useState } from 'react';
import { StatBar } from '@/components/StatBar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { crewOf, roleScore, STAFF, STAFF_ROLE_LABELS, staffAskingWage, weeklyStaffWage } from '@/engine/staffEngine';
import { formatMoney } from '@/lib/format';
import { useGameStore } from '@/store/gameStore';
import { STAFF_ROLES, type StaffMember, type StaffRole } from '@/types/game';

const ROLE_EFFECT: Record<StaffRole, string> = {
  Referee: `±${50 / STAFF.refereeDivisor} on every match; no referee ${STAFF.noReferee}`,
  RoadAgent: `±${50 / STAFF.agentDivisor} on every segment; respect counts`,
  PlayByPlay: `with colour: ±${50 / STAFF.commentaryDivisor} on TV and PPV ratings; nobody: −20%`,
  Colour: 'averaged with play-by-play',
  Booker: 'books cards in the Booker; skill decides how much he uses storylines and style',
  Writer: 'the creative team: the two best writers decide how fast creative energy comes back',
  Trainer: 'works with the youngsters at your developmental company: a better trainer makes them improve faster',
  Scout: 'learns what wrestlers outside your roster can really do; best in their own region (Scouting page)',
};

/** Personalul (după TEW IX): arbitri, comentatori și road agents. */
export function StaffPage() {
  const staff = useGameStore((s) => s.staff);
  const promotions = useGameStore((s) => s.promotions);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const hire = useGameStore((s) => s.hireStaffMember);
  const fire = useGameStore((s) => s.fireStaffMember);
  const [message, setMessage] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<StaffRole | 'All'>('All');
  const family = useMemo(
    () => promotions.filter((p) => p.id === playerPromotionId || p.parentId === playerPromotionId),
    [promotions, playerPromotionId],
  );
  const [hireFor, setHireFor] = useState(playerPromotionId);
  const all = staff ?? [];
  const free = all
    .filter((s) => s.promotionId === undefined && (roleFilter === 'All' || s.role === roleFilter))
    .toSorted((a, b) => a.role.localeCompare(b.role) || roleScore(b) - roleScore(a));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Headset className="size-6" /> Staff
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          The best person in each role works every show. Staff are paid weekly and have no end date; firing costs{' '}
          {STAFF.severanceWeeks} weeks of pay.
        </p>
      </div>
      {message && <p className="text-sm text-emerald-400">{message}</p>}

      {family.map((p) => {
        const crew = crewOf(all, p.id);
        const mine = all.filter((s) => s.promotionId === p.id).toSorted((a, b) => a.role.localeCompare(b.role) || roleScore(b) - roleScore(a));
        const working = new Set([crew.referee, crew.roadAgent, crew.playByPlay, crew.colour].map((s) => s?.id));
        const weekly = mine.reduce((sum, s) => sum + weeklyStaffWage(s.wagePerMonth ?? 0), 0);
        return (
          <Card key={p.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-3">
                {p.name}
                <Badge variant="secondary">{formatMoney(weekly)} / week</Badge>
              </CardTitle>
              <div className="flex flex-wrap gap-2 pt-1 text-xs">
                {STAFF_ROLES.filter((r) => !mine.some((s) => s.role === r)).map((r) => (
                  <Badge key={r} variant="destructive">
                    No {STAFF_ROLE_LABELS[r].toLowerCase()}
                  </Badge>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              <StaffTable
                rows={mine}
                working={working}
                action={(s) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (!window.confirm(`Fire ${s.name}? Severance: ${formatMoney(weeklyStaffWage(s.wagePerMonth ?? 0) * STAFF.severanceWeeks)}.`)) return;
                      const paid = fire(s.id);
                      setMessage(`${s.name} was let go (${formatMoney(paid)} severance).`);
                    }}
                  >
                    Fire
                  </Button>
                )}
              />
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardHeader>
          <CardTitle>Available</CardTitle>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-sm">
            <select
              aria-label="Role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(STAFF_ROLES.find((r) => r === e.target.value) ?? 'All')}
              className="h-8 rounded-lg border bg-background px-2 text-sm"
            >
              <option value="All">All roles</option>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {STAFF_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            {family.length > 1 && (
              <>
                <span className="text-muted-foreground">Hire for</span>
                <select aria-label="Hire for" value={hireFor} onChange={(e) => setHireFor(e.target.value)} className="h-8 rounded-lg border bg-background px-2 text-sm">
                  {family.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <StaffTable
            rows={free}
            asking
            action={(s) => (
              <Button
                size="sm"
                onClick={() => {
                  const error = hire(s.id, hireFor);
                  setMessage(error ?? `${s.name} was hired for ${formatMoney(staffAskingWage(s))} a month.`);
                }}
              >
                Hire
              </Button>
            )}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function StaffTable({
  rows,
  working,
  asking,
  action,
}: {
  rows: StaffMember[];
  working?: ReadonlySet<string | undefined>;
  asking?: boolean;
  action: (s: StaffMember) => React.ReactNode;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nobody.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Role</TableHead>
            <TableHead className="text-right">Age</TableHead>
            <TableHead>Skill</TableHead>
            <TableHead>Respect</TableHead>
            <TableHead className="text-right">{asking ? 'Asks / month' : 'Wage / month'}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="font-medium">
                {s.name}
                {working?.has(s.id) && <div className="text-xs text-emerald-400">Works the shows</div>}
              </TableCell>
              <TableCell>
                {STAFF_ROLE_LABELS[s.role]}
                <div className="text-xs text-muted-foreground">{ROLE_EFFECT[s.role]}</div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{s.age}</TableCell>
              <TableCell><StatBar value={s.skill} compact /></TableCell>
              <TableCell><StatBar value={s.respect} compact /></TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(asking ? staffAskingWage(s) : (s.wagePerMonth ?? 0))}</TableCell>
              <TableCell className="text-right">{action(s)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
