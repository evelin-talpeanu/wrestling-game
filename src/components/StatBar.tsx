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
}

export function StatBar({ label, value, inverted = false, compact = false }: StatBarProps) {
  return (
    <div className={cn('flex items-center gap-2', compact ? 'min-w-24' : 'w-full')}>
      {label && <span className="w-28 shrink-0 text-sm text-muted-foreground">{label}</span>}
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn('h-full rounded-full', tone(value, inverted))} style={{ width: `${value}%` }} />
      </div>
      <span className="w-7 text-right text-sm font-medium tabular-nums">{value}</span>
    </div>
  );
}
