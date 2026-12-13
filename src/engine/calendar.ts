import type { CalendarDate } from '@/types/progression';

export const WEEKS_PER_YEAR = 52;

/** Transformă numărul absolut al săptămânii (1, 2, 3, ...) în { year, week }. */
export function toCalendar(absoluteWeek: number): CalendarDate {
  const index = Math.max(0, absoluteWeek - 1);
  return {
    year: Math.floor(index / WEEKS_PER_YEAR) + 1,
    week: (index % WEEKS_PER_YEAR) + 1,
  };
}

export function formatCalendar(absoluteWeek: number): string {
  const { year, week } = toCalendar(absoluteWeek);
  return `Week ${week}, Year ${year}`;
}
