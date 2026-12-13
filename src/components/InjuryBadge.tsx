import { Bandage } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Injury } from '@/types/game';

/** „Injured · 3 wk”: wrestlerul nu poate fi programat până se vindecă. */
export function InjuryBadge({ injury, className }: { injury: Injury; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md bg-red-500/15 px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-red-300',
        className,
      )}
      title={`Injured: out for ${injury.weeksLeft} more week${injury.weeksLeft === 1 ? '' : 's'}`}
    >
      <Bandage className="size-3.5" /> Injured · {injury.weeksLeft} wk
    </span>
  );
}
