import { School } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { regionName } from '@/engine/regionEngine';
import { SCHOOLS, schoolWeeklyCost } from '@/engine/schoolEngine';
import { potentialOf } from '@/engine/skillEngine';
import { formatMoney } from '@/lib/format';
import { primaryStyle } from '@/lib/roster';
import { selectCurrentWeek, useGameStore } from '@/store/gameStore';
import { REGION_IDS, type RegionId, type TrainingSchool } from '@/types/game';

/** Școlile de antrenament (după TEW IX): absolvenți noi în fiecare ianuarie. */
export function SchoolsPage() {
  const schools = useGameStore((s) => s.schools);
  const promotions = useGameStore((s) => s.promotions);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const firstRefusal = useGameStore((s) => s.firstRefusal);
  const week = useGameStore(selectCurrentWeek);
  const setAffiliation = useGameStore((s) => s.setSchoolAffiliation);
  const buildDojo = useGameStore((s) => s.buildDojo);
  const upgradeDojo = useGameStore((s) => s.upgradeDojo);
  const closeDojo = useGameStore((s) => s.closeDojo);
  const [message, setMessage] = useState<string | null>(null);
  const [dojoName, setDojoName] = useState('');
  const [dojoRegion, setDojoRegion] = useState<RegionId>('NorthAmerica');
  const all = schools ?? [];
  const mine = all.find((s) => s.ownerId === playerPromotionId);
  const promoName = (id: string) => promotions.find((p) => p.id === id)?.name ?? id;
  const signedTo = useMemo(() => new Map(contracts.map((c) => [c.wrestlerId, c.promotionId])), [contracts]);
  // Absolvenții generați în joc, cei mai noi primii.
  const graduates = useMemo(
    () => wrestlers.filter((w) => w.trainedAt !== undefined && !w.retired).toSorted((a, b) => b.id.localeCompare(a.id)).slice(0, 40),
    [wrestlers],
  );
  const reserved = Object.entries(firstRefusal ?? {}).filter(([, r]) => r.untilWeek >= week && r.promotionId === playerPromotionId);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <School className="size-6" /> Training schools
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Every January each school graduates {SCHOOLS.graduatesPerFacility} wrestlers per facility level, aged {SCHOOLS.minAge}–
          {SCHOOLS.maxAge}; the training level sets their skills and potential. An affiliate pays {SCHOOLS.affiliateShare * 100}% of
          the running cost and gets {SCHOOLS.firstRefusalWeeks} weeks of first refusal: nobody else can sign the graduates
          in that time. A dojo of your own costs {formatMoney(SCHOOLS.dojoCost)} and its full running cost.
        </p>
      </div>
      {message && <p className="text-sm text-emerald-400">{message}</p>}

      {reserved.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your first refusal</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-sm">
            {reserved.map(([id, r]) => (
              <Link key={id} to={`/roster/${id}`} className="rounded-md border px-2 py-1 hover:bg-muted">
                {wrestlers.find((w) => w.id === id)?.name ?? id} <span className="text-muted-foreground">until week {r.untilWeek}</span>
              </Link>
            ))}
            <p className="w-full text-xs text-muted-foreground">Sign them from the Contracts page.</p>
          </CardContent>
        </Card>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>School</TableHead>
              <TableHead>Region</TableHead>
              <TableHead className="text-right">Graduates / year</TableHead>
              <TableHead className="text-right">Training</TableHead>
              <TableHead className="text-right">Cost / week</TableHead>
              <TableHead>Run by</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {all.map((s) => (
              <SchoolRow
                key={s.id}
                school={s}
                playerPromotionId={playerPromotionId}
                promoName={promoName}
                action={
                  s.kind === 'School' ? (
                    (s.affiliateIds ?? []).includes(playerPromotionId) ? (
                      <Button size="sm" variant="outline" onClick={() => setMessage(setAffiliation(s.id, false) ?? `You left ${s.name}.`)}>
                        Leave
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => setMessage(setAffiliation(s.id, true) ?? `You are now affiliated with ${s.name}.`)}>
                        Affiliate
                      </Button>
                    )
                  ) : null
                }
              />
            ))}
          </TableBody>
        </Table>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your dojo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {mine ? (
            <>
              <p>
                <span className="font-medium">{mine.name}</span> · {regionName(mine.region)} · {mine.facility * SCHOOLS.graduatesPerFacility}{' '}
                graduates a year · training {mine.training}/{SCHOOLS.maxTraining} · {formatMoney(schoolWeeklyCost(mine))} a week
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={mine.facility >= SCHOOLS.maxFacility} onClick={() => setMessage(upgradeDojo(mine.id, 'facility') ?? 'Facility upgraded.')}>
                  Bigger facility ({formatMoney(SCHOOLS.facilityUpgrade)})
                </Button>
                <Button size="sm" variant="outline" disabled={mine.training >= SCHOOLS.maxTraining} onClick={() => setMessage(upgradeDojo(mine.id, 'training') ?? 'Training upgraded.')}>
                  Better training ({formatMoney(SCHOOLS.trainingUpgrade)})
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    if (!window.confirm(`Close ${mine.name}? It carries on as an independent school.`)) return;
                    closeDojo(mine.id);
                    setMessage(`${mine.name} is now independent.`);
                  }}
                >
                  Close
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Dojo name" placeholder="Dojo name" value={dojoName} onChange={(e) => setDojoName(e.target.value)} className="w-56" />
              <select aria-label="Dojo region" value={dojoRegion} onChange={(e) => setDojoRegion(REGION_IDS.find((r) => r === e.target.value) ?? 'NorthAmerica')} className="h-8 rounded-lg border bg-background px-2 text-sm">
                {REGION_IDS.map((r) => (
                  <option key={r} value={r}>
                    {regionName(r)}
                  </option>
                ))}
              </select>
              <Button size="sm" onClick={() => setMessage(buildDojo(dojoRegion, dojoName) ?? `${dojoName.trim()} is open.`)}>
                Build ({formatMoney(SCHOOLS.dojoCost)})
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent graduates</CardTitle>
        </CardHeader>
        <CardContent>
          {graduates.length === 0 ? (
            <p className="text-sm text-muted-foreground">The first class graduates in January.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Wrestler</TableHead>
                    <TableHead>School</TableHead>
                    <TableHead className="text-right">Age</TableHead>
                    <TableHead>Style</TableHead>
                    <TableHead className="text-right">Potential</TableHead>
                    <TableHead>Signed with</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {graduates.map((w) => {
                    const style = primaryStyle(w);
                    const at = signedTo.get(w.id);
                    return (
                      <TableRow key={w.id}>
                        <TableCell className="font-medium">
                          <Link to={`/roster/${w.id}`} className="hover:underline">
                            {w.name}
                          </Link>
                        </TableCell>
                        <TableCell>{all.find((s) => s.id === w.trainedAt)?.name ?? '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{w.age}</TableCell>
                        <TableCell>
                          {style.style} <span className="text-muted-foreground">({style.value})</span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{potentialOf(w)}</TableCell>
                        <TableCell>{at ? promoName(at) : <span className="text-muted-foreground">Free agent</span>}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SchoolRow({
  school,
  playerPromotionId,
  promoName,
  action,
}: {
  school: TrainingSchool;
  playerPromotionId: string;
  promoName: (id: string) => string;
  action: React.ReactNode;
}) {
  const affiliates = school.affiliateIds ?? [];
  const mineCost = school.ownerId === playerPromotionId ? schoolWeeklyCost(school) : affiliates.includes(playerPromotionId) ? Math.round(schoolWeeklyCost(school) * SCHOOLS.affiliateShare) : undefined;
  return (
    <TableRow>
      <TableCell className="font-medium">
        {school.name}
        {school.kind === 'Dojo' && <Badge variant="secondary" className="ml-2">Dojo</Badge>}
      </TableCell>
      <TableCell>{regionName(school.region)}</TableCell>
      <TableCell className="text-right tabular-nums">{school.facility * SCHOOLS.graduatesPerFacility}</TableCell>
      <TableCell className="text-right tabular-nums">{school.training}/{SCHOOLS.maxTraining}</TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(schoolWeeklyCost(school))}
        {mineCost !== undefined && <div className="text-xs text-sky-300">you pay {formatMoney(mineCost)}</div>}
      </TableCell>
      <TableCell>
        {school.ownerId
          ? promoName(school.ownerId)
          : affiliates.length > 0
            ? `Independent · affiliates: ${affiliates.map(promoName).join(', ')}`
            : 'Independent'}
      </TableCell>
      <TableCell className="text-right">{action}</TableCell>
    </TableRow>
  );
}
