import { PenLine } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { StatBar } from '@/components/StatBar';
import { CREATIVE, creativeMood, showCreativeCost, weeklyCreativeRegen, writersQuality } from '@/engine/creativeEngine';
import { selectCreativeEnergy, selectCurrentWeek, useGameStore } from '@/store/gameStore';

const MOOD_COLOR = { Inspired: 'text-emerald-300', Fresh: 'text-foreground', Tired: 'text-amber-300', 'Burnt out': 'text-red-400' } as const;

/** Faza W4: energia creativă a promoției, cât consumă cardul în lucru și cât se reface pe săptămână. */
export function CreativeCard() {
  const energy = useGameStore(selectCreativeEnergy);
  const week = useGameStore(selectCurrentWeek);
  const promotionId = useGameStore((s) => s.playerPromotionId);
  const staff = useGameStore((s) => s.staff);
  const segments = useGameStore((s) => s.booking.segments);
  const showHistory = useGameStore((s) => s.showHistory);
  const quality = writersQuality(staff ?? [], promotionId);
  const regen = weeklyCreativeRegen(quality);
  const writers = (staff ?? []).filter((s) => s.role === 'Writer' && s.promotionId === promotionId).length;
  const mood = creativeMood(energy);
  const draftCost =
    segments.length > 0 ? showCreativeCost({ id: 'draft', name: '', week, promotionId, segments }, showHistory) : undefined;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <PenLine className="size-4 text-sky-300" />
        <div className="w-56">
          <StatBar label={`Creative energy · ${mood}`} value={energy} />
        </div>
        <span className={MOOD_COLOR[mood]}>
          {mood === 'Inspired' && `Angles +${CREATIVE.inspiredBonus}`}
          {mood === 'Fresh' && 'No effect'}
          {(mood === 'Tired' || mood === 'Burnt out') && 'Angles suffer, storylines heat up more slowly'}
        </span>
        <span className="text-muted-foreground">
          {writers === 0 ? 'No writers: ' : `${writers} writer${writers === 1 ? '' : 's'} (quality ${quality}): `}+{regen} a week
        </span>
        {draftCost && (
          <span className="text-muted-foreground" title="8 per show, more for opponents who met in the last 4 weeks, repeated angle types and repeated stipulations">
            This card costs {draftCost.cost}
            {draftCost.repeats > 0 ? ` (${draftCost.repeats} repeat${draftCost.repeats === 1 ? '' : 's'})` : ''}
          </span>
        )}
      </CardContent>
    </Card>
  );
}
