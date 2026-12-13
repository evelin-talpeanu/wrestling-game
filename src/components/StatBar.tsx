import { formatDelta } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Culoarea unei valori 0-100. `inverted` = valoare mare e rea (ex: oboseala). */
function tone(value: number, inverted: boolean): string {
  const v = inverted ? 100 - value : value;
  if (v >= 80) return 'bg-emerald-400';
  if (v >= 65) return 'bg-lime-400';
  if (v >= 50) return 'bg-yellow-400';
  if (v >= 35) return 'bg-orange-400';
  return 'bg-red-500';
}

interface StatBarProps {
  label?: string;
  value: number;
  inverted?: boolean;
  compact?: boolean;
  /** Schimbarea de la ultimul show (afișată lângă valoare dacă e nenulă). */
  delta?: number;
}

export function StatBar({ label, value, inverted = false, compact = false, delta }: StatBarProps) {
  const good = delta !== undefined && (inverted ? delta < 0 : delta > 0);
  return (
    <div className={cn('flex items-center gap-2', compact ? 'min-w-28' : 'w-full')}>
      {label && <span className="w-28 shrink-0 text-sm text-muted-foreground">{label}</span>}
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn('h-full rounded-full', tone(value, inverted))} style={{ width: `${value}%` }} />
      </div>
      <span className="w-7 text-right text-sm font-medium tabular-nums">{value}</span>
      {delta !== undefined && (
        <span
          className={cn(
            'w-7 text-xs tabular-nums',
            delta === 0 ? 'invisible' : good ? 'text-emerald-400' : 'text-red-400',
          )}
          title="Change from the last show"
        >
          {formatDelta(delta)}
        </span>
      )}
    </div>
  );
}
