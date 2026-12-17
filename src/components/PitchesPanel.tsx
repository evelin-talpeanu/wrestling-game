import { MessageSquareQuote } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCalendar } from '@/engine/calendar';
import { pitchText, trustLabel, trustOf } from '@/engine/pitchEngine';
import type { Pitch } from '@/types/pitch';
import { selectCurrentWeek, useGameStore } from '@/store/gameStore';

const STATUS_TEXT: Record<Pitch['status'], string> = {
  Open: 'Waiting for you',
  Accepted: 'Promised',
  Done: 'Delivered',
  Flopped: 'Delivered, but it flopped',
  Declined: 'Declined',
  Expired: 'Ignored',
  Broken: 'Broken promise',
};

/** Faza W5: propunerile wrestlerilor (Booker). Acceptă, refuză, urmărește promisiunile. */
export function PitchesPanel() {
  const pitches = useGameStore((s) => s.pitches);
  const trust = useGameStore((s) => s.trust);
  const wrestlers = useGameStore((s) => s.wrestlers);
  const titles = useGameStore((s) => s.titles);
  const week = useGameStore(selectCurrentWeek);
  const answer = useGameStore((s) => s.answerPitch);
  const [message, setMessage] = useState<string | null>(null);

  const nameOf = (id: string) => wrestlers.find((w) => w.id === id)?.name ?? id;
  const titleName = (id: string) => titles.find((t) => t.id === id)?.name ?? 'title';
  const live = (pitches ?? []).filter((p) => p.status === 'Open' || p.status === 'Accepted');
  const recent = (pitches ?? []).filter((p) => p.status !== 'Open' && p.status !== 'Accepted').slice(-3).toReversed();
  if (live.length === 0 && recent.length === 0) return null;

  const reply = (p: Pitch, accept: boolean) => {
    const errors = answer(p.id, accept);
    setMessage(
      errors.length > 0
        ? errors.join(' ')
        : accept
          ? p.kind === 'Feud'
            ? 'The storyline has started. Put them on a show within 4 weeks.'
            : 'Added to the card. Deliver it within 4 weeks.'
          : `${nameOf(p.wrestlerId)} is disappointed.`,
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquareQuote className="size-4 text-violet-300" /> Pitches from the locker room
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {live.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1">
              {pitchText(p, nameOf, titleName)}
              <span className="block text-xs text-muted-foreground">
                <Link to={`/roster/${p.wrestlerId}`} className="hover:underline">
                  Trust {trustOf(trust, p.wrestlerId)} · {trustLabel(trustOf(trust, p.wrestlerId))}
                </Link>
                {p.status === 'Open'
                  ? ` · answer by the end of the ${p.expiresWeek === week ? 'week' : formatCalendar(p.expiresWeek)}`
                  : ` · promised: deliver by the end of the ${formatCalendar(p.dueWeek ?? week)} (a 60+ segment builds trust)`}
              </span>
            </span>
            {p.status === 'Open' ? (
              <>
                <Button size="sm" variant="outline" onClick={() => reply(p, true)}>
                  Accept
                </Button>
                <Button size="sm" variant="ghost" onClick={() => reply(p, false)}>
                  Decline
                </Button>
              </>
            ) : (
              <span className="rounded border border-violet-400/50 px-1.5 text-xs text-violet-300">Promised</span>
            )}
          </div>
        ))}
        {recent.length > 0 && (
          <div className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
            {recent.map((p) => (
              <p key={p.id}>
                {pitchText(p, nameOf, titleName)} <span className={p.status === 'Done' ? 'text-emerald-300' : 'text-amber-300'}>{STATUS_TEXT[p.status]}</span>
                {p.rating !== undefined ? ` (${p.rating})` : ''}
              </p>
            ))}
          </div>
        )}
        {message && <p className="text-xs text-muted-foreground">{message}</p>}
      </CardContent>
    </Card>
  );
}
