import { describe, expect, it } from 'vitest';
import {
  nextShow,
  firstDayOfWeek,
  formatCalendar,
  formatDate,
  isLastDayOfWeek,
  isShowDay,
  dayOfDate,
  hasMonthEndSunday,
  isoOfDay,
  parseIsoDate,
  weekdayOf,
  weekOfDay,
} from '../calendar';

describe('real calendar', () => {
  it('day 1 is Monday 1 January 1990; dates map both ways', () => {
    expect(dayOfDate('1990-01-01')).toBe(1);
    expect(isoOfDay(dayOfDate('2026-12-14'))).toBe('2026-12-14');
    expect(weekdayOf(dayOfDate('2026-12-14'))).toBe('Monday');
    expect(weekdayOf(dayOfDate('2020-06-01'))).toBe('Monday');
    expect(weekdayOf(dayOfDate('2026-12-01'))).toBe('Tuesday');
    expect(isoOfDay(dayOfDate('2024-02-28') + 1)).toBe('2024-02-29'); // an bisect
  });

  it('rejects invalid dates and dates before 1990', () => {
    expect(parseIsoDate('2026-02-30')).toBeUndefined();
    expect(parseIsoDate('14.12.2026')).toBeUndefined();
    expect(parseIsoDate('1989-12-31')).toBeUndefined();
  });

  it('formats real dates and weeks', () => {
    expect(formatDate(dayOfDate('2026-12-14'))).toBe('Monday, 14 December 2026');
    expect(formatCalendar(weekOfDay(dayOfDate('2026-12-17')))).toBe('week of 14 Dec 2026');
  });

  it('knows the weeks that hold the last Sunday of a month', () => {
    expect(hasMonthEndSunday(weekOfDay(dayOfDate('2026-12-27')))).toBe(true);
    expect(hasMonthEndSunday(weekOfDay(dayOfDate('2026-12-20')))).toBe(false);
  });
});
describe('days', () => {
  it('day 1 is Monday of week 1; day 7 is Sunday; day 8 starts week 2', () => {
    expect(weekdayOf(1)).toBe('Monday');
    expect(weekdayOf(7)).toBe('Sunday');
    expect(weekdayOf(8)).toBe('Monday');
    expect(weekOfDay(1)).toBe(1);
    expect(weekOfDay(7)).toBe(1);
    expect(weekOfDay(8)).toBe(2);
  });

  it('firstDayOfWeek is the inverse of weekOfDay for Mondays', () => {
    expect(firstDayOfWeek(1)).toBe(1);
    expect(firstDayOfWeek(7)).toBe(43);
    expect(weekOfDay(firstDayOfWeek(7))).toBe(7);
  });

  it('knows the last day of the week and the show day (Friday)', () => {
    expect(isLastDayOfWeek(7)).toBe(true);
    expect(isLastDayOfWeek(6)).toBe(false);
    expect(isShowDay(5)).toBe(true);
    expect(isShowDay(4)).toBe(false);
  });

  it('finds the next scheduled show from today', () => {
    expect(nextShow(1)).toEqual({ day: 'Friday', type: 'TV', daysLeft: 4 }); // Monday → Friday
    expect(nextShow(5)?.daysLeft).toBe(0); // Friday
    expect(nextShow(6)).toEqual({ day: 'Friday', type: 'TV', daysLeft: 6 }); // Saturday → next Friday
  });
});
