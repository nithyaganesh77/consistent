import type { Habit, HabitLog, ComebackLog } from '@/types/domain';
import { getWeekdayFromDateString, shiftDateString } from '@/lib/timezone';

/**
 * Determines whether a habit is scheduled/eligible on a given YYYY-MM-DD local date.
 * Excludes archived habits (after archival date) and planned rest days.
 */
export function isHabitEligibleOnDate(habit: Habit, dateStr: string): boolean {
  const createdDate = habit.createdAt.slice(0, 10);
  if (dateStr < createdDate) return false;
  if (habit.archivedAt && dateStr > habit.archivedAt.slice(0, 10)) return false;

  // Check historical schedule version if present
  const activeVersion = [...(habit.scheduleVersions || [])]
    .reverse()
    .find((v) => v.validFrom <= dateStr && (!v.validUntil || dateStr <= v.validUntil));

  const freq = activeVersion?.frequencyType ?? habit.frequencyType;
  const weekdays = activeVersion?.weekdays ?? habit.weekdays;
  const restDays = activeVersion?.plannedRestDays ?? habit.plannedRestDays;

  const dow = getWeekdayFromDateString(dateStr);
  if (restDays.includes(dow)) return false;

  if (freq === 'daily') return true;
  if (freq === 'weekdays') return weekdays.includes(dow);
  if (freq === 'once') return dateStr === createdDate;
  if (freq === 'weekly_target') return true;
  return true;
}

export function isLogCompleted(log?: HabitLog): boolean {
  return log?.status === 'completed' || log?.status === 'minimum_completed';
}

export interface DaySummary {
  date: string;
  eligibleCount: number;
  fullCompletedCount: number;
  minimumCompletedCount: number;
  totalCompletedCount: number;
  plannedRestCount: number;
  completionPercent: number;
  isSuccessDay: boolean; // >= 1 completed when eligible > 0, or full rest day
  isPerfectDay: boolean;
}

export function computeDaySummary(
  habits: Habit[],
  logs: HabitLog[],
  dateStr: string
): DaySummary {
  const logsForDay = new Map<string, HabitLog>();
  for (const l of logs) {
    if (l.logDate === dateStr) logsForDay.set(l.habitId, l);
  }

  let eligibleCount = 0;
  let fullCompletedCount = 0;
  let minimumCompletedCount = 0;
  let plannedRestCount = 0;

  for (const h of habits) {
    const log = logsForDay.get(h.id);
    if (log?.status === 'planned_rest') {
      plannedRestCount++;
      continue;
    }
    if (!isHabitEligibleOnDate(h, dateStr)) continue;

    eligibleCount++;
    if (log?.status === 'completed') fullCompletedCount++;
    else if (log?.status === 'minimum_completed') minimumCompletedCount++;
  }

  const totalCompletedCount = fullCompletedCount + minimumCompletedCount;
  const completionPercent =
    eligibleCount === 0 ? 0 : Math.round((totalCompletedCount / eligibleCount) * 100);
  const isSuccessDay = eligibleCount > 0 && totalCompletedCount > 0;
  const isPerfectDay = eligibleCount > 0 && totalCompletedCount === eligibleCount;

  return {
    date: dateStr,
    eligibleCount,
    fullCompletedCount,
    minimumCompletedCount,
    totalCompletedCount,
    plannedRestCount,
    completionPercent,
    isSuccessDay,
    isPerfectDay,
  };
}

