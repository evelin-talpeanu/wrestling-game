import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { Alignment } from '@/types/game';

const STYLES: Record<Alignment, string> = {
  Face: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Heel: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  Tweener: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
};

export function AlignmentBadge({ alignment }: { alignment: Alignment }) {
  return (
    <Badge variant="outline" className={cn('font-semibold', STYLES[alignment])}>
      {alignment}
    </Badge>
  );
}
