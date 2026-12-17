import { trustOf, trustWageFactor } from '@/engine/pitchEngine';
import { PageHeader } from '@/components/PageHeader';
import { Handshake, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCalendar } from '@/engine/calendar';
import { availability, bestRivalOffer, CONTRACTS_II, freeAgents as freeAgentsOf } from '@/engine/careerEngine';
import {
  askingWage,
  CONTRACTS,
  isLocked,
  rumouredRange,
  weeksRemaining,
  clauseFactor,
  hasClauses,
  offerValue,
} from '@/engine/contractEngine';
import { weeklyWage } from '@/engine/progressionEngine';
import { formatMoney } from '@/lib/format';
import { CLAUSES, RELEASE } from '@/engine/balance';
import { bonusCost, type Perk, perkReadyWeek } from '@/engine/releaseEngine';
import { cn } from '@/lib/utils';
import {
  type NegotiationResult,
  selectCurrentWeek,
  selectPlayerPromotion,
  useGameStore,
} from '@/store/gameStore';
import { CONTRACT_LENGTHS, type ContractLength, type ContractType } from '@/types/contract';
import type { Contract, ContractClauses, Wrestler } from '@/types/game';

const TYPE_LABEL: Record<ContractType, string> = { Exclusive: 'Exclusive', PayPerAppearance: 'Per appearance' };

