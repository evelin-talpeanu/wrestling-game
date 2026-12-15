import { Lightbulb, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { nextShow } from '@/engine/calendar';
import { bestIn } from '@/engine/staffEngine';
import { assistantSuggestions, type Suggestion, visibleSuggestions } from '@/engine/suggestionEngine';
import { selectCurrentWeek, selectSchedule, selectStartWeek, useGameStore } from '@/store/gameStore';

/** Faza W3: sugestiile asistentului (Booker și rezultatele show-ului). Doar sugestii: le aplici, le ascunzi sau le ignori. */
export function AssistantPanel() {
  const navigate = useNavigate();
  const location = useLocation();
  const week = useGameStore(selectCurrentWeek);
  const startWeek = useGameStore(selectStartWeek);
  const day = useGameStore((s) => s.currentDay);
  const schedule = useGameStore(selectSchedule);
  const playerPromotionId = useGameStore((s) => s.playerPromotionId);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const allContracts = useGameStore((s) => s.contracts);
  const allTitles = useGameStore((s) => s.titles);
  const feuds = useGameStore((s) => s.feuds);
  const showHistory = useGameStore((s) => s.showHistory);
  const history = useGameStore((s) => s.history);
  const card = useGameStore((s) => s.booking.segments);
  const staff = useGameStore((s) => s.staff);
  const hidden = useGameStore((s) => s.hiddenSuggestions);
  const hide = useGameStore((s) => s.hideSuggestion);
  const addMatch = useGameStore((s) => s.addSuggestedMatch);
  const startFeud = useGameStore((s) => s.startFeud);
  const [message, setMessage] = useState<string | null>(null);

  const booker = bestIn(staff ?? [], playerPromotionId, 'Booker');
  const suggestions = useMemo(() => {
    const next = nextShow(day, schedule);
    const contracts = allContracts.filter((c) => c.promotionId === playerPromotionId);
    const signed = new Set(contracts.map((c) => c.wrestlerId));
    return assistantSuggestions({
      week,
      startWeek,
      playerPromotionId,
      wrestlers: wrestlers.filter((w) => signed.has(w.id)),
      contracts,
      titles: allTitles.filter((t) => t.promotionId === playerPromotionId),
      feuds,
      shows: showHistory.filter((s) => s.promotionId === playerPromotionId && s.type !== 'House'),
      ...(history ? { history } : {}),
      card,
      ...(next ? { nextShow: { daysLeft: next.daysLeft, isPpv: next.type === 'PPV', ...(next.ppv ? { name: next.ppv.name } : {}) } } : {}),
      ...(booker ? { bookerSkill: booker.skill } : {}),
    });
  }, [day, schedule, allContracts, playerPromotionId, week, startWeek, wrestlers, allTitles, feuds, showHistory, history, card, booker]);
  const shown = visibleSuggestions(suggestions, hidden, week);

  const apply = (s: Suggestion) => {
    const a = s.action;
    if (!a) return;
    if (a.type === 'open') navigate(a.path);
    else if (a.type === 'bookMatch') {
      addMatch(a.wrestlerIds, a.titleId);
      setMessage('Added to the card: pick the winner in the Booker.');
      if (!location.pathname.startsWith('/booker')) navigate('/booker');
    } else {
      const errors = startFeud(a.wrestlerIds);
      setMessage(errors.length > 0 ? errors.join(' ') : 'The rivalry is back: see the Feuds page.');
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lightbulb className="size-4 text-amber-300" /> Assistant
          <span className="text-xs font-normal text-muted-foreground">
            {booker ? `${booker.name} keeps an eye on everything` : 'Without an assistant booker you only get the basic warnings'}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {shown.length === 0 ? (
          <p className="text-muted-foreground">Nothing to flag right now.</p>
        ) : (
          shown.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">{s.text}</span>
              {s.action && (
                <Button size="sm" variant="outline" onClick={() => apply(s)}>
                  {s.actionLabel ?? 'Do it'}
                </Button>
              )}
              <Button size="sm" variant="ghost" aria-label="Hide suggestion" title="Hide for a few weeks" onClick={() => hide(s.id)}>
                <X />
              </Button>
            </div>
          ))
        )}
        {message && <p className="text-xs text-muted-foreground">{message}</p>}
      </CardContent>
    </Card>
  );
}
