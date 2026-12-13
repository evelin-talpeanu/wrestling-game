import type { Promotion, ShowSchedule, ShowType } from '@/types/game';
import type { CalendarDate, Weekday } from '@/types/progression';

export const WEEKS_PER_YEAR = 52;
export const DAYS_PER_WEEK = 7;

/** Ziua 1 din joc este o luni. */
export const WEEKDAYS: readonly Weekday[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** Programul implicit (Faza 14): TV vinerea, PPV duminica la fiecare 4 săptămâni, fără house shows. */
export const DEFAULT_SCHEDULE: ShowSchedule = { tvDays: ['Friday'], ppvDay: 'Sunday', ppvEveryWeeks: 4, houseShows: false };

/** Cele mai multe show-uri TV pe săptămână. */
export const MAX_TV_DAYS = 3;

/** Programul unei promoții (cel salvat sau cel implicit). */
export function scheduleOf(promotion: Pick<Promotion, 'schedule'> | undefined): ShowSchedule {
  return promotion?.schedule ?? DEFAULT_SCHEDULE;
}

/** Săptămâna are PPV (la fiecare `ppvEveryWeeks` săptămâni). */
export function isPpvWeek(schedule: ShowSchedule, absoluteWeek: number): boolean {
  return absoluteWeek % schedule.ppvEveryWeeks === 0;
}

/** Tipul show-ului AI dintr-o săptămână (AI-ul are un singur show): PPV în săptămânile de PPV, altfel TV. */
export function showTypeOfWeek(schedule: ShowSchedule, absoluteWeek: number): Exclude<ShowType, 'House'> {
  return isPpvWeek(schedule, absoluteWeek) ? 'PPV' : 'TV';
}

export interface ShowSlot {
  day: Weekday;
  type: Exclude<ShowType, 'House'>;
}

/** Show-urile principale dintr-o săptămână, în ordinea zilelor (PPV-ul ține locul TV-ului din aceeași zi). */
export function showsOfWeek(schedule: ShowSchedule, absoluteWeek: number): ShowSlot[] {
  const ppv = isPpvWeek(schedule, absoluteWeek);
  return WEEKDAYS.flatMap((day): ShowSlot[] => {
    if (ppv && day === schedule.ppvDay) return [{ day, type: 'PPV' }];
    return schedule.tvDays.includes(day) ? [{ day, type: 'TV' }] : [];
  });
}

/** Show-ul programat într-o zi absolută, dacă există. */
export function showSlotOn(schedule: ShowSchedule, absoluteDay: number): ShowSlot | undefined {
  const day = weekdayOf(absoluteDay);
  return showsOfWeek(schedule, weekOfDay(absoluteDay)).find((slot) => slot.day === day);
}

/** Prima săptămână cu PPV de la `absoluteWeek` încolo (inclusiv). */
export function nextPpvWeek(schedule: ShowSchedule, absoluteWeek: number): number {
  const every = schedule.ppvEveryWeeks;
  return Math.ceil(Math.max(1, absoluteWeek) / every) * every;
}

/** Numărul absolut al săptămânii (1, 2, 3, ...) pentru o zi absolută (1, 2, 3, ...). */
export function weekOfDay(absoluteDay: number): number {
  return Math.floor((Math.max(1, absoluteDay) - 1) / DAYS_PER_WEEK) + 1;
}

export function weekdayOf(absoluteDay: number): Weekday {
  const index = (Math.max(1, absoluteDay) - 1) % DAYS_PER_WEEK;
  return WEEKDAYS[index] ?? 'Monday';
}

/** Prima zi (luni) a unei săptămâni absolute. */
export function firstDayOfWeek(absoluteWeek: number): number {
  return (Math.max(1, absoluteWeek) - 1) * DAYS_PER_WEEK + 1;
}

export function isLastDayOfWeek(absoluteDay: number): boolean {
  return weekdayOf(absoluteDay) === WEEKDAYS[DAYS_PER_WEEK - 1];
}

export function isShowDay(absoluteDay: number, schedule: ShowSchedule = DEFAULT_SCHEDULE): boolean {
  return showSlotOn(schedule, absoluteDay) !== undefined;
}

/** Următorul show programat începând de azi (inclusiv), cel mult o săptămână înainte; `daysLeft` 0 = azi. */
export function nextShow(
  absoluteDay: number,
  schedule: ShowSchedule = DEFAULT_SCHEDULE,
): (ShowSlot & { daysLeft: number }) | undefined {
  for (let daysLeft = 0; daysLeft < DAYS_PER_WEEK; daysLeft++) {
    const slot = showSlotOn(schedule, absoluteDay + daysLeft);
    if (slot) return { ...slot, daysLeft };
  }
  return undefined;
}

/** Transformă numărul absolut al săptămânii în { year, week }. */
export function toCalendar(absoluteWeek: number): CalendarDate {
  const index = Math.max(0, absoluteWeek - 1);
  return {
    year: Math.floor(index / WEEKS_PER_YEAR) + 1,
    week: (index % WEEKS_PER_YEAR) + 1,
  };
}

/** „Week N, Year Y” pentru o săptămână absolută. */
export function formatCalendar(absoluteWeek: number): string {
  const { year, week } = toCalendar(absoluteWeek);
  return `Week ${week}, Year ${year}`;
}

/** „Friday, Week N, Year Y” pentru o zi absolută. */
export function formatDate(absoluteDay: number): string {
  return `${weekdayOf(absoluteDay)}, ${formatCalendar(weekOfDay(absoluteDay))}`;
}
