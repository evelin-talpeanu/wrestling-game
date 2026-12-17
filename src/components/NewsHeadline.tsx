import { Link } from 'react-router';
import { formatMoney } from '@/lib/format';
import { useGameStore } from '@/store/gameStore';
import type { WorldEvent } from '@/types/world';

/** Textul complet al unei știri (dirt sheet), cu legătură spre wrestler. Folosit de World și de Office. */
export function NewsHeadline({ event }: { event: WorldEvent }) {
  const titles = useGameStore((s) => s.titles);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const promotions = useGameStore((s) => s.promotions);
  const schools = useGameStore((s) => s.schools);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const promoName = (id: string) => promotions.find((p) => p.id === id)?.name ?? id;
  const schoolName = (id?: string) => schools?.find((x) => x.id === id)?.name ?? 'a training school';
  const wrestlerLink = (e: WorldEvent) => (
    <Link to={`/roster/${e.wrestlerId}`} className="font-medium underline-offset-4 hover:underline">
      {nameOf(e.wrestlerId)}
    </Link>
  );
  const headline = (e: WorldEvent) => {
    switch (e.kind) {
      case 'result':
        return (
          <>
            {e.showName ?? promoName(e.promotionId)}: {wrestlerLink(e)} beat{' '}
            {(e.opponentIds ?? []).map(nameOf).join(' & ') || '?'} in the main event
            {e.rating !== undefined && <span className="text-muted-foreground"> · show rated {e.rating}</span>}
          </>
        );
      case 'titleChange':
        return (
          <>
            <span className="text-amber-300">New champion:</span> {wrestlerLink(e)} won the{' '}
            {titles.find((t) => t.id === e.titleId)?.name ?? 'title'}
          </>
        );
      case 'war':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-red-400">declared war</span> on {promoName(e.otherPromotionId ?? '')}
          </>
        );
      case 'alliance':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-emerald-400">formed an alliance</span> with {promoName(e.otherPromotionId ?? '')}
          </>
        );
      case 'goodwill':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-emerald-400">reached out</span> to {promoName(e.otherPromotionId ?? '')}
          </>
        );
      case 'teamFormed':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-sky-300">put together</span> a new tag team, {e.showName}:{' '}
            {wrestlerLink(e)} & {nameOf(e.opponentIds?.[0] ?? '')}
          </>
        );
      case 'leftBusiness':
        return (
          <>
            {wrestlerLink(e)} <span className="text-muted-foreground">left the wrestling business</span> after{' '}
            {e.weeks ?? 0} weeks without a contract
          </>
        );
      case 'askedRelease':
        return (
          <>
            {wrestlerLink(e)} <span className="text-red-400">asked to be released</span> by {promoName(e.promotionId)}
          </>
        );
      case 'scouted':
        return (
          <>
            Your scouts found a <span className="text-sky-300">hidden gem</span>: {wrestlerLink(e)}
          </>
        );
      case 'rivalry':
        return (
          <>
            {wrestlerLink(e)} and {nameOf(e.opponentIds?.[0] ?? '')} are now a <span className="text-orange-300">recognised rivalry</span>
          </>
        );
      case 'revival':
        return (
          <>
            The rivalry of {wrestlerLink(e)} and {nameOf(e.opponentIds?.[0] ?? '')} is <span className="text-orange-300">back</span>
            {e.rating ? ` (+${e.rating} heat from nostalgia)` : ' (no nostalgia: they can no longer stand each other)'}
          </>
        );
      case 'legend':
        return (
          <>
            {wrestlerLink(e)} became a <span className="text-amber-300">legend</span> of {promoName(e.promotionId)}
          </>
        );
      case 'traded':
        return (
          <>
            {wrestlerLink(e)} was <span className="text-sky-300">traded</span> from {promoName(e.otherPromotionId ?? '')} to {promoName(e.promotionId)}
          </>
        );
      case 'loan':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-sky-300">borrowed</span> {wrestlerLink(e)} from {promoName(e.otherPromotionId ?? '')}
          </>
        );
      case 'graduated':
        return (
          <>
            {wrestlerLink(e)} <span className="text-sky-300">graduated</span> from {schoolName(e.schoolId)}
            {e.promotionId ? <> and {e.promotionId === playerPromotionId ? 'you have first refusal' : <>joined {promoName(e.promotionId)}</>}</> : ' and is a free agent'}
          </>
        );
      case 'calledUp':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-emerald-400">called up</span> {wrestlerLink(e)} from developmental
          </>
        );
      case 'sentDown':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-sky-300">sent</span> {wrestlerLink(e)} to developmental
          </>
        );
      case 'rumour':
        return (
          <>
            <span className="text-sky-300">Rumour:</span> {promoName(e.otherPromotionId ?? '')} is interested in{' '}
            {wrestlerLink(e)}
            {e.promotionId !== e.otherPromotionId && <span className="text-muted-foreground"> ({promoName(e.promotionId)})</span>}
          </>
        );
      case 'injured':
        return (
          <>
            <span className="text-red-300">Injury:</span> {wrestlerLink(e)} ({promoName(e.promotionId)}) is out for{' '}
            {e.weeks ?? '?'} week{e.weeks === 1 ? '' : 's'}
          </>
        );
      case 'incident':
        return (
          <>
            <span className="text-amber-300">Backstage:</span> {wrestlerLink(e)} ({promoName(e.promotionId)}){' '}
            {e.incident === 'Fight' ? 'got into a fight' : e.incident === 'NoShow' ? 'no-showed an event' : 'had a heated argument'}{' '}
            <span className="text-muted-foreground">· morale and momentum down</span>
          </>
        );
      case 'retired':
        return (
          <>
            {wrestlerLink(e)} ({promoName(e.promotionId)}) <span className="text-amber-300">has retired</span>
          </>
        );
      case 'released':
        return (
          <>
            {promoName(e.promotionId)} <span className="text-red-300">released</span> {wrestlerLink(e)}
            <span className="text-emerald-400"> · now a free agent</span>
          </>
        );
      case 'returned':
        return (
          <>
            {wrestlerLink(e)} ({promoName(e.promotionId)}) <span className="text-emerald-400">is cleared to wrestle</span>
          </>
        );
      default:
        return (
          <>
            {promoName(e.promotionId)} {e.kind === 'signed' ? 'signed' : e.kind === 'renewed' ? 're-signed' : 'let go of'}{' '}
            {wrestlerLink(e)}
            {e.wagePerMonth !== undefined && (
              <span className="text-muted-foreground"> · {formatMoney(e.wagePerMonth)}/month</span>
            )}
            {e.kind === 'left' && <span className="text-emerald-400"> · now a free agent</span>}
          </>
        );
    }
  };
  return <>{headline(event)}</>;
}
