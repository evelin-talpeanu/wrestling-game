import { cn } from '@/lib/utils';

function ratingTone(rating: number): string {
  if (rating >= 80) return 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30';
  if (rating >= 65) return 'text-lime-300 bg-lime-500/15 border-lime-500/30';
  if (rating >= 50) return 'text-yellow-300 bg-yellow-500/15 border-yellow-500/30';
  if (rating >= 35) return 'text-orange-300 bg-orange-500/15 border-orange-500/30';
  return 'text-red-300 bg-red-500/15 border-red-500/30';
}

export function RatingBadge({ rating, size = 'md' }: { rating: number; size?: 'md' | 'lg' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-lg border font-semibold tabular-nums',
        size === 'lg' ? 'size-20 text-4xl' : 'h-9 min-w-12 px-2 text-lg',
        ratingTone(rating),
      )}
    >
      {rating}
    </span>
  );
}
