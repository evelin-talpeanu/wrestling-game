import { CalendarDays, Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PPV, SHOW_TYPE_RULES } from '@/engine/balance';
import { dayOfDate, formatDate, isoOfDay, MAX_TV_DAYS, upcomingPpvs, WEEKDAYS } from '@/engine/calendar';
import { selectSchedule, useGameStore } from '@/store/gameStore';
import type { ShowSchedule } from '@/types/game';

/** Programul de show-uri al jucătorului (Faza 14): zilele TV, PPV-urile pe date alese și house show-urile. */
export function ScheduleCard() {
  const schedule = useGameStore(selectSchedule);
  const day = useGameStore((s) => s.currentDay);
  const setSchedule = useGameStore((s) => s.setSchedule);
  const addPpv = useGameStore((s) => s.addPpv);
  const removePpv = useGameStore((s) => s.removePpv);
  const update = (patch: Partial<ShowSchedule>) => setSchedule({ ...schedule, ...patch });
  const upcoming = useMemo(() => upcomingPpvs(schedule, day), [schedule, day]);

  const today = isoOfDay(day);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleAdd() {
    const result = addPpv(name, date);
    setError(result);
    if (!result) {
      setName('');
      setDate('');
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2 font-medium">
          <CalendarDays className="size-4" /> Schedule
        </div>
        <div className="flex flex-wrap items-end gap-6 text-sm">
          <div className="space-y-1.5">
            <div className="font-medium">TV days (up to {MAX_TV_DAYS})</div>
            <div className="flex flex-wrap gap-1">
              {WEEKDAYS.map((d) => {
                const on = schedule.tvDays.includes(d);
                const blocked = !on && schedule.tvDays.length >= MAX_TV_DAYS;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    disabled={blocked || (on && schedule.tvDays.length === 1)}
                    onClick={() =>
                      update({
                        tvDays: on
                          ? schedule.tvDays.filter((x) => x !== d)
                          : WEEKDAYS.filter((x) => x === d || schedule.tvDays.includes(x)),
                      })
                    }
                    className={`rounded-md border px-2 py-1 text-xs disabled:opacity-40 ${on ? 'border-primary bg-primary text-primary-foreground' : ''}`}
                  >
                    {d.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center gap-2 pb-1">
            <input
              type="checkbox"
              checked={schedule.houseShows}
              onChange={(e) => update({ houseShows: e.target.checked })}
            />
            Weekly house show
          </label>
        </div>

        <div className="space-y-2 text-sm">
          <div className="font-medium">Pay-per-views</div>
          {upcoming.length === 0 ? (
            <p className="text-muted-foreground">No PPV scheduled.</p>
          ) : (
            <ul className="space-y-1">
              {upcoming.map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  <span className="font-medium">{e.name}</span>
                  <span className="text-muted-foreground">· {formatDate(dayOfDate(e.date))}</span>
                  <Button variant="ghost" size="icon-sm" aria-label={`Cancel ${e.name}`} onClick={() => removePpv(e.id)}>
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="w-56"
              placeholder="PPV name"
              aria-label="PPV name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              className="w-44"
              type="date"
              aria-label="PPV date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <Button variant="outline" onClick={handleAdd}>
              <Plus /> Add PPV
            </Button>
          </div>
          {error && <p className="text-red-400">{error}</p>}
        </div>

        <p className="text-xs text-muted-foreground">
          Each TV day is its own show to book. A PPV runs on the date you pick (on a TV day it takes that show's
          place): ×{SHOW_TYPE_RULES.PPV.revenue} revenue, a hotter crowd (+{SHOW_TYPE_RULES.PPV.crowdBonus} heat), +
          {PPV.titleBonus} for title matches and +{PPV.blowOffBonus} for a storyline blow-off at Climax. A house show
          runs by itself at the end of the week with rested wrestlers: ×{SHOW_TYPE_RULES.House.revenue} revenue and no
          change to popularity, momentum or prestige, but it tires the roster. Wrestlers only rest when a week ends, so
          with several shows a week rotate the card to keep them fresh.
        </p>
      </CardContent>
    </Card>
  );
}
