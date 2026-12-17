import { knowledgeOf } from '@/engine/scoutingEngine';
import { PageHeader } from '@/components/PageHeader';
import { ScoutedStat } from '@/components/ScoutedStat';
import { ScoutedValue, STYLE_ATTR } from '@/components/ScoutedValue';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Columns3, Star, Trophy, SlidersHorizontal } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlignmentBadge } from '@/components/AlignmentBadge';
import { ComparePanel } from '@/components/ComparePanel';
import { InjuryBadge } from '@/components/InjuryBadge';
import { StatBar } from '@/components/StatBar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  CONTRACT_STATUSES,
  type ContractStatus,
  DEFAULT_FILTER,
  filterAndSortRoster,
  isFiltered,
  primaryStyle,
  type RosterFilter,
  type RosterInfo,
  type SortDirection,
  type SortKey,
} from '@/lib/roster';
import { weeksRemaining } from '@/engine/contractEngine';
import { MATCH } from '@/engine/matchEngine';
import { popularityIn, regionName } from '@/engine/regionEngine';
import { cn } from '@/lib/utils';
import { selectCurrentWeek, useGameStore } from '@/store/gameStore';
import { useUiStore } from '@/store/uiStore';
import { backstageRating } from '@/engine/backstageEngine';
import { ALIGNMENTS, PUSH_LEVELS, REGION_IDS, type Wrestler } from '@/types/game';

interface Column {
  key: SortKey;
  label: string;
  numeric?: boolean;
  fixed?: boolean; // Nu se poate ascunde
}

const COLUMNS: Column[] = [
  { key: 'name', label: 'Name', fixed: true },
  { key: 'age', label: 'Age', numeric: true },
  { key: 'alignment', label: 'Alignment' },
  { key: 'push', label: 'Push' },
  { key: 'style', label: 'Style' },
  { key: 'popularity', label: 'Popularity', numeric: true },
  { key: 'regionPop', label: 'Region pop.', numeric: true },
  { key: 'momentum', label: 'Momentum', numeric: true },
  { key: 'fatigue', label: 'Fatigue', numeric: true },
  { key: 'wear', label: 'Wear', numeric: true },
  { key: 'morale', label: 'Morale', numeric: true },
  { key: 'psychology', label: 'Psychology', numeric: true },
  { key: 'mic', label: 'Mic', numeric: true },
  { key: 'charisma', label: 'Charisma', numeric: true },
  { key: 'starQuality', label: 'Star quality', numeric: true },
  { key: 'contract', label: 'Contract' },
];

type Scope = 'Roster' | 'World' | 'Shortlist';
const STATUS_LABEL: Record<ContractStatus, string> = {
  Mine: 'My roster',
  Elsewhere: 'Exclusive elsewhere',
  PerAppearance: 'Per appearance elsewhere',
  Free: 'Free agent',
};
const MAX_COMPARE = 3;

/** Numericele pornesc descrescător (cele mai bune sus), textul crescător; contractul: cel mai scurt sus. */
function defaultDirection(col: Column): SortDirection {
  return col.numeric || col.key === 'style' ? 'desc' : 'asc';
}

/** Un număr opțional dintr-un câmp (gol = fără limită). */
function optionalNumber(value: string): number | undefined {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : undefined;
}

