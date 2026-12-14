import { X } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { Wrestler } from '@/types/game';

/** Rândurile comparației: eticheta și valoarea (mai mare = mai bine, cu excepția celor `lowerIsBetter`). */
const ROWS: { label: string; value: (w: Wrestler) => number; lowerIsBetter?: boolean }[] = [
  { label: 'Age', value: (w) => w.age, lowerIsBetter: true },
  { label: 'Popularity', value: (w) => w.popularity },
  { label: 'Momentum', value: (w) => w.momentum },
  { label: 'Brawling', value: (w) => w.inRing.brawling },
  { label: 'Technical', value: (w) => w.inRing.technical },
  { label: 'Aerial', value: (w) => w.inRing.aerial },
  { label: 'Psychology', value: (w) => w.inRing.psychology },
  { label: 'Selling', value: (w) => w.inRing.selling },
  { label: 'Stamina', value: (w) => w.inRing.stamina },
  { label: 'Mic', value: (w) => w.entertainment.mic },
  { label: 'Charisma', value: (w) => w.entertainment.charisma },
  { label: 'Star quality', value: (w) => w.entertainment.starQuality },
  { label: 'Morale', value: (w) => w.morale },
  { label: 'Fatigue', value: (w) => w.fatigue, lowerIsBetter: true },
  { label: 'Wear', value: (w) => w.wear, lowerIsBetter: true },
];

/** Compararea rapidă a 2-3 wrestleri (Faza 20): cea mai bună valoare din fiecare rând e evidențiată. */
export function ComparePanel({ wrestlers, onRemove, onClose }: { wrestlers: Wrestler[]; onRemove: (id: string) => void; onClose: () => void }) {
  return (
    <Card className="ring-1 ring-primary/30">
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Compare</h2>
          <Button variant="ghost" size="icon-sm" aria-label="Close comparison" onClick={onClose}>
            <X />
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th />
                {wrestlers.map((w) => (
                  <th key={w.id} className="px-3 pb-2 text-left font-medium">
                    <span className="inline-flex items-center gap-1">
                      <Link to={`/roster/${w.id}`} className="hover:underline">
                        {w.name}
                      </Link>
                      <button type="button" aria-label={`Remove ${w.name}`} onClick={() => onRemove(w.id)} className="text-muted-foreground hover:text-foreground">
                        <X className="size-3.5" />
                      </button>
                    </span>
                    <div className="text-xs font-normal text-muted-foreground">
                      {w.push} · {w.alignment}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => {
                const values = wrestlers.map(row.value);
                const best = row.lowerIsBetter ? Math.min(...values) : Math.max(...values);
                const tie = values.every((v) => v === best);
                return (
                  <tr key={row.label} className="border-t">
                    <td className="py-1 pr-3 text-muted-foreground">{row.label}</td>
                    {values.map((v, i) => (
                      <td key={wrestlers[i]?.id ?? i} className={cn('px-3 py-1 tabular-nums', !tie && v === best && 'font-semibold text-emerald-400')}>
                        {v}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
