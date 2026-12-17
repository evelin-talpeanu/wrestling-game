import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScoutedValue } from '@/components/ScoutedValue';
import { regionName } from '@/engine/regionEngine';
import { homeOfWrestler, knowledgeOf, SCOUTING, scoutGain, scoutRegion, scoutsOf } from '@/engine/scoutingEngine';
import { potentialOf } from '@/engine/skillEngine';
import { REGION_IDS, type RegionId } from '@/types/game';
import { useGameStore } from '@/store/gameStore';

/** Faza W6: scoutii jucătorului, regiunile lor, lista urmărită și talentele descoperite. */
export function ScoutingPage() {
  const staff = useGameStore((s) => s.staff);
  const promotionId = useGameStore((s) => s.playerPromotionId);
  const promotions = useGameStore((s) => s.promotions);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const scouting = useGameStore((s) => s.scouting);
  const targets = useGameStore((s) => s.scoutTargets);
  const toggle = useGameStore((s) => s.toggleScoutTarget);
  const setRegion = useGameStore((s) => s.setScoutRegion);
  const [message, setMessage] = useState<string | null>(null);
  const [region, setRegionFilter] = useState<RegionId | 'All'>('All');

  const scouts = scoutsOf(staff ?? [], promotionId);
  const room = scouts.length * SCOUTING.targetsPerScout;
  const family = useMemo(() => new Set(promotions.filter((p) => p.id === promotionId || p.parentId === promotionId).map((p) => p.id)), [promotions, promotionId]);
  const own = useMemo(() => new Set(contracts.filter((c) => family.has(c.promotionId)).map((c) => c.wrestlerId)), [contracts, family]);
  const others = wrestlers.filter((w) => !w.retired && !own.has(w.id));
  const known = (id: string) => {
    const w = wrestlers.find((x) => x.id === id);
    return w ? knowledgeOf(w, scouting, false) : 0;
  };
  const promoOf = (id: string) => promotions.find((p) => p.id === contracts.find((c) => c.wrestlerId === id)?.promotionId)?.name ?? 'Free agent';
  const watched = (targets ?? []).map((id) => wrestlers.find((w) => w.id === id)).filter((w) => w !== undefined);
  // Talentele ascunse descoperite: tineri cu potențial mare, al căror potențial se vede deja.
  const gems = others
    .filter((w) => w.age <= SCOUTING.gemAge && known(w.id) >= SCOUTING.potentialAt && potentialOf(w) >= SCOUTING.gemPotential)
    .toSorted((a, b) => potentialOf(b) - potentialOf(a));
  // De urmărit: cei mai puțin cunoscuți tineri și agenți liberi din regiunea aleasă.
  const unknowns = others
    .filter((w) => !(targets ?? []).includes(w.id) && known(w.id) < SCOUTING.exactAt)
    .filter((w) => region === 'All' || homeOfWrestler(w, contracts, promotions) === region)
    .toSorted((a, b) => a.age - b.age || known(a.id) - known(b.id))
    .slice(0, 12);

  const flip = (id: string) => setMessage(toggle(id));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Scouting"
        help={
          <p>
          You only see what you know: wrestlers outside your company show ranges until your scouts learn more (exact from {SCOUTING.exactAt}% known,
          potential from {SCOUTING.potentialAt}%). Famous wrestlers are better known to begin with.
          </p>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Your scouts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {scouts.length === 0 ? (
            <p className="text-muted-foreground">
              No scouts. Hire one on the <Link to="/staff" className="underline">Staff</Link> page.
            </p>
          ) : (
            scouts.map((s) => {
              const r = scoutRegion(s, promotions);
              return (
                <div key={s.id} className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">{s.name}</span>
                  <span className="text-muted-foreground">skill {s.skill}</span>
                  <select
                    aria-label={`Region of ${s.name}`}
                    className="rounded-md border bg-background px-2 py-1"
                    value={r}
                    onChange={(e) => {
                      const next = REGION_IDS.find((x) => x === e.target.value);
                      if (next) setRegion(s.id, next);
                    }}
                  >
                    {REGION_IDS.map((x) => (
                      <option key={x} value={x}>
                        {regionName(x)}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-muted-foreground">
                    +{scoutGain(s, r, r)} a week on wrestlers from {regionName(r)}, +{scoutGain(s, r, r === 'Asia' ? 'Europe' : 'Asia')} elsewhere
                  </span>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            Watch list ({watched.length}/{room})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {watched.length === 0 && <p className="text-muted-foreground">Nobody yet. Add wrestlers below or from their profile.</p>}
          {watched.map((w) => (
            <div key={w.id} className="flex items-center gap-3">
              <Link to={`/roster/${w.id}`} className="font-medium hover:underline">
                {w.name}
              </Link>
              <span className="text-muted-foreground">
                {w.age} · {promoOf(w.id)}
              </span>
              <span className="text-sky-300">{known(w.id)}% known</span>
              <span className="text-xs text-muted-foreground">
                potential <ScoutedValue wrestler={w} attr="potential" />
              </span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => flip(w.id)}>
                Stop
              </Button>
            </div>
          ))}
          {message && <p className="text-xs text-amber-300">{message}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Hidden gems found</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {gems.length === 0 ? (
            <p className="text-muted-foreground">
              None yet: young wrestlers (up to {SCOUTING.gemAge}) with potential {SCOUTING.gemPotential}+ show up here once your scouts know them well.
            </p>
          ) : (
            gems.map((w) => (
              <p key={w.id}>
                <Link to={`/roster/${w.id}`} className="font-medium hover:underline">
                  {w.name}
                </Link>{' '}
                <span className="text-muted-foreground">
                  {w.age} · {promoOf(w.id)} · potential <ScoutedValue wrestler={w} attr="potential" />
                </span>
              </p>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3">
            Little known
            <select
              aria-label="Region"
              className="rounded-md border bg-background px-2 py-1 text-sm font-normal"
              value={region}
              onChange={(e) => setRegionFilter(REGION_IDS.find((x) => x === e.target.value) ?? 'All')}
            >
              <option value="All">All regions</option>
              {REGION_IDS.map((x) => (
                <option key={x} value={x}>
                  {regionName(x)}
                </option>
              ))}
            </select>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {unknowns.map((w) => (
            <div key={w.id} className="flex items-center gap-3">
              <Link to={`/roster/${w.id}`} className="font-medium hover:underline">
                {w.name}
              </Link>
              <span className="text-muted-foreground">
                {w.age} · {promoOf(w.id)} · {regionName(homeOfWrestler(w, contracts, promotions))}
              </span>
              <span className="text-sky-300">{known(w.id)}% known</span>
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => flip(w.id)}>
                Scout
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
