import { companySize, SIZE_LABELS } from '@/engine/sizeEngine';
import { Flame, Globe, Handshake, Newspaper, Trophy, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { COMPANIES, relationOf, stanceOf, type CompanyStance } from '@/engine/companyEngine';
import { MEDIA_PARTNERS, SPONSORS } from '@/engine/broadcastEngine';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { RatingBadge } from '@/components/RatingBadge';
import { SegmentResultList, ShowFinances } from '@/components/ShowCard';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { aiRosterOrder, titlesOfPromotion } from '@/engine/aiEngine';
import { formatCalendar } from '@/engine/calendar';
import { isActive } from '@/engine/feudEngine';
import { activeTagTeams } from '@/engine/tagTeamEngine';
import { reignLength } from '@/engine/titleEngine';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { selectCurrentWeek, selectStartWeek, useGameStore } from '@/store/gameStore';
import { bookingStyleOf, ratingsWar } from '@/engine/worldEngine';
import type { BookingStyle, Promotion, Show } from '@/types/game';
import type { WorldEvent } from '@/types/world';

export function WorldPage() {
  const promotions = useGameStore((s) => s.promotions);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const worldShows = useGameStore((s) => s.worldShows);

  const rivals = promotions.filter((p) => p.id !== playerPromotionId);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          <Globe className="size-7" /> World
        </h1>
        <p className="max-w-3xl text-muted-foreground">
          The other promotions book and run their own weekly show. Their results come in at the end of each week,
          and their wrestlers tire and gain or lose popularity just like yours. They also compete with you for free
          agents.
        </p>
      </div>

      <RatingsWar />

      <CompanyRelationsCard />

      <NewsFeed />

      {rivals.map((p) => (
        <RivalCard key={p.id} promotion={p} shows={worldShows.filter((s) => s.promotionId === p.id)} />
      ))}
    </div>
  );
}

const NEWS_SHOWN = 20;