export function RosterPage() {
  const allWrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const promotions = useGameStore((s) => s.promotions);
  const scouting = useGameStore((s) => s.scouting);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const currentWeek = useGameStore(selectCurrentWeek);
  const changes = useGameStore((s) => s.lastShowChanges);
  const titles = useGameStore((s) => s.titles);
  const { hiddenColumns, savedFilters, shortlist, toggleColumn, saveFilter, deleteFilter, toggleShortlist } = useUiStore();
  const navigate = useNavigate();
  const [scope, setScope] = useState<Scope>('Roster');
  const [filter, setFilter] = useState<RosterFilter>(DEFAULT_FILTER);
  const [sortKey, setSortKey] = useState<SortKey>('push');
  const [direction, setDirection] = useState<SortDirection>('asc');
  const [showMore, setShowMore] = useState(false);
  // Filtrele active ascunse sub „More filters”, ca butonul să arate că lista e filtrată și cu rândul închis.
  const moreActive = [filter.region, filter.popMin, filter.ageMin, filter.ageMax].filter((v) => v !== undefined).length;
  const [showColumns, setShowColumns] = useState(false);
  const [filterName, setFilterName] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Situația contractuală a fiecărui wrestler față de jucător.
  const info = useMemo<RosterInfo & { promotionOf: Map<string, string> }>(() => {
    const status = new Map<string, ContractStatus>();
    const weeksLeft = new Map<string, number>();
    const promotionOf = new Map<string, string>();
    for (const c of contracts) {
      if (c.promotionId === playerPromotionId) {
        status.set(c.wrestlerId, 'Mine');
        weeksLeft.set(c.wrestlerId, weeksRemaining(c, currentWeek));
      } else {
        promotionOf.set(c.wrestlerId, c.promotionId);
        if (status.get(c.wrestlerId) === 'Mine') continue;
        if (c.type === 'Exclusive') status.set(c.wrestlerId, 'Elsewhere');
        else if (!status.has(c.wrestlerId)) status.set(c.wrestlerId, 'PerAppearance');
      }
    }
    const family = new Set(promotions.filter((p) => p.id === playerPromotionId || p.parentId === playerPromotionId).map((p) => p.id));
    const ownIds = new Set(contracts.filter((c) => family.has(c.promotionId)).map((c) => c.wrestlerId));
    const byId = new Map(allWrestlers.map((w) => [w.id, w]));
    return {
      statusOf: (id) => status.get(id) ?? 'Free',
      weeksLeftOf: (id) => weeksLeft.get(id),
      // Faza W6: sortarea după abilități folosește doar ce au aflat scoutii.
      knowledgeOf: (id) => {
        const w = byId.get(id);
        return w ? knowledgeOf(w, scouting, ownIds.has(id)) : 0;
      },
      promotionOf,
    };
  }, [contracts, playerPromotionId, currentWeek, scouting, allWrestlers, promotions]);

  // Rosterul = cei cu contract la jucător; lumea = toți cei neretrași; shortlist-ul = cei urmăriți.
  const pool = useMemo(() => {
    const active = allWrestlers.filter((w) => !w.retired);
    if (scope === 'World') return active;
    if (scope === 'Shortlist') return active.filter((w) => shortlist.includes(w.id));
    return active.filter((w) => info.statusOf?.(w.id) === 'Mine');
  }, [allWrestlers, scope, shortlist, info]);

  const rows = useMemo(
    () => filterAndSortRoster(pool, filter, sortKey, direction, info),
    [pool, filter, sortKey, direction, info],
  );
  const visible = COLUMNS.filter((c) => c.fixed || !hiddenColumns.includes(c.key));
  const compared = compareIds.map((id) => allWrestlers.find((w) => w.id === id)).filter((w): w is Wrestler => w !== undefined);
  const promoName = (id: string | undefined) => promotions.find((p) => p.id === id)?.name ?? '—';

  function toggleSort(col: Column) {
    if (col.key === sortKey) {
      setDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setDirection(defaultDirection(col));
    }
  }

  function toggleCompare(id: string) {
    setCompareIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= MAX_COMPARE ? ids : [...ids, id]));
  }

  const cell = (w: Wrestler, key: SortKey): ReactNode => {
    const tired = w.fatigue > MATCH.fatigueThreshold;
    switch (key) {
      case 'name':
        return (
          <span className="inline-flex items-center gap-1.5 font-medium">
            {w.name}
            {titles
              .filter((t) => t.holderIds.includes(w.id))
              .map((t) => (
                <Trophy key={t.id} className="size-3.5 text-amber-400" aria-label={t.name}>
                  <title>{t.name}</title>
                </Trophy>
              ))}
            {w.injury && <InjuryBadge injury={w.injury} />}
          </span>
        );
      case 'age':
        return <span className="tabular-nums">{w.age}</span>;
      case 'alignment':
        return <AlignmentBadge alignment={w.alignment} />;
      case 'push':
        return w.push;
      case 'style': {
        const style = primaryStyle(w);
        return (
          <>
            {style.style} <ScoutedValue wrestler={w} attr={STYLE_ATTR[style.style]} />
          </>
        );
      }
      case 'popularity':
        return <StatBar value={w.popularity} delta={changes[w.id]?.popularity ?? 0} compact />;
      case 'regionPop':
        return <StatBar value={filter.region ? popularityIn(w, filter.region) : w.popularity} compact />;
      case 'momentum':
        return <StatBar value={w.momentum} delta={changes[w.id]?.momentum ?? 0} compact />;
      case 'fatigue':
        return (
          <div className="flex items-center gap-1.5">
            <StatBar value={w.fatigue} delta={changes[w.id]?.fatigue ?? 0} inverted compact />
            {tired && <AlertTriangle className="size-4 shrink-0 text-red-400" aria-label="Tired: performs worse in matches" />}
          </div>
        );
      case 'wear':
        return <StatBar value={w.wear} inverted compact />;
      case 'morale':
        return <StatBar value={w.morale} compact />;
      case 'psychology':
      case 'mic':
      case 'charisma':
      case 'starQuality':
        // Faza W6: în afara rosterului se vede doar cât au aflat scoutii.
        return <ScoutedStat wrestler={w} attr={key} compact />;
      case 'contract': {
        const status = info.statusOf?.(w.id) ?? 'Free';
        if (status === 'Mine') return <span className="tabular-nums">{info.weeksLeftOf?.(w.id)} wks left</span>;
        if (status === 'Free') return <span className="text-emerald-400">Free agent</span>;
        return (
          <span className="text-muted-foreground">
            {promoName(info.promotionOf.get(w.id))}
            {status === 'PerAppearance' && ' (per app.)'}
          </span>
        );
      }
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roster"
        status={
          <>
            {rows.length} of {pool.length} wrestlers · backstage rating{' '}
            <span className="font-medium text-foreground">
              {backstageRating(allWrestlers.filter((w) => info.statusOf?.(w.id) === 'Mine'))}
            </span>
          </>
        }
        help={
          <p>
            Small numbers next to a value show the change from the last show.{' '}
            <AlertTriangle className="inline size-3.5 text-red-400" /> Fatigue above {MATCH.fatigueThreshold} hurts match
            quality.
          </p>
        }
      >
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="Which wrestlers">
          {(['Roster', 'World', 'Shortlist'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              onClick={() => setScope(s)}
              className={cn(
                'rounded-md px-3 py-1 text-sm font-medium',
                scope === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {s === 'Roster' ? 'My roster' : s === 'World' ? 'Whole world' : `Shortlist (${shortlist.length})`}
            </button>
          ))}
        </div>
      </PageHeader>

      <div className="flex flex-wrap items-end gap-2">
        <Input
          placeholder="Search by name…"
          value={filter.search}
          onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
          className="w-48"
          aria-label="Search wrestlers"
        />
        <Select
          value={filter.alignment}
          onValueChange={(v) => setFilter((f) => ({ ...f, alignment: ALIGNMENTS.find((a) => a === v) ?? 'All' }))}
        >
          <SelectTrigger className="w-36" aria-label="Filter by alignment">
            <SelectValue>{(v: string) => (v === 'All' ? 'All alignments' : v)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All alignments</SelectItem>
            {ALIGNMENTS.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filter.push} onValueChange={(v) => setFilter((f) => ({ ...f, push: PUSH_LEVELS.find((p) => p === v) ?? 'All' }))}>
          <SelectTrigger className="w-36" aria-label="Filter by push">
            <SelectValue>{(v: string) => (v === 'All' ? 'All pushes' : v)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All pushes</SelectItem>
            {PUSH_LEVELS.map((p) => (
              <SelectItem key={p} value={p}>
                {p}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filter.contract ?? 'All'}
          onValueChange={(v) => setFilter((f) => ({ ...f, contract: CONTRACT_STATUSES.find((c) => c === v) ?? 'All' }))}
        >
          <SelectTrigger className="w-48" aria-label="Filter by contract">
            <SelectValue>{(v: string) => (v === 'All' ? 'Any contract' : STATUS_LABEL[v as ContractStatus])}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">Any contract</SelectItem>
            {CONTRACT_STATUSES.map((c) => (
              <SelectItem key={c} value={c}>
                {STATUS_LABEL[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filter.injury ?? 'All'}
          onValueChange={(v) => setFilter((f) => ({ ...f, injury: v === 'Healthy' || v === 'Injured' ? v : 'All' }))}
        >
          <SelectTrigger className="w-32" aria-label="Filter by injury">
            <SelectValue>{(v: string) => (v === 'All' ? 'Any health' : v)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">Any health</SelectItem>
            <SelectItem value="Healthy">Healthy</SelectItem>
            <SelectItem value="Injured">Injured</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}>
          <SlidersHorizontal /> More filters
          {moreActive > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{moreActive}</span>}
        </Button>
        {isFiltered(filter) && (
          <Button variant="ghost" onClick={() => setFilter(DEFAULT_FILTER)}>
            Reset
          </Button>
        )}
        <Button variant="ghost" className="ml-auto" onClick={() => setShowColumns((v) => !v)} aria-expanded={showColumns}>
          <Columns3 /> Columns
        </Button>
      </div>

      {showMore && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
          <Select
            value={filter.region ?? 'Global'}
            onValueChange={(v) => {
              const region = REGION_IDS.find((r) => r === v);
              setFilter((f) => {
                const { region: _old, ...rest } = f;
                return region ? { ...rest, region } : rest;
              });
            }}
          >
            <SelectTrigger className="w-40" aria-label="Popularity region">
              <SelectValue>{(v: string) => (v === 'Global' ? 'Global popularity' : regionName(v as (typeof REGION_IDS)[number]))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Global">Global popularity</SelectItem>
              {REGION_IDS.map((r) => (
                <SelectItem key={r} value={r}>
                  {regionName(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <RangeInput label="Pop. ≥" value={filter.popMin} onChange={(popMin) => setFilter((f) => withOptional(f, 'popMin', popMin))} />
          <RangeInput label="Age ≥" value={filter.ageMin} onChange={(ageMin) => setFilter((f) => withOptional(f, 'ageMin', ageMin))} />
          <RangeInput label="Age ≤" value={filter.ageMax} onChange={(ageMax) => setFilter((f) => withOptional(f, 'ageMax', ageMax))} />
        </div>
      )}

      {(savedFilters.length > 0 || isFiltered(filter)) && (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {savedFilters.length > 0 && <span className="text-muted-foreground">Saved filters:</span>}
        {savedFilters.map((sf) => (
          <span key={sf.name} className="inline-flex items-center rounded-md border">
            <button type="button" className="px-2 py-0.5 hover:text-primary" onClick={() => setFilter(sf.filter)}>
              {sf.name}
            </button>
            <button
              type="button"
              aria-label={`Delete filter ${sf.name}`}
              className="border-l px-1.5 py-0.5 text-muted-foreground hover:text-red-400"
              onClick={() => deleteFilter(sf.name)}
            >
              ×
            </button>
          </span>
        ))}
        {isFiltered(filter) && (
          <>
        <Input
          placeholder="Name this filter"
          value={filterName}
          onChange={(e) => setFilterName(e.target.value)}
          className="h-7 w-36"
          aria-label="New filter name"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={filterName.trim() === '' || !isFiltered(filter)}
          onClick={() => {
            saveFilter(filterName.trim(), filter);
            setFilterName('');
          }}
        >
          Save filter
        </Button>
          </>
        )}
      </div>
      )}

      {showColumns && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg border p-3 text-sm">
          {COLUMNS.filter((c) => !c.fixed).map((c) => (
            <label key={c.key} className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={!hiddenColumns.includes(c.key)} onChange={() => toggleColumn(c.key)} />
              {c.label}
            </label>
          ))}
        </div>
      )}

      {compared.length > 0 && (
        compared.length >= 2 ? (
          <ComparePanel wrestlers={compared} onRemove={toggleCompare} onClose={() => setCompareIds([])} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Comparing {compared[0]?.name}: tick up to {MAX_COMPARE - 1} more wrestlers.
          </p>
        )
      )}

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">
                <span className="sr-only">Shortlist and compare</span>
              </TableHead>
              {visible.map((col) => {
                const active = col.key === sortKey;
                const Icon = !active ? ArrowUpDown : direction === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <TableHead key={col.key} aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => toggleSort(col)} className="inline-flex items-center gap-1 font-medium hover:text-foreground">
                      {col.key === 'regionPop' && filter.region ? `${regionName(filter.region)} pop.` : col.label}
                      <Icon className={active ? 'size-3.5' : 'size-3.5 opacity-40'} />
                    </button>
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((w) => {
              const listed = shortlist.includes(w.id);
              return (
                <TableRow key={w.id} className="cursor-pointer" onClick={() => navigate(`/roster/${w.id}`)}>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <span className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={listed}
                        aria-label={listed ? `Remove ${w.name} from shortlist` : `Add ${w.name} to shortlist`}
                        onClick={() => toggleShortlist(w.id)}
                      >
                        <Star className={cn('size-4', listed ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground')} />
                      </button>
                      <input
                        type="checkbox"
                        aria-label={`Compare ${w.name}`}
                        checked={compareIds.includes(w.id)}
                        disabled={!compareIds.includes(w.id) && compareIds.length >= MAX_COMPARE}
                        onChange={() => toggleCompare(w.id)}
                      />
                    </span>
                  </TableCell>
                  {visible.map((col) => (
                    <TableCell key={col.key} className={cn(col.key === 'fatigue' && w.fatigue > MATCH.fatigueThreshold && 'bg-red-500/10')}>
                      {cell(w, col.key)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={visible.length + 1} className="py-10 text-center text-muted-foreground">
                  {scope === 'Shortlist' && shortlist.length === 0
                    ? 'Your shortlist is empty: star wrestlers to follow them here.'
                    : 'No wrestlers match these filters.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** Pune sau scoate un câmp numeric opțional din filtru. */
function withOptional(f: RosterFilter, key: 'popMin' | 'ageMin' | 'ageMax', value: number | undefined): RosterFilter {
  const { [key]: _old, ...rest } = f;
  return value === undefined ? rest : { ...rest, [key]: value };
}

function RangeInput({ label, value, onChange }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void }) {
  return (
    <label className="inline-flex items-center gap-1 text-sm text-muted-foreground">
      {label}
      <Input
        type="number"
        min={0}
        max={100}
        value={value ?? ''}
        onChange={(e) => onChange(optionalNumber(e.target.value))}
        className="w-16"
      />
    </label>
  );
}
