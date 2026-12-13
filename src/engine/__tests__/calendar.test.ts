import { describe, expect, it } from 'vitest';
import {
  nextShow,
  firstDayOfWeek,
  formatCalendar,
  formatDate,
  isLastDayOfWeek,
  isShowDay,
  toCalendar,
  weekdayOf,
  weekOfDay,
} from '../calendar';

describe('weeks', () => {
  it('maps absolute weeks to week-of-year and year (52 weeks per year)', () => {
    expect(toCalendar(1)).toEqual({ year: 1, week: 1 });
    expect(toCalendar(52)).toEqual({ year: 1, week: 52 });
    expect(toCalendar(53)).toEqual({ year: 2, week: 1 });
    expect(toCalendar(105)).toEqual({ year: 3, week: 1 });
  });

  it('formats as "Week N, Year Y"', () => {
    expect(formatCalendar(54)).toBe('Week 2, Year 2');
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
    expect(nextShow(26)).toEqual({ day: 'Friday', type: 'TV', daysLeft: 0 }); // Friday of week 4
    expect(nextShow(27)).toEqual({ day: 'Sunday', type: 'PPV', daysLeft: 1 }); // week 4 adds a Sunday PPV
  });

  it('formats a full date, rolling into year 2 after 364 days', () => {
    expect(formatDate(5)).toBe('Friday, Week 1, Year 1');
    expect(formatDate(364)).toBe('Sunday, Week 52, Year 1');
    expect(formatDate(365)).toBe('Monday, Week 1, Year 2');
  });
});