/** Clasamentul de rating-uri al săptămânii trecute (Faza 19): toate promoțiile, inclusiv jucătorul. */
function RatingsWar() {
  const worldShows = useGameStore((s) => s.worldShows);
  const showHistory = useGameStore((s) => s.showHistory);
  const promotions = useGameStore((s) => s.promotions);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const week = useGameStore(selectCurrentWeek) - 1;
  const table = useMemo(() => ratingsWar([...showHistory, ...worldShows], week), [showHistory, worldShows, week]);
  if (table.length === 0) return null;
  const promoName = (id: string) => promotions.find((p) => p.id === id)?.name ?? id;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trophy className="size-4" /> Ratings war · {formatCalendar(week)}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-1 text-sm">
          {table.map((row, i) => (
            <li key={row.promotionId} className="flex items-center gap-3">
              <span className="w-5 text-muted-foreground tabular-nums">{i + 1}.</span>
              <RatingBadge rating={row.rating} />
              <span className={cn(row.promotionId === playerPromotionId && 'font-semibold text-primary')}>
                {promoName(row.promotionId)}
              </span>
              <span className="text-xs text-muted-foreground">{row.showName}</span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

type NewsFilter = 'All' | 'Results' | 'Contracts' | 'Injuries' | 'Rumours';
const NEWS_FILTERS: Record<NewsFilter, readonly WorldEvent['kind'][] | null> = {
  All: null,
  Results: ['result', 'titleChange', 'teamFormed'],
  Contracts: ['signed', 'renewed', 'left', 'askedRelease', 'released', 'leftBusiness', 'retired', 'calledUp', 'sentDown', 'graduated', 'loan', 'traded'],
  Injuries: ['injured', 'returned', 'incident'],
  Rumours: ['rumour'],
};

/** Dirt sheet-ul (Faza 19): rezultate, titluri, contracte, accidentări, incidente și zvonuri, din toată lumea. */
function NewsFeed() {
  const allNews = useGameStore((s) => s.worldNews);
  const titles = useGameStore((s) => s.titles);
  const [filter, setFilter] = useState<NewsFilter>('All');
  const kinds = NEWS_FILTERS[filter];
  const news = kinds ? allNews.filter((e) => kinds.includes(e.kind)) : allNews;
  const wrestlers = useGameStore((s) => s.wrestlers);
  const promotions = useGameStore((s) => s.promotions);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const promoName = (id: string) => promotions.find((p) => p.id === id)?.name ?? id;
  const schools = useGameStore((s) => s.schools);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const schoolName = (id?: string) => schools?.find((x) => x.id === id)?.name ?? 'a training school';

  const wrestlerLink = (e: WorldEvent) => (
    <Link to={`/roster/${e.wrestlerId}`} className="font-medium underline-offset-4 hover:underline">
      {nameOf(e.wrestlerId)}
    </Link>
  );
  /** Textul știrii: mișcările de contract încep cu promoția, accidentările cu wrestlerul. */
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

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Newspaper className="size-4" /> Dirt sheet
          <span className="ml-auto flex flex-wrap gap-1">
            {(Object.keys(NEWS_FILTERS) as NewsFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  'rounded-md px-2 py-0.5 text-xs font-medium',
                  filter === f ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {f}
              </button>
            ))}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {news.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing yet. Results, title changes, contract moves, injuries and rumours from every promotion (yours
            included) show up here.
          </p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {news
              .slice(-NEWS_SHOWN)
              .toReversed()
              .map((e, i) => (
                <li key={`${e.week}-${e.wrestlerId}-${i}`} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="w-32 shrink-0 text-xs text-muted-foreground">{formatCalendar(e.week)}</span>
                  <span>{headline(e)}</span>
                </li>
              ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const STYLE_LABEL: Record<BookingStyle, string> = {
  Workrate: 'Workrate booking',
  Story: 'Storytelling booking',
  Stars: 'Star-driven booking',
};

function RivalCard({ promotion, shows }: { promotion: Promotion; shows: Show[] }) {
  const startWeek = useGameStore(selectStartWeek);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const promotions = useGameStore((s) => s.promotions);
  const contracts = useGameStore((s) => s.contracts);
  const titles = useGameStore((s) => s.titles);
  const feuds = useGameStore((s) => s.feuds);
  const tagTeams = useGameStore((s) => s.tagTeams);
  const currentWeek = useGameStore(selectCurrentWeek);
  const promoTitles = titlesOfPromotion(titles, promotion.id);
  const feud = feuds.find((f) => f.promotionId === promotion.id && isActive(f));
  const teams = activeTagTeams(tagTeams, contracts, promotion.id);
  const latest = shows.at(-1);
  const [openShowId, setOpenShowId] = useState<string | null>(null);
  const openShow = shows.find((s) => s.id === openShowId) ?? latest;

  const signed = new Set(contracts.filter((c) => c.promotionId === promotion.id).map((c) => c.wrestlerId));
  const roster = aiRosterOrder(wrestlers.filter((w) => signed.has(w.id)));
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const style = bookingStyleOf(promotion);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl">
          {promotion.name}
          <Badge variant="secondary">{STYLE_LABEL[style]}</Badge>
          {promotion.parentId && (
            <Badge variant="outline">Developmental of {promotions.find((p) => p.id === promotion.parentId)?.name ?? promotion.parentId}</Badge>
          )}
        </CardTitle>
        <dl className="flex flex-wrap gap-x-8 gap-y-2 pt-1 text-sm">
          <Stat label="Money" value={formatMoney(promotion.money)} />
          <Stat label="Prestige" value={String(promotion.prestige)} />
          <Stat label="Size" value={SIZE_LABELS[companySize(promotion)]} />
          <Stat label="Roster" value={String(roster.length)} />
          <Stat label="Last show" value={latest ? String(latest.overallRating ?? 0) : '—'} />
          <Stat
            label="Media"
            value={(promotion.mediaDeals ?? []).map((d) => MEDIA_PARTNERS[d.partnerId].name).join(', ') || 'Own streaming'}
          />
          <Stat
            label="Sponsors"
            value={(promotion.sponsors ?? []).map((s) => SPONSORS[s.sponsorId].name).join(', ') || '—'}
          />
        </dl>
        <div className="flex flex-wrap gap-2 pt-2">
          {promoTitles.map((title) => {
            const reign = title.holderIds.length > 0 ? title.history.at(-1) : undefined;
            return (
              <span
                key={title.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-sm text-amber-300"
              >
                <Trophy className="size-3.5" />
                <span className="font-medium">{title.name}</span>
                <span className="text-amber-300/80">
                  {title.holderIds.length > 0
                    ? `· ${title.holderIds.map(nameOf).join(' & ')}${reign ? `, ${reignLength(reign, currentWeek, startWeek)} wk, ${reign.defenses} def.` : ''}`
                    : '· Vacant'}{' '}
                  · prestige {title.prestige}
                </span>
              </span>
            );
          })}
          {teams.map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-sm text-sky-300"
            >
              <Users className="size-3.5" />
              <span className="font-medium">{t.name}</span>
              <span className="text-sky-300/80">· {t.wrestlerIds.map(nameOf).join(' & ')}</span>
            </span>
          ))}
          {feud && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/40 bg-orange-500/10 px-3 py-1 text-sm text-orange-300">
              <Flame className="size-3.5" />
              <span className="font-medium">{feud.wrestlerIds.map(nameOf).join(' vs ')}</span>
              <span className="text-orange-300/80">· heat {feud.heat}</span>
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Roster</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Wrestler</TableHead>
                <TableHead>Push</TableHead>
                <TableHead className="text-right">Pop.</TableHead>
                <TableHead className="text-right">Fatigue</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roster.map((w) => (
                <TableRow key={w.id}>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5">
                      <Link to={`/roster/${w.id}`} className="font-medium underline-offset-4 hover:underline">
                        {w.name}
                      </Link>
                      {promoTitles.some((t) => t.holderIds.includes(w.id)) && (
                        <Trophy className="size-3.5 text-amber-300" aria-label="Champion" />
                      )}
                      {feud?.wrestlerIds.includes(w.id) && <Flame className="size-3.5 text-orange-300" aria-label="In a feud" />}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{w.push}</TableCell>
                  <TableCell className="text-right tabular-nums">{w.popularity}</TableCell>
                  <TableCell className={cn('text-right tabular-nums', w.fatigue > 60 && 'text-red-400')}>
                    {w.fatigue}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-medium text-muted-foreground">Shows</h3>
          {!openShow ? (
            <p className="text-sm text-muted-foreground">No shows yet. Their first show runs at the end of this week.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {shows
                  .slice(-8)
                  .toReversed()
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setOpenShowId(s.id)}
                      className={cn(
                        'flex items-center gap-2 rounded-md border px-2 py-1 text-sm hover:bg-muted',
                        s.id === openShow.id && 'border-foreground/40 bg-muted',
                      )}
                    >
                      <span>{formatCalendar(s.week)}</span>
                      <RatingBadge rating={s.overallRating ?? 0} />
                    </button>
                  ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="font-medium">{openShow.name}</div>
                <ShowFinances show={openShow} className="min-w-72" />
              </div>
              <SegmentResultList show={openShow} nameOf={nameOf} />
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

const STANCE_STYLE: Record<CompanyStance, string> = {
  War: 'text-red-400',
  Hostile: 'text-orange-300',
  Neutral: 'text-muted-foreground',
  Friendly: 'text-emerald-400',
  Alliance: 'text-emerald-300',
  Family: 'text-sky-300',
};

/** Relațiile jucătorului cu celelalte companii (după TEW IX): nivel, bunăvoință, război și împrumuturi. */
function CompanyRelationsCard() {
  const promotions = useGameStore((s) => s.promotions);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const relations = useGameStore((s) => s.companyRelations);
  const contracts = useGameStore((s) => s.contracts);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const loans = useGameStore((s) => s.loans);
  const week = useGameStore(selectCurrentWeek);
  const goodwill = useGameStore((s) => s.companyGoodwill);
  const declareWar = useGameStore((s) => s.declareWar);
  const borrow = useGameStore((s) => s.borrowWrestler);
  const [message, setMessage] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const others = promotions.filter((p) => p.id !== playerPromotionId);
  const thisWeek = (loans ?? []).filter((l) => l.week === week);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Handshake className="size-5" /> Company relations
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Company</TableHead>
              <TableHead>Relation</TableHead>
              <TableHead>Borrow for this week</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {others.map((p) => {
              const level = relationOf(relations, promotions, playerPromotionId, p.id);
              const family = (p.parentId ?? p.id) === playerPromotionId;
              const stance = stanceOf(level, family);
              const canBorrow = family || level >= COMPANIES.friendly;
              const roster = wrestlers.filter(
                (w) => !w.injury && !w.retired && contracts.some((c) => c.wrestlerId === w.id && c.promotionId === p.id),
              );
              const choice = picked[p.id] ?? '';
              return (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>
                    <span className={STANCE_STYLE[stance]}>{stance}</span>
                    {!family && <span className="ml-1 tabular-nums text-muted-foreground">({level})</span>}
                  </TableCell>
                  <TableCell>
                    {canBorrow ? (
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Borrow from ${p.name}`}
                          value={choice}
                          onChange={(e) => setPicked({ ...picked, [p.id]: e.target.value })}
                          className="h-8 max-w-48 rounded-lg border bg-background px-2 text-sm"
                        >
                          <option value="">Pick a wrestler…</option>
                          {roster.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name} ({w.popularity})
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!choice}
                          onClick={() => setMessage(borrow(choice) ?? `${nameOf(choice)} can work your shows this week.`)}
                        >
                          Borrow
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Only friendly companies lend talent</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {!family && (
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setMessage(goodwill(p.id) ?? `Relations with ${p.name} improved.`)}>
                          Goodwill ({formatMoney(COMPANIES.goodwillCost)})
                        </Button>
                        {stance !== 'War' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-400"
                            onClick={() => {
                              if (!window.confirm(`Go to war with ${p.name}?`)) return;
                              declareWar(p.id);
                              setMessage(`You are at war with ${p.name}.`);
                            }}
                          >
                            Declare war
                          </Button>
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {thisWeek.length > 0 && (
          <p>
            On loan this week:{' '}
            {thisWeek.map((l) => `${nameOf(l.wrestlerId)} (${formatMoney(l.fee)})`).join(', ')}
          </p>
        )}
        {message && <p className="text-xs text-muted-foreground">{message}</p>}
        <p className="text-xs text-muted-foreground">
          A borrowed wrestler can be booked on your shows until Sunday; the fee (two weeks of their wage) goes to their company. Signing
          another company's wrestlers and running against them on the same day sours relations; loans improve them. At war, their shows
          on the same day and region take more of your crowd.
        </p>
      </CardContent>
    </Card>
  );
}
