import { describe, expect, it } from 'vitest';
import { formatCalendar, toCalendar } from '../calendar';

describe('calendar', () => {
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
