import { MERCH, merchChangeCost, merchLevelOf, onlineSales, salesByWrestler, topSellers } from '@/engine/merchEngine';
import { PageHeader } from '@/components/PageHeader';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatShortDay } from '@/engine/calendar';
import { monthlyReport, weeklyReport, type FinanceRow } from '@/engine/economyEngine';
import { formatMoney, formatSignedMoney } from '@/lib/format';
import { selectCurrentWeek, selectPlayerPromotion, useGameStore } from '@/store/gameStore';
import { LEDGER_CATEGORIES, type LedgerEntry } from '@/types/game';

const EMPTY: LedgerEntry[] = [];
const ROWS_SHOWN = 12;

function money(value: number | undefined) {
  if (!value) return <span className="text-muted-foreground">–</span>;
  return <span className={value < 0 ? 'text-red-400' : ''}>{formatSignedMoney(value)}</span>;
}

function ReportTable({ rows }: { rows: FinanceRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nothing recorded yet: run a show.</p>;
  // Doar categoriile cu bani în perioadele arătate, ca tabelul să nu aibă coloane goale.
  const shown = rows.slice(0, ROWS_SHOWN);
  const categories = LEDGER_CATEGORIES.filter((c) => shown.some((r) => r.totals[c]));
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Period</TableHead>
          {categories.map((c) => (
            <TableHead key={c} className="text-right">
              {c}
            </TableHead>
          ))}
          <TableHead className="text-right">Net</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {shown.map((r) => (
          <TableRow key={r.key}>
            <TableCell className="font-medium">{r.label}</TableCell>
            {categories.map((c) => (
              <TableCell key={c} className="text-right tabular-nums">
                {money(r.totals[c])}
              </TableCell>
            ))}
            <TableCell className="text-right font-medium tabular-nums">{money(r.net)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Finanțele jucătorului (Faza 16): rapoarte pe săptămâni și luni, plus registrul. */
export function FinancesPage() {
  const ledger = useGameStore((s) => s.ledger ?? EMPTY);
  const promotion = useGameStore(selectPlayerPromotion);
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const rows = useMemo(() => (period === 'week' ? weeklyReport(ledger) : monthlyReport(ledger)), [ledger, period]);
  const recent = useMemo(() => ledger.slice(-30).toReversed(), [ledger]);
  // Cifrele-cheie vin din raportul pe săptămâni, oricare ar fi perioada aleasă în tabel.
  // Doar săptămânile încheiate: cea curentă n-a plătit încă salariile.
  const currentWeek = useGameStore(selectCurrentWeek);
  const weeks = useMemo(() => weeklyReport(ledger).filter((r) => r.key < currentWeek), [ledger, currentWeek]);
  const lastWeek = weeks[0]?.net;
  const recentWeeks = weeks.slice(0, 4);
  const avgNet = recentWeeks.length > 0 ? Math.round(recentWeeks.reduce((s, r) => s + r.net, 0) / recentWeeks.length) : undefined;
  const balance = promotion?.money ?? 0;
  const runway = avgNet !== undefined && avgNet < 0 && balance > 0 ? Math.floor(balance / -avgNet) : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finances"
        help={
          <p>
            Ticket sales, merchandise and TV money come in at each show; production and venue rent are paid at the
            show, wages at the end of the week.
          </p>
        }
      />

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Kpi label="Balance" value={formatMoney(balance)} bad={balance < 0} />
        <Kpi label="Last week" value={lastWeek !== undefined ? formatSignedMoney(lastWeek) : '–'} bad={(lastWeek ?? 0) < 0} />
        <Kpi label="Average week (last 4)" value={avgNet !== undefined ? formatSignedMoney(avgNet) : '–'} bad={(avgNet ?? 0) < 0} />
        <Kpi
          label="Money lasts"
          value={runway !== undefined ? `about ${runway} week${runway === 1 ? '' : 's'}` : avgNet !== undefined ? 'Profitable' : '–'}
          bad={runway !== undefined && runway < 26}
        />
      </dl>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Report</CardTitle>
          <div className="flex gap-1">
            <Button size="sm" variant={period === 'week' ? 'default' : 'outline'} onClick={() => setPeriod('week')}>
              Weekly
            </Button>
            <Button size="sm" variant={period === 'month' ? 'default' : 'outline'} onClick={() => setPeriod('month')}>
              Monthly
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <ReportTable rows={rows} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">No entries yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((e, i) => (
                  <TableRow key={`${e.day}-${e.category}-${i}`}>
                    <TableCell>{formatShortDay(e.day)}</TableCell>
                    <TableCell>{e.category}</TableCell>
                    <TableCell>{e.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(e.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <MerchCard />
    </div>
  );
}

/** Merchandisingul (după TEW IX): nivelul, ce aduce și ce costă, vedetele care vând. */
function MerchCard() {
  const promotion = useGameStore(selectPlayerPromotion);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const setMerchLevel = useGameStore((s) => s.setMerchLevel);
  const [message, setMessage] = useState<string | null>(null);
  const sellers = useMemo(() => (promotion ? topSellers(promotion.id, wrestlers, contracts) : []), [promotion, wrestlers, contracts]);
  if (!promotion) return null;
  const current = merchLevelOf(promotion);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Merchandise</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Level</TableHead>
              <TableHead className="text-right">Show sales</TableHead>
              <TableHead className="text-right">Online / week</TableHead>
              <TableHead className="text-right">Cost / week</TableHead>
              <TableHead className="text-right">Prestige</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {MERCH.levels.map((l, i) => {
              const online = onlineSales(i, promotion.prestige, sellers);
              const setup = merchChangeCost(current, i);
              return (
                <TableRow key={l.name} className={i === current ? 'bg-muted/50' : ''}>
                  <TableCell className="font-medium">{l.name}</TableCell>
                  <TableCell className="text-right tabular-nums">×{l.showFactor}</TableCell>
                  <TableCell className="text-right tabular-nums">{online ? formatMoney(online) : '–'}</TableCell>
                  <TableCell className="text-right tabular-nums">{l.weeklyCost ? formatMoney(l.weeklyCost) : '–'}</TableCell>
                  <TableCell className="text-right tabular-nums">{l.minPrestige || '–'}</TableCell>
                  <TableCell className="text-right">
                    {i === current ? (
                      <span className="text-xs text-muted-foreground">current</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={i > current && promotion.prestige < l.minPrestige}
                        onClick={() => setMessage(setMerchLevel(i) ?? `Merchandise is now ${l.name}.`)}
                      >
                        {setup > 0 ? `Switch (${formatMoney(setup)})` : 'Switch'}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {message && <p className="text-xs text-muted-foreground">{message}</p>}
        {current >= 2 && sellers.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {salesByWrestler(current, promotion.prestige, sellers).map(({ wrestler, amount }) => (
              <span key={wrestler.id} className="rounded-md border px-2 py-1 text-xs">
                {wrestler.name} <span className="text-muted-foreground">{formatMoney(amount)}/wk · gimmick {wrestler.gimmick?.rating ?? 50}</span>
              </span>
            ))}
          </div>
        )}
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground">How merchandise works</summary>
          <p className="mt-1">
          Show sales multiply what fans buy at each show. Online sales come in every week from your {MERCH.topSellers} most popular
          wrestlers{sellers.length > 0 ? `: ${sellers.map((w) => w.name).join(', ')}` : ''}. Moving up costs {MERCH.setupWeeks} weeks of the new level to set up.
          </p>
        </details>
      </CardContent>
    </Card>
  );
}

function Kpi({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={bad ? 'text-lg font-semibold tabular-nums text-red-400' : 'text-lg font-semibold tabular-nums'}>{value}</dd>
    </div>
  );
}
