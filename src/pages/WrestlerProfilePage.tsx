import { bonusCost, onTimeOff, type Perk, perkReadyWeek, RELEASE } from '@/engine/releaseEngine';
import { FOCUS_LABELS, gainsText } from '@/lib/development';
import { ScoutedStat } from '@/components/ScoutedStat';
import { ScoutedValue } from '@/components/ScoutedValue';
import { trustLabel, trustOf } from '@/engine/pitchEngine';
import { tradeValue } from '@/engine/companyEngine';
import { isRecognized, RIVALRY, rivalryAverage } from '@/engine/rivalryEngine';
import { canMentor, otherOf, relationsOf, relationshipLabel, relationValue } from '@/engine/relationshipEngine';
import { ArrowLeft, Flame, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { signedIds } from '@/engine/contractEngine';
import { AlignmentBadge } from '@/components/AlignmentBadge';
import { InjuryBadge } from '@/components/InjuryBadge';
import { StatBar } from '@/components/StatBar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCalendar } from '@/engine/calendar';
import { activeFeudOf } from '@/engine/feudEngine';
import { weeklyWage } from '@/engine/progressionEngine';
import { titlesHeldBy, titleStats } from '@/engine/titleEngine';
import { formatMoney } from '@/lib/format';
import { chemistryFor, primaryStyle } from '@/lib/roster';
import { selectCurrentWeek, selectStartWeek, useGameStore, selectKnowledge } from '@/store/gameStore';
import { Button } from '@/components/ui/button';
import { GIMMICK } from '@/engine/storylineEngine';
import { PERSONALITY_HINTS, PERSONALITY_LABELS, personalityOf } from '@/engine/backstageEngine';
import { homeRegion, popularityIn, regionName } from '@/engine/regionEngine';
import { companySize, PERCEPTION_LABELS, perceptionOf, SIZE_LABELS } from '@/engine/sizeEngine';
import { REGION_IDS, type Wrestler } from '@/types/game';
import { ageLearningFactor } from '@/engine/skillEngine';

const NO_MANAGER = 'none';

export function WrestlerProfilePage() {
  const { wrestlerId } = useParams();
  const wrestlers = useGameStore((s) => s.wrestlers);
  const chemistry = useGameStore((s) => s.chemistry);
  const titles = useGameStore((s) => s.titles);
  const feuds = useGameStore((s) => s.feuds);
  const currentWeek = useGameStore(selectCurrentWeek);
  const startWeek = useGameStore(selectStartWeek);
  const wrestler = wrestlers.find((w) => w.id === wrestlerId);
  const change = useGameStore((s) => (wrestlerId ? s.lastShowChanges[wrestlerId] : undefined));
  const contract = useGameStore((s) => s.contracts.find((c) => c.wrestlerId === wrestlerId));
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const playerPromotion = useGameStore((s) => s.promotions.find((p) => p.id === s.playerPromotionId));
  const employer = useGameStore((s) => s.promotions.find((p) => p.id === contract?.promotionId));
  const ours = contract?.promotionId === playerPromotionId;
  const trust = useGameStore((s) => trustOf(s.trust, wrestlerId ?? ''));
  const contracts = useGameStore((s) => s.contracts);
  const setManager = useGameStore((s) => s.setManager);
  // Managerii posibili: ceilalți wrestleri din rosterul jucătorului.
  const managerOptions = useMemo(() => {
    const signed = signedIds(contracts, playerPromotionId);
    return wrestlers.filter((w) => signed.has(w.id) && w.id !== wrestlerId);
  }, [contracts, playerPromotionId, wrestlers, wrestlerId]);

  if (!wrestler) {
    return (
      <div className="space-y-3">
        <BackLink />
        <p className="text-muted-foreground">Wrestler not found.</p>
      </div>
    );
  }

  const style = primaryStyle(wrestler);
  // Percepția: față de promoția lui sau, pentru agenții liberi, față de promoția jucătorului.
  const perceivedBy = employer ?? playerPromotion;
  const relations = chemistryFor(wrestler.id, chemistry);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const held = titlesHeldBy(wrestler.id, titles);
  const stats = titleStats(wrestler.id, titles, currentWeek, startWeek);
  const feud = activeFeudOf(wrestler.id, feuds);
  const rivalId = feud?.wrestlerIds.find((id) => id !== wrestler.id);

  return (
    <div className="space-y-6">
      <BackLink />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{wrestler.name}</h1>
        <AlignmentBadge alignment={wrestler.alignment} />
        <Badge variant="secondary">{wrestler.push}</Badge>
        <span className="text-sm text-muted-foreground">
          Age {wrestler.age} · {style.style}
        </span>
      </div>

      {(held.length > 0 || rivalId) && (
        <div className="flex flex-wrap gap-2">
          {rivalId && feud && (
            <Link
              to={feud.promotionId === playerPromotionId ? '/feuds' : '/world'}
              className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/40 bg-orange-500/10 px-3 py-1 text-sm font-medium text-orange-300 hover:bg-orange-500/20"
            >
              <Flame className="size-3.5" /> Feuding with {nameOf(rivalId)} · heat {feud.heat}
            </Link>
          )}
          {held.map((t) => (
            <Link
              key={t.id}
              to={t.promotionId === playerPromotionId ? '/titles' : '/world'}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-sm font-medium text-amber-300 hover:bg-amber-500/20"
            >
              <Trophy className="size-3.5" /> {t.name}
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Condition</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <StatBar label="Popularity" value={wrestler.popularity} delta={change?.popularity ?? 0} />
            <div className="grid grid-cols-5 gap-1 text-center text-xs" aria-label="Popularity by region">
              {REGION_IDS.map((r) => (
                <div key={r} className="rounded-md border px-1 py-1">
                  <div className="truncate text-muted-foreground">{regionName(r)}</div>
                  <div className="font-medium tabular-nums">{popularityIn(wrestler, r)}</div>
                </div>
              ))}
            </div>
            <StatBar label="Momentum" value={wrestler.momentum} delta={change?.momentum ?? 0} />
            <StatBar label="Fatigue" value={wrestler.fatigue} inverted delta={change?.fatigue ?? 0} />
            <StatBar label="Wear" value={wrestler.wear} inverted delta={0} />
            {wrestler.injury && (
              <p className="text-sm">
                <InjuryBadge injury={wrestler.injury} />{' '}
                <span className="text-muted-foreground">
                  hurt in {formatCalendar(wrestler.injury.sinceWeek)}, out for {wrestler.injury.weeks} week
                  {wrestler.injury.weeks === 1 ? '' : 's'} in total
                </span>
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Morale</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <StatBar label="Morale" value={wrestler.morale} delta={0} />
            <StatBar label={`Trust in you · ${trustLabel(trust)}`} value={trust} />
            <MoraleCare wrestler={wrestler} />
            {perceivedBy && (
              <p className="text-xs text-muted-foreground">
                Seen as a{" "}
                <span className="font-medium text-foreground">
                  {PERCEPTION_LABELS[perceptionOf(popularityIn(wrestler, homeRegion(perceivedBy)), perceivedBy.prestige)]}
                </span>{" "}
                by {perceivedBy.name} fans ({SIZE_LABELS[companySize(perceivedBy)]} company)
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{PERSONALITY_LABELS[personalityOf(wrestler)]}</span> ·{' '}
              {PERSONALITY_HINTS[personalityOf(wrestler)]}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contract & role</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <p className="text-sm text-muted-foreground">
              {contract
                ? `${ours ? '' : `${employer?.name ?? 'Another promotion'} · `}${contract.type === 'Exclusive' ? 'Exclusive' : 'Pay per appearance'} · ${formatMoney(contract.wagePerMonth)}/month (${formatMoney(weeklyWage(contract))}/week) · expires ${formatCalendar(contract.expiresWeek)}`
                : 'Free agent: not under contract'}{' '}
              {(ours || !contract) && (
                <Link to="/contracts" className="text-foreground underline-offset-4 hover:underline">
                  {contract ? 'Renew' : 'Negotiate'}
                </Link>
              )}
            </p>
            {ours && (
              <div className="flex items-center gap-2 pt-1 text-sm">
                <span className="text-muted-foreground">Manager</span>
                <Select
                  value={wrestler.managerId ?? NO_MANAGER}
                  onValueChange={(v) =>
                    setManager(wrestler.id, typeof v === 'string' && v !== NO_MANAGER ? v : undefined)
                  }
                >
                  <SelectTrigger className="w-52" aria-label="Manager">
                    <SelectValue>
                      {(v: string | null) => (v && v !== NO_MANAGER ? nameOf(v) : 'No manager')}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false} className="min-w-64">
                    <SelectItem value={NO_MANAGER}>No manager</SelectItem>
                    {managerOptions.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                        <span className="text-xs text-muted-foreground">mic {m.entertainment.mic}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <GimmickRow wrestler={wrestler} editable={ours} />
            {stats.reigns > 0 && (
              <p className="text-xs text-muted-foreground">
                Title history: {stats.reigns} reign{stats.reigns === 1 ? '' : 's'} · {stats.weeks} week
                {stats.weeks === 1 ? '' : 's'} as champion · {stats.defenses} defense{stats.defenses === 1 ? '' : 's'} · longest
                reign {stats.longestWeeks} week{stats.longestWeeks === 1 ? '' : 's'}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>In-Ring</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {!ours && <ScoutingRow wrestler={wrestler} />}
            <ScoutedStat wrestler={wrestler} attr="brawling" label="Brawling" />
            <ScoutedStat wrestler={wrestler} attr="technical" label="Technical" />
            <ScoutedStat wrestler={wrestler} attr="aerial" label="Aerial" />
            <ScoutedStat wrestler={wrestler} attr="psychology" label="Psychology" />
            <ScoutedStat wrestler={wrestler} attr="selling" label="Selling" />
            <ScoutedStat wrestler={wrestler} attr="stamina" label="Stamina" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Entertainment</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <ScoutedStat wrestler={wrestler} attr="mic" label="Mic" />
            <ScoutedStat wrestler={wrestler} attr="charisma" label="Charisma" />
            <ScoutedStat wrestler={wrestler} attr="starQuality" label="Star Quality" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Career</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <ScoutedStat wrestler={wrestler} attr="basics" label="Basics" />
            <ScoutedStat wrestler={wrestler} attr="consistency" label="Consistency" />
            <ScoutedStat wrestler={wrestler} attr="safety" label="Safety" />
            <ScoutedStat wrestler={wrestler} attr="toughness" label="Toughness" />
            <ScoutedStat wrestler={wrestler} attr="acting" label="Acting" />
            <ScoutedStat wrestler={wrestler} attr="experience" label="Experience" />
            <ScoutedStat wrestler={wrestler} attr="respect" label="Respect" />
            <p className="pt-1 text-xs text-muted-foreground">
              Potential <ScoutedValue wrestler={wrestler} attr="potential" /> · learns {ageLearningFactor(wrestler.age) >= 1.5 ? 'fast' : ageLearningFactor(wrestler.age) >= 1 ? 'normally' : 'slowly'} from better opponents
            </p>
            <TrainingLine wrestler={wrestler} />
          </CardContent>
        </Card>
        <RelationshipsCard wrestler={wrestler} ours={ours} />
        <RivalriesCard wrestler={wrestler} />
        {contract && !ours && contract.type === 'Exclusive' && <TradeCard wrestler={wrestler} />}
        <Card className="md:col-span-2 lg:col-span-3">
          <CardHeader>
            <CardTitle>Chemistry</CardTitle>
          </CardHeader>
          <CardContent>
            {relations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No known chemistry with anyone on the roster.</p>
            ) : (
              <ul className="divide-y">
                {relations.map((r) => (
                  <li key={r.partnerId} className="flex items-center justify-between py-2 text-sm">
                    <Link to={`/roster/${r.partnerId}`} className="font-medium hover:underline">
                      {nameOf(r.partnerId)}
                    </Link>
                    <span className="flex items-center gap-3">
                      <span className="text-muted-foreground">{r.type === 'TagTeam' ? 'Tag team' : 'Opponent'}</span>
                      <span
                        className={
                          r.modifier > 0
                            ? 'font-semibold text-emerald-400 tabular-nums'
                            : 'font-semibold text-red-400 tabular-nums'
                        }
                      >
                        {r.modifier > 0 ? `+${r.modifier}` : r.modifier}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/roster" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" /> Back to roster
    </Link>
  );
}

function GimmickRow({ wrestler, editable }: { wrestler: Wrestler; editable: boolean }) {
  const changeGimmick = useGameStore((s) => s.changeGimmick);
  const week = useGameStore(selectCurrentWeek);
  const [name, setName] = useState('');
  const { gimmick } = wrestler;
  const stale = week - gimmick.sinceWeek > GIMMICK.staleAfterWeeks;
  return (
    <div className="space-y-1.5 pt-2 text-sm">
      <StatBar label={`Gimmick · ${gimmick.name}`} value={Math.round(gimmick.rating)} delta={0} />
      <p className="text-xs text-muted-foreground">
        Since {gimmick.sinceWeek === 0 ? 'the start' : formatCalendar(gimmick.sinceWeek)}
        {stale ? ' · getting stale' : ''}. It drifts toward the ratings of their segments.
      </p>
      {editable && (
        <div className="flex items-center gap-2">
          <input
            className="h-8 w-44 rounded-md border bg-transparent px-2 text-sm"
            placeholder="New gimmick"
            aria-label="New gimmick"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={name.trim() === ''}
            onClick={() => {
              changeGimmick(wrestler.id, name);
              setName('');
            }}
          >
            Repackage (starts at {GIMMICK.newRating})
          </Button>
        </div>
      )}
    </div>
  );
}

/** Relațiile wrestlerului (familie, prieteni și dușmani, cuplu, mentor) și alegerea unui mentor. */
function RelationshipsCard({ wrestler, ours }: { wrestler: Wrestler; ours: boolean }) {
  const relationships = useGameStore((s) => s.relationships);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const setMentorship = useGameStore((s) => s.setMentorship);
  const [message, setMessage] = useState<string | null>(null);
  const mine = relationsOf(relationships ?? [], wrestler.id);
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const hasMentor = mine.some((r) => r.type === 'Mentor' && r.bId === wrestler.id);
  const mentors = useMemo(() => {
    if (!ours || hasMentor) return [];
    const signed = signedIds(contracts, playerPromotionId);
    return wrestlers.filter((m) => signed.has(m.id) && canMentor(m, wrestler, relationships ?? []) === null);
  }, [ours, hasMentor, contracts, playerPromotionId, wrestlers, wrestler, relationships]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Relationships</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {mine.length === 0 ? (
          <p className="text-muted-foreground">No close friends or enemies.</p>
        ) : (
          <ul className="space-y-1">
            {mine.map((r) => {
              const other = otherOf(r, wrestler.id);
              const v = relationValue(r);
              return (
                <li key={`${r.type}-${r.aId}-${r.bId}`} className="flex items-center justify-between gap-2">
                  <span>
                    <span className={v < 0 ? 'text-red-400' : 'text-emerald-400'}>{relationshipLabel(r, wrestler.id)}</span>{' '}
                    <Link to={`/roster/${other}`} className="hover:underline">
                      {nameOf(other)}
                    </Link>
                  </span>
                  {r.type === 'Mentor' && ours && (
                    <Button size="sm" variant="ghost" onClick={() => setMessage(setMentorship(r.aId, r.bId, false) ?? 'Mentorship ended.')}>
                      End
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {mentors.length > 0 && (
          <select
            aria-label="Mentor"
            value=""
            onChange={(e) => e.target.value && setMessage(setMentorship(e.target.value, wrestler.id, true) ?? 'Mentor assigned.')}
            className="h-8 w-full rounded-lg border bg-background px-2 text-sm"
          >
            <option value="">Assign a mentor…</option>
            {mentors.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.age})
              </option>
            ))}
          </select>
        )}
        {message && <p className="text-xs text-muted-foreground">{message}</p>}
        <p className="text-xs text-muted-foreground">
          Friends and family in the same company lift morale and work well as partners; enemies do the opposite. A mentor teaches a young wrestler every week.
        </p>
      </CardContent>
    </Card>
  );
}

/** Schimb: propune unul dintre wrestlerii tăi exclusivi pentru acest wrestler al altei companii. */
function TradeCard({ wrestler }: { wrestler: Wrestler }) {
  const wrestlers = useGameStore((s) => s.wrestlers);
  const contracts = useGameStore((s) => s.contracts);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const trade = useGameStore((s) => s.tradeWrestlers);
  const [pick, setPick] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const mine = useMemo(
    () =>
      wrestlers
        .filter((w) => contracts.some((c) => c.wrestlerId === w.id && c.promotionId === playerPromotionId && c.type === 'Exclusive'))
        .toSorted((a, b) => tradeValue(b) - tradeValue(a)),
    [wrestlers, contracts, playerPromotionId],
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Trade</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p className="text-muted-foreground">
          Trade value {Math.round(tradeValue(wrestler))}. They take a wrestler worth as much (a little less if they like you).
        </p>
        <select aria-label="Offer in trade" value={pick} onChange={(e) => setPick(e.target.value)} className="h-8 w-full rounded-lg border bg-background px-2 text-sm">
          <option value="">Offer one of yours…</option>
          {mine.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} (value {Math.round(tradeValue(w))})
            </option>
          ))}
        </select>
        <Button
          size="sm"
          disabled={!pick}
          onClick={() => {
            if (!window.confirm('Propose this trade? If they accept, it happens right away.')) return;
            setMessage(trade(pick, wrestler.id) ?? `${wrestler.name} is now yours.`);
          }}
        >
          Propose trade
        </Button>
        {message && <p className="text-xs text-muted-foreground">{message}</p>}
      </CardContent>
    </Card>
  );
}

/** Faza W2: rivalitățile wrestlerului (recunoscute sau pe drum) și dacă pot fi reluate cu nostalgie. */
function RivalriesCard({ wrestler }: { wrestler: Wrestler }) {
  const history = useGameStore((s) => s.history);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const week = useGameStore(selectCurrentWeek);
  const rivals = (history?.rivalries ?? [])
    .filter((r) => (r.aId === wrestler.id || r.bId === wrestler.id) && r.matches > 0)
    .toSorted((a, b) => b.points - a.points)
    .slice(0, 5);
  if (rivals.length === 0) return null;
  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Rivalries</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {rivals.map((r) => {
          const other = r.aId === wrestler.id ? r.bId : r.aId;
          const recognized = isRecognized(r);
          const lastFeud = Math.max(
            r.lastRevivalWeek ?? -Infinity,
            ...(history?.feuds ?? []).filter((f) => f.wrestlerIds.includes(r.aId) && f.wrestlerIds.includes(r.bId)).map((f) => f.endedWeek),
          );
          const since = Number.isFinite(lastFeud) ? lastFeud : r.lastWeek;
          const ready = recognized && week - since >= RIVALRY.revivalGap;
          return (
            <div key={other} className="flex items-center gap-3">
              <Link to={`/roster/${other}`} className="font-medium hover:underline">
                {nameOf(other)}
              </Link>
              <span className="text-xs text-muted-foreground">
                {r.matches} matches, avg {rivalryAverage(r)}, best {r.bestRating} · {Math.round(r.points)} pts
                {recognized ? '' : ` / ${RIVALRY.recognizePoints} to be recognised`}
              </span>
              {recognized && <span className="ml-auto rounded border border-orange-400/50 px-1.5 text-xs text-orange-300">{ready ? 'Ready for a revival' : 'Rivalry'}</span>}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Faza W6: cât știe jucătorul despre un wrestler din afara rosterului și urmărirea lui de către scouti. */
function ScoutingRow({ wrestler }: { wrestler: Wrestler }) {
  const knowledge = useGameStore((s) => selectKnowledge(s, wrestler.id));
  const watched = useGameStore((s) => (s.scoutTargets ?? []).includes(wrestler.id));
  const toggle = useGameStore((s) => s.toggleScoutTarget);
  const [message, setMessage] = useState<string | null>(null);
  if (knowledge >= 100) return null;
  return (
    <div className="space-y-1 rounded-md border border-sky-400/30 p-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="text-sky-300">Scouting report: {knowledge}% known</span>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setMessage(toggle(wrestler.id))}>
          {watched ? 'Stop scouting' : 'Scout'}
        </Button>
      </div>
      <p className="text-muted-foreground">Ranges narrow as your scouts learn more; exact from 90%, potential from 60%.</p>
      {message && <p className="text-amber-300">{message}</p>}
    </div>
  );
}

/** Faza W7: focusul antrenamentului și progresul pe ultimul an (doar pentru wrestlerii jucătorului cu istoric sau focus). */
function TrainingLine({ wrestler }: { wrestler: Wrestler }) {
  const focus = useGameStore((s) => s.devFocus?.[wrestler.id]);
  const gains = useGameStore((s) => s.devGains?.[wrestler.id]);
  if (!focus && !gains?.length) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Training{focus ? `: focus on ${FOCUS_LABELS[focus]}` : ''} · last year {gainsText(gains)}
    </p>
  );
}

/** Banca, timpul liber și cele două gesturi pentru moral (doar wrestlerii din familia jucătorului). */
function MoraleCare({ wrestler }: { wrestler: Wrestler }) {
  const contract = useGameStore((s) => {
    const family = new Set([s.playerPromotionId, ...s.promotions.filter((p) => p.parentId === s.playerPromotionId).map((p) => p.id)]);
    return s.contracts.find((c) => c.wrestlerId === wrestler.id && family.has(c.promotionId));
  });
  const week = useGameStore(selectCurrentWeek);
  const asked = useGameStore((s) => s.releaseRequests?.[wrestler.id] !== undefined);
  const givePerk = useGameStore((s) => s.givePerk);
  const [message, setMessage] = useState<string | null>(null);
  if (!contract) return null;
  const ready = week >= perkReadyWeek(wrestler);
  const off = onTimeOff(wrestler, week);
  const perk = (kind: Perk) => setMessage(givePerk(wrestler.id, kind) ?? (kind === 'bonus' ? 'Bonus paid.' : 'Time off given.'));
  return (
    <div className="space-y-1.5 text-xs">
      <p className="text-muted-foreground">
        {off
          ? `On time off until ${formatCalendar(wrestler.timeOffUntil ?? week)}`
          : `${wrestler.benchedWeeks ?? 0} week${wrestler.benchedWeeks === 1 ? '' : 's'} without being used`}
        {asked && <span className="text-red-400"> · asked to be released</span>}
        {!ready && ` · next bonus or time off from ${formatCalendar(perkReadyWeek(wrestler))}`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!ready} onClick={() => perk('bonus')}>
          Bonus {formatMoney(bonusCost(contract))}
        </Button>
        <Button size="sm" variant="outline" disabled={!ready} onClick={() => perk('timeOff')}>
          {RELEASE.timeOffWeeks} weeks off
        </Button>
      </div>
      {message && <p className="text-muted-foreground">{message}</p>}
    </div>
  );
}
