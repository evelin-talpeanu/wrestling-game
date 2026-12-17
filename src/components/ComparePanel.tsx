import { useShallow } from 'zustand/react/shallow';
import { estimate, estimateMid, estimateText, type ScoutedAttr } from '@/engine/scoutingEngine';
import { selectKnowledge, useGameStore } from '@/store/gameStore';
import { X } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { Wrestler } from '@/types/game';

/** Rândurile comparației: eticheta și valoarea (mai mare = mai bine, cu excepția celor `lowerIsBetter`). */
const ROWS: { label: string; value: (w: Wrestler) => number; lowerIsBetter?: boolean; attr?: ScoutedAttr }[] = [
  { label: 'Age', value: (w) => w.age, lowerIsBetter: true },
  { label: 'Popularity', value: (w) => w.popularity },
  { label: 'Momentum', value: (w) => w.momentum },
  { label: 'Brawling', value: (w) => w.inRing.brawling, attr: 'brawling' },
  { label: 'Technical', value: (w) => w.inRing.technical, attr: 'technical' },
  { label: 'Aerial', value: (w) => w.inRing.aerial, attr: 'aerial' },
  { label: 'Psychology', value: (w) => w.inRing.psychology, attr: 'psychology' },
  { label: 'Selling', value: (w) => w.inRing.selling, attr: 'selling' },
  { label: 'Stamina', value: (w) => w.inRing.stamina, attr: 'stamina' },
  { label: 'Mic', value: (w) => w.entertainment.mic, attr: 'mic' },
  { label: 'Charisma', value: (w) => w.entertainment.charisma, attr: 'charisma' },
  { label: 'Star quality', value: (w) => w.entertainment.starQuality, attr: 'starQuality' },
  { label: 'Morale', value: (w) => w.morale },
  { label: 'Fatigue', value: (w) => w.fatigue, lowerIsBetter: true },
  { label: 'Wear', value: (w) => w.wear, lowerIsBetter: true },
];

/** Compararea rapidă a 2-3 wrestleri (Faza 20): cea mai bună valoare din fiecare rând e evidențiată. */
export function ComparePanel({ wrestlers, onRemove, onClose }: { wrestlers: Wrestler[]; onRemove: (id: string) => void; onClose: () => void }) {
  // Faza W6: abilitățile wrestlerilor necunoscuți se văd doar cât au aflat scoutii.
  const knowledge = useGameStore(useShallow((s) => wrestlers.map((w) => selectKnowledge(s, w.id))));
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
                const shown = wrestlers.map((w, i) => (row.attr ? estimate(w, row.attr, knowledge[i] ?? 0) : undefined));
                const values = wrestlers.map((w, i) => {
                  const e = shown[i];
                  return e ? (estimateMid(e) ?? -1) : row.value(w);
                });
                const best = row.lowerIsBetter ? Math.min(...values) : Math.max(...values);
                const tie = values.every((v) => v === best);
                return (
                  <tr key={row.label} className="border-t">
                    <td className="py-1 pr-3 text-muted-foreground">{row.label}</td>
                    {values.map((v, i) => (
                      <td key={wrestlers[i]?.id ?? i} className={cn('px-3 py-1 tabular-nums', !tie && v === best && 'font-semibold text-emerald-400')}>
                        {shown[i] ? estimateText(shown[i]) : v}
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
