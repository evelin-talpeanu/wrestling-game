import { CalendarDays } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PPV, SCHEDULE, SHOW_TYPE_RULES } from '@/engine/balance';
import { formatCalendar, MAX_TV_DAYS, nextPpvWeek, WEEKDAYS } from '@/engine/calendar';
import { selectCurrentWeek, selectSchedule, useGameStore } from '@/store/gameStore';
import type { ShowSchedule } from '@/types/game';
import type { Weekday } from '@/types/progression';

const EVERY = Array.from(
  { length: SCHEDULE.maxPpvEveryWeeks - SCHEDULE.minPpvEveryWeeks + 1 },
  (_, i) => SCHEDULE.minPpvEveryWeeks + i,
);

function isWeekday(v: unknown): v is Weekday {
  return typeof v === 'string' && (WEEKDAYS as readonly string[]).includes(v);
}

/** Programul de show-uri al jucătorului (Faza 14): ziua TV, PPV-ul și house show-urile. */
export function ScheduleCard() {
  const schedule = useGameStore(selectSchedule);
  const week = useGameStore(selectCurrentWeek);
  const setSchedule = useGameStore((s) => s.setSchedule);
  const update = (patch: Partial<ShowSchedule>) => setSchedule({ ...schedule, ...patch });
  const nextPpv = nextPpvWeek(schedule, week);

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2 font-medium">
          <CalendarDays className="size-4" /> Schedule
          <span className="text-sm font-normal text-muted-foreground">
            · next PPV {nextPpv === week ? 'this week' : formatCalendar(nextPpv)}
          </span>
        </div>
        <div className="flex flex-wrap items-end gap-4 text-sm">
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
                      update({ tvDays: on ? schedule.tvDays.filter((x) => x !== d) : WEEKDAYS.filter((x) => x === d || schedule.tvDays.includes(x)) })
                    }
                    className={`rounded-md border px-2 py-1 text-xs disabled:opacity-40 ${on ? 'border-primary bg-primary text-primary-foreground' : ''}`}
                  >
                    {d.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
          <DayPick label="PPV day" value={schedule.ppvDay} onChange={(ppvDay) => update({ ppvDay })} />
          <div className="space-y-1.5">
            <div className="font-medium">PPV every</div>
            <Select
              value={String(schedule.ppvEveryWeeks)}
              onValueChange={(v) => typeof v === 'string' && update({ ppvEveryWeeks: Number(v) })}
            >
              <SelectTrigger className="w-32" aria-label="PPV every">
                <SelectValue>{(v: string | null) => `${v ?? schedule.ppvEveryWeeks} weeks`}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {EVERY.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} weeks
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 pb-2">
            <input
              type="checkbox"
              checked={schedule.houseShows}
              onChange={(e) => update({ houseShows: e.target.checked })}
            />
            Weekly house show
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Each TV day is its own show to book. In a PPV week the PPV is added on its day (on a TV day it takes that show's place): ×{SHOW_TYPE_RULES.PPV.revenue} revenue, a hotter crowd (+
          {SHOW_TYPE_RULES.PPV.crowdBonus} heat), +{PPV.titleBonus} for title matches and +{PPV.blowOffBonus} for a
          storyline blow-off at Climax. A house show runs by itself at the end of the week with rested wrestlers: ×
          {SHOW_TYPE_RULES.House.revenue} revenue and no change to popularity, momentum or prestige, but it tires the
          roster. Wrestlers only rest when a week ends, so with several shows a week rotate the card to keep them fresh.
        </p>
      </CardContent>
    </Card>
  );
}

function DayPick({ label, value, onChange }: { label: string; value: Weekday; onChange: (day: Weekday) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="font-medium">{label}</div>
      <Select value={value} onValueChange={(v) => isWeekday(v) && onChange(v)}>
        <SelectTrigger className="w-36" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {WEEKDAYS.map((d) => (
            <SelectItem key={d} value={d}>
              {d}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
