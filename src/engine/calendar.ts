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

/** Ziua din săptămână în care promoția jucătorului își rulează show-ul. */
export const SHOW_DAY: Weekday = 'Friday';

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

export function isShowDay(absoluteDay: number): boolean {
  return weekdayOf(absoluteDay) === SHOW_DAY;
}

/** Câte zile mai sunt până la următoarea zi de show (0 = azi). */
export function daysUntilShowDay(absoluteDay: number): number {
  const today = WEEKDAYS.indexOf(weekdayOf(absoluteDay));
  const show = WEEKDAYS.indexOf(SHOW_DAY);
  return (show - today + DAYS_PER_WEEK) % DAYS_PER_WEEK;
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
