import type { AchievementDef, UserWorkspaceData } from '@/types/domain';
import { computeStreaksAndComeback } from '@/lib/streaks';

export const ACHIEVEMENTS_CATALOG: AchievementDef[] = [
  { id: 'first-step', code: 'first-step', name: 'First Step', description: 'Complete your very first habit.', icon: 'footprints', conditionType: 'total_completions', conditionValue: 1, xpReward: 20, coinReward: 15 },
  { id: 'early-bird', code: 'early-bird', name: 'Early Bird', description: 'Check in on time for your wake-up target.', icon: 'sunrise', conditionType: 'ontime_wakeups', conditionValue: 1, xpReward: 25, coinReward: 20 },
  { id: 'three-day-warrior', code: 'three-day-warrior', name: 'Three-Day Warrior', description: 'Break past the 3-day drop-off barrier.', icon: 'flame', conditionType: 'streak_days', conditionValue: 3, xpReward: 40, coinReward: 30 },
  { id: 'seven-day-champion', code: 'seven-day-champion', name: 'Seven-Day Champion', description: 'Stay consistent for 7 consecutive days.', icon: 'trophy', conditionType: 'streak_days', conditionValue: 7, xpReward: 75, coinReward: 50 },
  { id: 'thirty-day-legend', code: 'thirty-day-legend', name: 'Thirty-Day Legend', description: 'Build a 30-day consistency streak.', icon: 'crown', conditionType: 'streak_days', conditionValue: 30, xpReward: 150, coinReward: 100 },
  { id: 'comeback-king', code: 'comeback-king', name: 'Comeback King', description: 'Return strong after a missed day.', icon: 'rotate-ccw', conditionType: 'comebacks', conditionValue: 1, xpReward: 35, coinReward: 25 },
  { id: 'never-miss-twice', code: 'never-miss-twice', name: 'Never Miss Twice', description: 'Complete 5 successful comebacks.', icon: 'shield', conditionType: 'comebacks', conditionValue: 5, xpReward: 80, coinReward: 60 },
  { id: 'focus-master', code: 'focus-master', name: 'Focus Master', description: 'Complete 10 distraction-free focus sessions.', icon: 'timer', conditionType: 'focus_sessions', conditionValue: 10, xpReward: 60, coinReward: 45 },
  { id: 'morning-warrior', code: 'morning-warrior', name: 'Morning Warrior', description: 'Hit your wake-up target 7 times.', icon: 'sun', conditionType: 'ontime_wakeups', conditionValue: 7, xpReward: 75, coinReward: 50 },
  { id: 'perfect-week', code: 'perfect-week', name: 'Perfect Week', description: 'Complete 100% of eligible habits on 7 days.', icon: 'sparkles', conditionType: 'perfect_days', conditionValue: 7, xpReward: 100, coinReward: 75 },
  { id: 'hundred-habits', code: 'hundred-habits', name: 'Hundred Habits Completed', description: 'Complete 100 total habits.', icon: 'award', conditionType: 'total_completions', conditionValue: 100, xpReward: 120, coinReward: 90 },
  { id: 'thousand-habits', code: 'thousand-habits', name: 'Thousand Habits Completed', description: 'Complete 1,000 total habits.', icon: 'gem', conditionType: 'total_completions', conditionValue: 1000, xpReward: 400, coinReward: 300 },
  { id: 'consistency-champion', code: 'consistency-champion', name: 'Consistency Champion', description: 'Show up on 24 or more days.', icon: 'target', conditionType: 'consistent_days', conditionValue: 24, xpReward: 120, coinReward: 80 },
  { id: 'level-10-warrior', code: 'level-10-warrior', name: 'Level 10 Warrior', description: 'Reach Character Level 10.', icon: 'zap', conditionType: 'character_level', conditionValue: 10, xpReward: 75, coinReward: 60 },
  { id: 'discipline-master', code: 'discipline-master', name: 'Discipline Master', description: 'Reach Evolution Stage: Discipline Master (Lv. 21).', icon: 'swords', conditionType: 'character_level', conditionValue: 21, xpReward: 150, coinReward: 120 },
  { id: 'level-50-legend', code: 'level-50-legend', name: 'Level 50 Legend', description: 'Reach Character Level 50.', icon: 'star', conditionType: 'character_level', conditionValue: 50, xpReward: 250, coinReward: 200 },
  { id: 'one-year-transformation', code: 'one-year-transformation', name: 'One-Year Transformation', description: 'Show up on 365 unique days.', icon: 'mountain', conditionType: 'active_days', conditionValue: 365, xpReward: 500, coinReward: 400 },
];

export function findNewlyUnlockableAchievements(
  data: UserWorkspaceData,
  todayDate: string
): AchievementDef[] {
  const already = new Set(data.unlockedAchievements.map((u) => u.achievementId));
  const stats = computeStreaksAndComeback(data.habits, data.habitLogs, todayDate, data.comebackLogs);
  const onTimeWakeups = data.wakeupLogs.filter((w) => w.onTime || w.withinGrace).length;
  const completedFocus = data.focusSessions.filter((f) => f.completed).length;
  const uniqueActiveDays = new Set(
    data.habitLogs
      .filter((l) => l.status === 'completed' || l.status === 'minimum_completed')
      .map((l) => l.logDate)
  ).size;

  const unlocked: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS_CATALOG) {
    if (already.has(a.id)) continue;
    let met = false;
    switch (a.conditionType) {
      case 'total_completions':
        met = stats.totalCompletedHabits >= a.conditionValue;
        break;
      case 'ontime_wakeups':
        met = onTimeWakeups >= a.conditionValue;
        break;
      case 'streak_days':
        met = stats.longestStreak >= a.conditionValue;
        break;
      case 'comebacks':
        met = stats.totalComebacks >= a.conditionValue;
        break;
      case 'focus_sessions':
        met = completedFocus >= a.conditionValue;
        break;
      case 'perfect_days':
        met = stats.perfectDaysCount >= a.conditionValue;
        break;
      case 'consistent_days':
      case 'active_days':
        met = uniqueActiveDays >= a.conditionValue;
        break;
      case 'character_level':
        met = data.character.level >= a.conditionValue;
        break;
    }
    if (met) unlocked.push(a);
  }
  return unlocked;
}
