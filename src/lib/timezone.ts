export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

/**
 * Formats a Date into YYYY-MM-DD in the user's configured IANA timezone.
 */
export function getLocalDateString(date: Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Returns local hour (0-23) and minute (0-59) in the user's timezone.
 */
export function getLocalTimeParts(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE
): { hour: number; minute: number; hhmm: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return {
      hour,
      minute,
      hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  } catch {
    return { hour: date.getHours(), minute: date.getMinutes(), hhmm: '08:00' };
  }
}

/**
 * Returns day of week (0=Sunday..6=Saturday) for a YYYY-MM-DD string.
 */
export function getWeekdayFromDateString(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Adds or subtracts N calendar days from a YYYY-MM-DD string safely across midnight boundaries.
 */
export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Computes day difference (b - a) between two YYYY-MM-DD strings.
 */
export function diffDays(dateA: string, dateB: string): number {
  const [ya, ma, da] = dateA.split('-').map(Number);
  const [yb, mb, db] = dateB.split('-').map(Number);
  const msA = Date.UTC(ya, ma - 1, da);
  const msB = Date.UTC(yb, mb - 1, db);
  return Math.round((msB - msA) / 86400000);
}

/**
 * Parses HH:mm to total minutes since midnight.
 */
export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function getTimeOfDayGreeting(hour: number, name: string): {
  greeting: string;
  tagline: string;
  slot: 'morning' | 'afternoon' | 'evening' | 'night';
} {
  const safeName = name.trim() || 'Warrior';
  if (hour >= 4 && hour < 12) {
    return {
      greeting: `Good morning, ${safeName}.`,
      tagline: 'Your future starts today. Win the first hour.',
      slot: 'morning',
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      greeting: `Good afternoon, ${safeName}.`,
      tagline: 'Stay locked in. Small actions compound quietly.',
      slot: 'afternoon',
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      greeting: `Good evening, ${safeName}.`,
      tagline: 'Finish strong. Protect the promise you made yourself.',
      slot: 'evening',
    };
  }
  return {
    greeting: `Wind down strong, ${safeName}.`,
    tagline: 'Rest is fuel for tomorrow’s discipline.',
    slot: 'night',
  };
}

export function formatReadableDate(date: Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toDateString();
  }
}