export function ContractsPage() {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const currentWeek = useGameStore(selectCurrentWeek);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'Mine' | 'Free'>('Mine');

  const promotionsAll = useGameStore((s) => s.promotions);
  // Contractele jucătorului, inclusiv ale wrestlerilor trimiși la filialele lui (developmental).
  const ours = useMemo(() => {
    const family = new Set([playerPromotionId, ...promotionsAll.filter((p) => p.parentId === playerPromotionId).map((p) => p.id)]);
    return contracts.filter((c) => family.has(c.promotionId)).toSorted((a, b) => a.expiresWeek - b.expiresWeek);
  }, [contracts, playerPromotionId, promotionsAll]);
  const rivalOffers = useGameStore((s) => s.rivalOffers);
  const promotions = useGameStore((s) => s.promotions);
  const releaseWrestler = useGameStore((s) => s.releaseWrestler);
  const [released, setReleased] = useState<string | null>(null);
  // Agenți liberi = fără contract și neretrași. Faza 18: wrestlerii cu contracte per apariție la AI se pot semna
  // și ei, tot per apariție.
  const freeAgents = useMemo(
    () => freeAgentsOf(wrestlers, contracts).toSorted((a, b) => b.popularity - a.popularity),
    [wrestlers, contracts],
  );
  const ppaElsewhere = useMemo(
    () =>
      wrestlers.filter((w) => {
        const open = availability(w, contracts, playerPromotionId);
        return open.ppaOnly && !contracts.some((c) => c.wrestlerId === w.id && c.promotionId === playerPromotionId);
      }),
    [wrestlers, contracts, playerPromotionId],
  );
  const promoName = (id: string) => promotions.find((p) => p.id === id)?.name ?? id;
  const rivalFor = (wrestlerId: string) => bestRivalOffer(rivalOffers ?? [], wrestlerId, playerPromotionId);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  const exclusivePayroll = ours.filter((c) => c.type === 'Exclusive').reduce((sum, c) => sum + weeklyWage(c), 0);
  const expiringSoon = ours.filter((c) => weeksRemaining(c, currentWeek) <= CONTRACTS.expiringSoonWeeks).length;
  const selected = wrestlers.find((w) => w.id === selectedId);

  function open(id: string) {
    setSelectedId(id);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contracts"
        help={
          <p>
          Contracts end after their last week; the wrestler then leaves, gives up any title and ends any feud. Rival
          promotions bid for free agents ({CONTRACTS_II.biddingWeeks} weeks, then the best offer signs) and for your
          popular wrestlers in their last {CONTRACTS_II.poachWithinWeeks} weeks: to keep them, match the rival offer.
          Releasing an exclusive wrestler costs up to {CONTRACTS_II.severanceWeeks} weeks of wages. Offers
          at or above what a wrestler wants are accepted, close offers get a counter, and lowballing them (under{' '}
          {Math.round(CONTRACTS.insultRatio * 100)}% of their ask) means they refuse to talk for{' '}
          {CONTRACTS.insultLockWeeks} weeks.
          </p>
        }
      />

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Summary label="Under contract" value={String(ours.length)} />
        <Summary label="Exclusive wages / week" value={formatMoney(exclusivePayroll)} />
        <Summary
          label={`Expiring in ${CONTRACTS.expiringSoonWeeks} weeks`}
          value={String(expiringSoon)}
          valueClass={expiringSoon > 0 ? 'text-amber-300' : undefined}
        />
        <Summary label="Can be signed" value={String(freeAgents.length + ppaElsewhere.length)} />
      </dl>

      {released && <p className="text-sm text-muted-foreground">{released}</p>}

      <ReleaseRequests />


      <div className="flex rounded-lg border p-0.5 w-fit" role="tablist" aria-label="Contracts">
        {(['Mine', 'Free'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              'rounded-md px-3 py-1 text-sm font-medium',
              tab === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {k === 'Mine' ? `My contracts (${ours.length})` : `Free agents (${freeAgents.length + ppaElsewhere.length})`}
          </button>
        ))}
      </div>

      {/* Negocierea stă lângă listă (lipită sus pe desktop), ca rândul pe care ai apăsat să rămână la vedere. */}
      <div className={cn('grid items-start gap-6', selected && 'xl:grid-cols-[minmax(0,1fr)_28rem]')}>
        <div className="min-w-0 space-y-6">
      {tab === 'Mine' && (
      <section className="space-y-2">
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Wrestler</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Wage</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {ours.map((c) => {
                const left = weeksRemaining(c, currentWeek);
                const rival = rivalFor(c.wrestlerId);
                return (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">
                      <Link to={`/roster/${c.wrestlerId}`} className="hover:underline">
                        {nameOf(c.wrestlerId)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {TYPE_LABEL[c.type]}
                      {c.clauses?.creativeControl && <span className="ml-1 text-xs text-amber-300" title="Creative control">CC</span>}
                      {c.clauses?.ironClad && <span className="ml-1 text-xs text-sky-300" title="Iron clad">IC</span>}
                      {c.clauses?.travel && <span className="ml-1 text-xs text-emerald-300" title="Travel paid">TR</span>}
                      {c.promotionId !== playerPromotionId && (
                        <div className="text-xs text-sky-300">At {promoName(c.promotionId)}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(c.wagePerMonth)}/mo
                      <div className="text-xs text-muted-foreground">{formatMoney(weeklyWage(c))}/wk</div>
                    </TableCell>
                    <TableCell className={cn(left <= CONTRACTS.expiringSoonWeeks && 'text-amber-300')}>
                      {formatCalendar(c.expiresWeek)}
                      <span className="text-xs text-muted-foreground">
                        {' '}
                        · {left} week{left === 1 ? '' : 's'} left
                      </span>
                      {rival && (
                        <div className="text-xs text-red-300">
                          {promoName(rival.promotionId)} offers {formatMoney(rival.wagePerMonth)}/month
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="space-x-2 text-right whitespace-nowrap">
                      <Button size="sm" variant="outline" onClick={() => open(c.wrestlerId)}>
                        Renew
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-400"
                        onClick={() => {
                          const name = nameOf(c.wrestlerId);
                          if (!window.confirm(`Release ${name}?`)) return;
                          const paid = releaseWrestler(c.wrestlerId);
                          if (selectedId === c.wrestlerId) setSelectedId(null);
                          setReleased(`${name} was released${paid > 0 ? ` (severance ${formatMoney(paid)})` : ''}.`);
                        }}
                      >
                        Release
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>
      )}

      {tab === 'Free' && (
      <section className="space-y-2">
        {freeAgents.length + ppaElsewhere.length === 0 ? (
          <p className="text-sm text-muted-foreground">No free agents right now.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Wrestler</TableHead>
                  <TableHead>Push</TableHead>
                  <TableHead className="text-right">Popularity</TableHead>
                  <TableHead>Rumoured ask (exclusive, 26 weeks)</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {freeAgents.map((w) => {
                  const rival = rivalFor(w.id);
                  return (
                    <FreeAgentRow
                      key={w.id}
                      wrestler={w}
                      note={rival ? `${promoName(rival.promotionId)} bid ${formatMoney(rival.wagePerMonth)}/month` : undefined}
                      onNegotiate={() => open(w.id)}
                    />
                  );
                })}
                {ppaElsewhere.map((w) => (
                  <FreeAgentRow key={w.id} wrestler={w} note="Per appearance elsewhere: per-appearance deals only" onNegotiate={() => open(w.id)} />
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
      )}
        </div>
        {selected && (
          <aside className="order-first xl:order-none xl:sticky xl:top-24">
            <NegotiationPanel
              key={selected.id}
              wrestler={selected}
              current={ours.find((c) => c.wrestlerId === selected.id)}
              onClose={() => setSelectedId(null)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

/** Cererile de plecare ale wrestlerilor ținuți pe bancă: plecare fără compensație sau refuz (moral și încredere în minus). */
function ReleaseRequests() {
  const requests = useGameStore((s) => s.releaseRequests);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const answer = useGameStore((s) => s.answerReleaseRequest);
  const givePerk = useGameStore((s) => s.givePerk);
  const contracts = useGameStore((s) => s.contracts);
  const currentWeek = useGameStore(selectCurrentWeek);
  const [error, setError] = useState<string | null>(null);
  const entries = Object.entries(requests ?? {});
  if (entries.length === 0) return null;
  return (
    <Card className="ring-1 ring-red-500/30">
      <CardContent className="space-y-3 text-sm">
        <div className="font-medium">Release requests</div>
        <p className="text-muted-foreground">
          Wrestlers left off your shows for {RELEASE.benchedWeeks}+ weeks with morale under {RELEASE.maxMorale} want out.
          Letting them go costs nothing. A bonus (a month's wages) or {RELEASE.timeOffWeeks} weeks off can win them back,
          once every {RELEASE.perkCooldownWeeks} weeks. Refusing costs {-RELEASE.refuseMorale} morale and{' '}
          {-RELEASE.refuseTrust} trust; ignoring the request costs {-RELEASE.ignoredMorale} morale a week until you use them again.
        </p>
        {error && <p className="text-red-400">{error}</p>}
        <ul className="space-y-2">
          {entries.map(([id]) => {
            const w = wrestlers.find((x) => x.id === id);
            if (!w) return null;
            const contract = contracts.find((c) => c.wrestlerId === id);
            const ready = currentWeek >= perkReadyWeek(w);
            const perk = (kind: Perk) => setError(givePerk(id, kind));
            return (
              <li key={id} className="flex flex-wrap items-center gap-3">
                <Link to={`/roster/${id}`} className="font-medium underline-offset-4 hover:underline">
                  {w.name}
                </Link>
                <span className="text-muted-foreground">
                  {w.benchedWeeks ?? 0} weeks unused · morale {w.morale}
                </span>
                <span className="ml-auto flex flex-wrap gap-2">
                  <Button size="sm" disabled={!ready} onClick={() => perk('bonus')}>
                    Bonus {contract ? formatMoney(bonusCost(contract)) : ''}
                  </Button>
                  <Button size="sm" disabled={!ready} onClick={() => perk('timeOff')}>
                    Time off
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => answer(id, true)}>
                    Let go
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => answer(id, false)}>
                    Refuse
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function FreeAgentRow({ wrestler, note, onNegotiate }: { wrestler: Wrestler; note?: string; onNegotiate: () => void }) {
  const promotion = useGameStore(selectPlayerPromotion);
  const [low, high] = promotion ? rumouredRange(askingWage(wrestler, promotion, 'Exclusive', 26)) : [0, 0];
  return (
    <TableRow>
      <TableCell className="font-medium">
        <Link to={`/roster/${wrestler.id}`} className="hover:underline">
          {wrestler.name}
        </Link>
        {note && <div className="text-xs text-amber-300">{note}</div>}
      </TableCell>
      <TableCell>{wrestler.push}</TableCell>
      <TableCell className="text-right tabular-nums">{wrestler.popularity}</TableCell>
      <TableCell className="tabular-nums">
        {formatMoney(low)} – {formatMoney(high)} / month
      </TableCell>
      <TableCell className="text-right">
        <Button size="sm" onClick={onNegotiate}>
          Negotiate
        </Button>
      </TableCell>
    </TableRow>
  );
}

function NegotiationPanel({
  wrestler,
  current,
  onClose,
}: {
  wrestler: Wrestler;
  current: Contract | undefined;
  onClose: () => void;
}) {
  const promotion = useGameStore(selectPlayerPromotion);
  const currentWeek = useGameStore(selectCurrentWeek);
  const lockedUntil = useGameStore((s) => s.negotiationLocks[wrestler.id]);
  const negotiate = useGameStore((s) => s.negotiate);

  const ppaOnly = useGameStore((s) => availability(wrestler, s.contracts, s.playerPromotionId).ppaOnly);
  const trust = useGameStore((s) => trustWageFactor(trustOf(s.trust, wrestler.id)));
  const [type, setType] = useState<ContractType>(current?.type ?? (ppaOnly ? 'PayPerAppearance' : 'Exclusive'));
  const [length, setLength] = useState<ContractLength>(26);
  // Oferta de pornire: salariul actual la reînnoire, altfel capătul de jos al intervalului auzit.
  const [wage, setWage] = useState<number>(() => {
    if (current) return current.wagePerMonth;
    return promotion ? rumouredRange(askingWage(wrestler, promotion, 'Exclusive', 26))[0] : CONTRACTS.minWage;
  });
  const [result, setResult] = useState<NegotiationResult | null>(null);
  // Clauzele (după TEW IX): fiecare scade cererea; prima de semnare se plătește la semnare.
  const [creativeControl, setCreativeControl] = useState(current?.clauses?.creativeControl ?? false);
  const [ironClad, setIronClad] = useState(current?.clauses?.ironClad ?? false);
  const [travel, setTravel] = useState(current?.clauses?.travel ?? false);
  const [bonus, setBonus] = useState(0);
  const [winBonus, setWinBonus] = useState(current?.clauses?.winBonus ?? 0);
  const clauses: ContractClauses = {
    ...(creativeControl ? { creativeControl: true } : {}),
    ...(ironClad ? { ironClad: true } : {}),
    ...(travel ? { travel: true } : {}),
    ...(Number.isFinite(bonus) && bonus > 0 ? { signingBonus: Math.round(bonus) } : {}),
    ...(Number.isFinite(winBonus) && winBonus > 0 ? { winBonus: Math.round(winBonus) } : {}),
  };

  if (!promotion) return null;
  const locked = isLocked(lockedUntil, currentWeek);
  // Intervalul auzit ține cont de clauze: cererea scade cu ele, iar prima de semnare acoperă o parte din salariu.
  const bonusPerMonth = offerValue({ wagePerMonth: 0, lengthWeeks: length, clauses });
  const [low, high] = rumouredRange(askingWage(wrestler, promotion, type, length) * clauseFactor(clauses) * trust).map((x) => Math.max(0, Math.round((x - bonusPerMonth) / 50) * 50)) as [number, number];
  const signedNow = result?.kind === 'accepted';

  function offer(wagePerMonth: number) {
    setResult(negotiate(wrestler.id, { type, wagePerMonth, lengthWeeks: length, ...(hasClauses(clauses) ? { clauses } : {}) }));
  }

  return (
    <Card className="ring-1 ring-primary/30">
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3">
          <Handshake className="mt-0.5 size-5 text-primary" />
          <div className="flex-1">
            <h2 className="font-semibold">
              {current ? 'Renew' : 'Sign'} {wrestler.name}
            </h2>
            <p className="text-sm text-muted-foreground">
              {current
                ? `Current: ${TYPE_LABEL[current.type]} · ${formatMoney(current.wagePerMonth)}/month · until ${formatCalendar(current.expiresWeek)}`
                : `Free agent · ${wrestler.push} · popularity ${wrestler.popularity} · morale ${wrestler.morale}`}
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>

        {locked ? (
          <p className="text-sm text-red-400">
            {wrestler.name} won't talk to you until {formatCalendar(lockedUntil ?? currentWeek)}.
          </p>
        ) : signedNow ? null : (
          <>
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1.5">
                <div className="text-sm font-medium">Type</div>
                <div className="flex rounded-lg border p-0.5" role="group" aria-label="Contract type">
                  {(['Exclusive', 'PayPerAppearance'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={type === t}
                      onClick={() => setType(t)}
                      className={cn(
                        'rounded-md px-3 py-1 text-sm font-medium transition-colors',
                        type === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {TYPE_LABEL[t]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-sm font-medium">Length</div>
                <Select
                  value={String(length)}
                  onValueChange={(v) => {
                    const n = CONTRACT_LENGTHS.find((l) => String(l) === v);
                    if (n !== undefined) setLength(n);
                  }}
                >
                  <SelectTrigger className="w-36" aria-label="Contract length">
                    <SelectValue>{() => `${length} weeks`}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {CONTRACT_LENGTHS.map((l) => (
                      <SelectItem key={l} value={String(l)}>
                        {l} weeks
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="space-y-1.5">
                <div className="text-sm font-medium">Offer ($ / month)</div>
                <Input
                  type="number"
                  min={0}
                  step={50}
                  value={Number.isFinite(wage) ? wage : ''}
                  onChange={(e) => setWage(e.target.valueAsNumber)}
                  className="w-36"
                />
              </label>
              <label className="space-y-1.5">
                <div className="text-sm font-medium">Signing bonus ($)</div>
                <Input
                  type="number"
                  min={0}
                  step={500}
                  value={Number.isFinite(bonus) ? bonus : ''}
                  onChange={(e) => setBonus(e.target.valueAsNumber)}
                  className="w-32"
                  aria-label="Signing bonus"
                />
              </label>
              <label className="space-y-1.5">
                <div className="text-sm font-medium">Win bonus ($)</div>
                <Input
                  type="number"
                  min={0}
                  step={100}
                  value={Number.isFinite(winBonus) ? winBonus : ''}
                  onChange={(e) => setWinBonus(e.target.valueAsNumber)}
                  className="w-28"
                  aria-label="Win bonus"
                  title="Paid at the end of the week for every match won"
                />
              </label>
              <div className="space-y-1.5 text-sm">
                <div className="font-medium">Clauses</div>
                <label className="flex items-center gap-2" title="Upset if beaten by someone less popular (-5 morale); asks 15% less">
                  <input type="checkbox" checked={creativeControl} onChange={(e) => setCreativeControl(e.target.checked)} />
                  Creative control
                </label>
                <label className="flex items-center gap-2" title="Releasing costs the whole remaining wage; asks 10% less">
                  <input type="checkbox" checked={ironClad} onChange={(e) => setIronClad(e.target.checked)} />
                  Iron clad
                </label>
                <label className="flex items-center gap-2" title={`You pay ${formatMoney(CLAUSES.travelCost)} per appearance (${formatMoney(CLAUSES.travelAbroadCost)} abroad); asks 5% less`}>
                  <input type="checkbox" checked={travel} onChange={(e) => setTravel(e.target.checked)} />
                  Travel
                </label>
              </div>
              <Button disabled={!Number.isFinite(wage) || wage <= 0} onClick={() => offer(wage)}>
                Make offer
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Word is {wrestler.name} wants {formatMoney(low)} – {formatMoney(high)} a month for these terms
              {type === 'PayPerAppearance' && ' (paid only in weeks they appear)'}.
            </p>
          </>
        )}

        {result && <ResultMessage result={result} name={wrestler.name} onAcceptCounter={offer} />}
      </CardContent>
    </Card>
  );
}

function ResultMessage({
  result,
  name,
  onAcceptCounter,
}: {
  result: NegotiationResult;
  name: string;
  onAcceptCounter: (wage: number) => void;
}) {
  switch (result.kind) {
    case 'accepted':
      return <p className="text-sm font-medium text-emerald-400">{name} signed the contract!</p>;
    case 'countered':
      return (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-amber-300">
            {name} wants {formatMoney(result.counterWage)} a month.
          </span>
          <Button size="sm" onClick={() => onAcceptCounter(result.counterWage)}>
            Accept {formatMoney(result.counterWage)}
          </Button>
        </div>
      );
    case 'rejected':
      return <p className="text-sm text-red-400">{name} turned the offer down. Try a better one.</p>;
    case 'insulted':
      return (
        <p className="text-sm text-red-400">
          {name} was insulted by the offer and won't negotiate until {formatCalendar(result.lockedUntilWeek)}.
        </p>
      );
    case 'locked':
      return null;
    case 'unavailable':
      return <p className="text-sm text-red-400">{name} is under contract with another promotion.</p>;
    case 'ppaOnly':
      return <p className="text-sm text-red-400">{name} works per appearance elsewhere: offer a per-appearance deal.</p>;
    case 'cantAfford':
      return <p className="text-sm text-red-400">You don't have the money for that signing bonus.</p>;
  }
}

function Summary({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 truncate text-lg font-semibold tabular-nums', valueClass)}>{value}</dd>
    </div>
  );
}
