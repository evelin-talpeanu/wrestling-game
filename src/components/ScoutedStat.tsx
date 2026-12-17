import { StatBar } from '@/components/StatBar';
import { estimate, estimateText, type ScoutedAttr } from '@/engine/scoutingEngine';
import { selectKnowledge, useGameStore } from '@/store/gameStore';
import type { Wrestler } from '@/types/game';

/**
 * Faza W6: o abilitate așa cum o vede jucătorul. Exactă pentru wrestlerii lui și pentru cei bine cunoscuți;
 * altfel un interval (bara arată intervalul) sau „?”.
 */
export function ScoutedStat({ wrestler, attr, label, compact }: { wrestler: Wrestler; attr: ScoutedAttr; label?: string; compact?: boolean }) {
  const knowledge = useGameStore((s) => selectKnowledge(s, wrestler.id));
  const e = estimate(wrestler, attr, knowledge);
  if (e.kind === 'exact') return <StatBar {...(label ? { label } : {})} value={e.value} {...(compact ? { compact } : {})} />;
  const title = e.kind === 'range' ? `Scouting report: ${knowledge}% known` : 'Unknown: scout this wrestler to find out';
  return (
    <div className={compact ? 'min-w-24' : 'space-y-1'} title={title}>
      {label && (
        <div className="flex justify-between text-xs">
          <span className="text-muted-foreground">{label}</span>
          <span className="tabular-nums text-sky-300">{estimateText(e)}</span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          {e.kind === 'range' && (
            <div className="absolute inset-y-0 rounded-full bg-sky-400/50" style={{ left: `${e.low}%`, width: `${Math.max(2, e.high - e.low)}%` }} />
          )}
        </div>
        {!label && <span className="w-12 text-right text-xs tabular-nums text-sky-300">{estimateText(e)}</span>}
      </div>
    </div>
  );
}
