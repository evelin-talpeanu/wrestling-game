import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlignmentBadge } from '@/components/AlignmentBadge';
import { InjuryBadge } from '@/components/InjuryBadge';
import { StatBar } from '@/components/StatBar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  DEFAULT_FILTER,
  filterAndSortRoster,
  primaryStyle,
  type RosterFilter,
  type SortDirection,
  type SortKey,
} from '@/lib/roster';
import { signedIds } from '@/engine/contractEngine';
import { MATCH } from '@/engine/matchEngine';
import { cn } from '@/lib/utils';
import { useGameStore } from '@/store/gameStore';
import { backstageRating } from '@/engine/backstageEngine';
import { ALIGNMENTS, PUSH_LEVELS } from '@/types/game';

interface Column {
  key: SortKey;
  label: string;
  numeric?: boolean;
}

const COLUMNS: Column[] = [
  { key: 'name', label: 'Name' },
  { key: 'age', label: 'Age', numeric: true },
  { key: 'alignment', label: 'Alignment' },
  { key: 'push', label: 'Push' },
  { key: 'style', label: 'Style' },
  { key: 'popularity', label: 'Popularity', numeric: true },
  { key: 'momentum', label: 'Momentum', numeric: true },
  { key: 'fatigue', label: 'Fatigue', numeric: true },
  { key: 'wear', label: 'Wear', numeric: true },
  { key: 'morale', label: 'Morale', numeric: true },
];

/** Numericele pornesc descrescător (cele mai bune sus), textul crescător. */
function defaultDirection(col: Column): SortDirection {
  return col.numeric || col.key === 'style' ? 'desc' : 'asc';
}

export function RosterPage() {
  const allWrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  // Rosterul = doar wrestlerii cu contract; agenții liberi apar la Contracts.
  const wrestlers = useMemo(() => {
    const signed = signedIds(contracts, playerPromotionId);
    return allWrestlers.filter((w) => signed.has(w.id));
  }, [allWrestlers, contracts, playerPromotionId]);
  const changes = useGameStore((s) => s.lastShowChanges);
  const titles = useGameStore((s) => s.titles);
  const navigate = useNavigate();
  const [filter, setFilter] = useState<RosterFilter>(DEFAULT_FILTER);
  const [sortKey, setSortKey] = useState<SortKey>('push');
  const [direction, setDirection] = useState<SortDirection>('asc');

  const rows = useMemo(
    () => filterAndSortRoster(wrestlers, filter, sortKey, direction),
    [wrestlers, filter, sortKey, direction],
  );

  function toggleSort(col: Column) {
    if (col.key === sortKey) {
      setDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setDirection(defaultDirection(col));
    }
  }

  const isFiltered =
    filter.search !== '' || filter.alignment !== 'All' || filter.push !== 'All';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Roster</h1>
          <p className="text-sm text-muted-foreground">
            {rows.length} of {wrestlers.length} wrestlers · small numbers show the change from the last show ·{' '}
            <AlertTriangle className="inline size-3.5 text-red-400" /> fatigue above {MATCH.fatigueThreshold} hurts
            match quality · backstage rating{' '}
            <span className="font-medium text-foreground">{backstageRating(wrestlers)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search by name…"
            value={filter.search}
            onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
            className="w-56"
            aria-label="Search wrestlers"
          />
          <Select
            value={filter.alignment}
            onValueChange={(v) => {
              const alignment = ALIGNMENTS.find((a) => a === v) ?? 'All';
              setFilter((f) => ({ ...f, alignment }));
            }}
          >
            <SelectTrigger className="w-40" aria-label="Filter by alignment">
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
          <Select
            value={filter.push}
            onValueChange={(v) => {
              const push = PUSH_LEVELS.find((p) => p === v) ?? 'All';
              setFilter((f) => ({ ...f, push }));
            }}
          >
            <SelectTrigger className="w-40" aria-label="Filter by push">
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
          {isFiltered && (
            <Button variant="ghost" onClick={() => setFilter(DEFAULT_FILTER)}>
              Reset
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              {COLUMNS.map((col) => {
                const active = col.key === sortKey;
                const Icon = !active ? ArrowUpDown : direction === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <TableHead
                    key={col.key}
                    aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col)}
                      className="inline-flex items-center gap-1 font-medium hover:text-foreground"
                    >
                      {col.label}
                      <Icon className={active ? 'size-3.5' : 'size-3.5 opacity-40'} />
                    </button>
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((w) => {
              const style = primaryStyle(w);
              const tired = w.fatigue > MATCH.fatigueThreshold;
              return (
                <TableRow
                  key={w.id}
                  className="cursor-pointer"
                  onClick={() => navigate(`/roster/${w.id}`)}
                >
                  <TableCell className="font-medium">
                    <span className="inline-flex items-center gap-1.5">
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
                  </TableCell>
                  <TableCell className="tabular-nums">{w.age}</TableCell>
                  <TableCell>
                    <AlignmentBadge alignment={w.alignment} />
                  </TableCell>
                  <TableCell>{w.push}</TableCell>
                  <TableCell>
                    {style.style} <span className="text-muted-foreground tabular-nums">({style.value})</span>
                  </TableCell>
                  <TableCell><StatBar value={w.popularity} delta={changes[w.id]?.popularity ?? 0} compact /></TableCell>
                  <TableCell><StatBar value={w.momentum} delta={changes[w.id]?.momentum ?? 0} compact /></TableCell>
                  <TableCell className={cn(tired && 'bg-red-500/10')}>
                    <div className="flex items-center gap-1.5">
                      <StatBar value={w.fatigue} delta={changes[w.id]?.fatigue ?? 0} inverted compact />
                      {tired && (
                        <AlertTriangle
                          className="size-4 shrink-0 text-red-400"
                          aria-label="Tired: performs worse in matches"
                        />
                      )}
                    </div>
                  </TableCell>
                  <TableCell><StatBar value={w.wear} inverted compact /></TableCell>
                  <TableCell><StatBar value={w.morale} compact /></TableCell>
                </TableRow>
              );
            })}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} className="py-10 text-center text-muted-foreground">
                  No wrestlers match these filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
