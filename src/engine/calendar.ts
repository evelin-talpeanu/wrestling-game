import type { PpvEvent, Promotion, ShowSchedule, ShowType } from '@/types/game';
import type { Weekday } from '@/types/progression';

export const WEEKS_PER_YEAR = 52;
export const DAYS_PER_WEEK = 7;

/** Ziua 1 din joc este o luni (1 ianuarie 1990). */
export const WEEKDAYS: readonly Weekday[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** Programul implicit: TV vinerea, fără PPV-uri programate, fără house shows. */
export const DEFAULT_SCHEDULE: ShowSchedule = { tvDays: ['Friday'], houseShows: false };

/** Cele mai multe show-uri TV pe săptămână. */
export const MAX_TV_DAYS = 3;

/** Programul unei promoții (cel salvat sau cel implicit). */
export function scheduleOf(promotion: Pick<Promotion, 'schedule'> | undefined): ShowSchedule {
  return promotion?.schedule ?? DEFAULT_SCHEDULE;
}

export interface ShowSlot {
  day: Weekday;
  type: Exclude<ShowType, 'House'>;
  /** Doar la PPV: evenimentul programat. */
  ppv?: PpvEvent;
}

/** PPV-urile programate în săptămâna dată, în ordinea datelor. */
export function ppvsOfWeek(schedule: ShowSchedule, absoluteWeek: number): PpvEvent[] {
  return (schedule.ppvs ?? [])
    .filter((e) => weekOfDay(dayOfDate(e.date)) === absoluteWeek)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Show-urile principale dintr-o săptămână, în ordinea zilelor (un PPV ține locul TV-ului din aceeași zi). */
export function showsOfWeek(schedule: ShowSchedule, absoluteWeek: number): ShowSlot[] {
  const ppvs = ppvsOfWeek(schedule, absoluteWeek);
  return WEEKDAYS.flatMap((day): ShowSlot[] => {
    const ppv = ppvs.find((e) => weekdayOf(dayOfDate(e.date)) === day);
    if (ppv) return [{ day, type: 'PPV', ppv }];
    return schedule.tvDays.includes(day) ? [{ day, type: 'TV' }] : [];
  });
}

/** Show-ul programat într-o zi absolută, dacă există. */
export function showSlotOn(schedule: ShowSchedule, absoluteDay: number): ShowSlot | undefined {
  const day = weekdayOf(absoluteDay);
  return showsOfWeek(schedule, weekOfDay(absoluteDay)).find((slot) => slot.day === day);
}

/** PPV-urile de azi încolo, în ordinea datelor. */
export function upcomingPpvs(schedule: ShowSchedule, absoluteDay: number): PpvEvent[] {
  return (schedule.ppvs ?? [])
    .filter((e) => dayOfDate(e.date) >= absoluteDay)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Săptămâna conține ultima duminică a unei luni (PPV-ul lunar al promoțiilor AI). */
export function hasMonthEndSunday(absoluteWeek: number): boolean {
  const sunday = firstDayOfWeek(absoluteWeek) + DAYS_PER_WEEK - 1;
  return dateOfDay(sunday + DAYS_PER_WEEK).month !== dateOfDay(sunday).month;
}

/** Tipul show-ului AI dintr-o săptămână (AI-ul are un singur show): PPV dacă are unul programat sau e ultima săptămână din lună. */
export function showTypeOfWeek(schedule: ShowSchedule, absoluteWeek: number): Exclude<ShowType, 'House'> {
  return ppvsOfWeek(schedule, absoluteWeek).length > 0 || hasMonthEndSunday(absoluteWeek) ? 'PPV' : 'TV';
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

// ---- Calendarul real ----
// Ziua absolută 1 este luni, 1 ianuarie 1990 (UTC); orice dată de după se poate folosi ca start de joc.
const EPOCH_UTC = Date.UTC(1990, 0, 1);
const MS_PER_DAY = 86_400_000;
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export interface RealDate {
  year: number;
  month: number; // 1-12
  day: number;
}

/** Data reală a unei zile absolute. */
export function dateOfDay(absoluteDay: number): RealDate {
  const d = new Date(EPOCH_UTC + (absoluteDay - 1) * MS_PER_DAY);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** `YYYY-MM-DD` valid (și de la 1 ianuarie 1990 încolo), altfel `undefined`. */
export function parseIsoDate(iso: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(y, mo - 1, d);
  const back = new Date(utc);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return undefined;
  const day = Math.round((utc - EPOCH_UTC) / MS_PER_DAY) + 1;
  return day >= 1 ? day : undefined;
}

/** Ziua absolută a unei date `YYYY-MM-DD` (o dată invalidă dă ziua 1). */
export function dayOfDate(iso: string): number {
  return parseIsoDate(iso) ?? 1;
}

/** Data `YYYY-MM-DD` a unei zile absolute. */
export function isoOfDay(absoluteDay: number): string {
  const { year, month, day } = dateOfDay(absoluteDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** „14 December 2026”. */
export function formatDay(absoluteDay: number): string {
  const { year, month, day } = dateOfDay(absoluteDay);
  return `${day} ${MONTHS[month - 1] ?? ''} ${year}`;
}

/** „14 Dec 2026”. */
export function formatShortDay(absoluteDay: number): string {
  const { year, month, day } = dateOfDay(absoluteDay);
  return `${day} ${(MONTHS[month - 1] ?? '').slice(0, 3)} ${year}`;
}

/** O săptămână absolută, după lunea ei: „week of 14 Dec 2026”. */
export function formatCalendar(absoluteWeek: number): string {
  return `week of ${formatShortDay(firstDayOfWeek(absoluteWeek))}`;
}

/** „Monday, 14 December 2026”. */
export function formatDate(absoluteDay: number): string {
  return `${weekdayOf(absoluteDay)}, ${formatDay(absoluteDay)}`;
}