export function computeStreaksAndComeback(
  habits: Habit[],
  logs: HabitLog[],
  todayDate: string,
  comebackLogs: ComebackLog[] = []
): {
  currentStreak: number;
  longestStreak: number;
  needsComebackToday: boolean;
  missedConsecutiveDays: number;
  lastMissedDate: string | null;
  totalCompletedHabits: number;
  fullCompletedHabits: number;
  minimumCompletedHabits: number;
  perfectDaysCount: number;
  totalComebacks: number;
} {
  const fullCompletedHabits = logs.filter((l) => l.status === 'completed').length;
  const minimumCompletedHabits = logs.filter((l) => l.status === 'minimum_completed').length;
  const totalCompletedHabits = fullCompletedHabits + minimumCompletedHabits;

  if (habits.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      needsComebackToday: false,
      missedConsecutiveDays: 0,
      lastMissedDate: null,
      totalCompletedHabits,
      fullCompletedHabits,
      minimumCompletedHabits,
      perfectDaysCount: 0,
      totalComebacks: comebackLogs.length,
    };
  }

  // Evaluate past 365 days up to today
  const todaySummary = computeDaySummary(habits, logs, todayDate);
  let currentStreak = 0;
  let cursor = todaySummary.isSuccessDay ? todayDate : shiftDateString(todayDate, -1);

  for (let i = 0; i < 365; i++) {
    const s = computeDaySummary(habits, logs, cursor);
    if (s.eligibleCount === 0) {
      // Planned rest or pre-creation day
      if (s.plannedRestCount > 0) {
        cursor = shiftDateString(cursor, -1);
        continue;
      }
      break;
    }
    if (s.isSuccessDay) {
      currentStreak++;
      cursor = shiftDateString(cursor, -1);
    } else {
      break;
    }
  }

  // Longest streak & perfect days across last 365 days
  let longestStreak = 0;
  let running = 0;
  let perfectDaysCount = 0;
  for (let i = 364; i >= 0; i--) {
    const d = shiftDateString(todayDate, -i);
    const s = computeDaySummary(habits, logs, d);
    if (s.isPerfectDay) perfectDaysCount++;
    if (s.eligibleCount === 0) {
      if (s.plannedRestCount > 0) continue;
      running = 0;
      continue;
    }
    if (s.isSuccessDay) {
      running++;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  // Never Miss Twice detection: did user miss yesterday (or consecutive days before today)?
  let missedConsecutiveDays = 0;
  let lastMissedDate: string | null = null;
  for (let i = 1; i <= 7; i++) {
    const d = shiftDateString(todayDate, -i);
    const s = computeDaySummary(habits, logs, d);
    if (s.eligibleCount > 0 && !s.isSuccessDay) {
      missedConsecutiveDays++;
      if (!lastMissedDate) lastMissedDate = d;
    } else if (s.eligibleCount > 0 && s.isSuccessDay) {
      break;
    } else if (s.eligibleCount === 0 && s.plannedRestCount === 0) {
      break;
    }
  }

  const needsComebackToday = missedConsecutiveDays >= 1 && !todaySummary.isSuccessDay;

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    needsComebackToday,
    missedConsecutiveDays,
    lastMissedDate,
    totalCompletedHabits,
    fullCompletedHabits,
    minimumCompletedHabits,
    perfectDaysCount,
    totalComebacks: comebackLogs.length,
  };
}

export function computeRangeConsistency(
  habits: Habit[],
  logs: HabitLog[],
  todayDate: string,
  days: number
): {
  consistencyPercent: number;
  eligibleTotal: number;
  completedTotal: number;
  fullTotal: number;
  minimumTotal: number;
  dailySeries: DaySummary[];
} {
  const dailySeries: DaySummary[] = [];
  let eligibleTotal = 0;
  let completedTotal = 0;
  let fullTotal = 0;
  let minimumTotal = 0;

  for (let i = days - 1; i >= 0; i--) {
    const dateStr = shiftDateString(todayDate, -i);
    const summary = computeDaySummary(habits, logs, dateStr);
    dailySeries.push(summary);
    eligibleTotal += summary.eligibleCount;
    completedTotal += summary.totalCompletedCount;
    fullTotal += summary.fullCompletedCount;
    minimumTotal += summary.minimumCompletedCount;
  }

  const consistencyPercent =
    eligibleTotal === 0 ? 0 : Math.round((completedTotal / eligibleTotal) * 100);

  return {
    consistencyPercent,
    eligibleTotal,
    completedTotal,
    fullTotal,
    minimumTotal,
    dailySeries,
  };
}
