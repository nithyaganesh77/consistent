import type { Habit, HabitLog, WakeupLog } from '@/types/domain';
import { computeDaySummary, isHabitEligibleOnDate } from '@/lib/streaks';
import { shiftDateString } from '@/lib/timezone';

export interface DifficultySuggestion {
  id: string;
  type:
    | 'reduce_difficulty'
    | 'adjust_morning_schedule'
    | 'focus_three_priorities'
    | 'activate_comeback_mode'
    | 'review_bedtime'
    | 'level_up_target';
  habitId?: string;
  title: string;
  explanation: string;
  actionLabel: string;
  proposedChange?: {
    targetValue?: number;
    routineSlot?: 'morning' | 'afternoon' | 'evening' | 'anytime';
    enableEasyMode?: boolean;
  };
}

/**
 * Transparent rule-based Smart Difficulty Adjustment engine (no AI required).
 * Always explains why a suggestion was triggered and requires explicit user approval.
 */
export function evaluateDifficultySuggestions(
  habits: Habit[],
  logs: HabitLog[],
  wakeupLogs: WakeupLog[],
  todayDate: string
): DifficultySuggestion[] {
  const activeHabits = habits.filter((h) => !h.archivedAt);
  if (activeHabits.length === 0) return [];

  const suggestions: DifficultySuggestion[] = [];

  // Rule 1: Missed 2+ consecutive days -> Comeback / Easy Mode suggestion
  const y1 = computeDaySummary(activeHabits, logs, shiftDateString(todayDate, -1));
  const y2 = computeDaySummary(activeHabits, logs, shiftDateString(todayDate, -2));
  if (y1.eligibleCount > 0 && !y1.isSuccessDay && y2.eligibleCount > 0 && !y2.isSuccessDay) {
    suggestions.push({
      id: 'rule-comeback-2days',
      type: 'activate_comeback_mode',
      title: 'Two tough days? Switch to Comeback Easy Mode',
      explanation:
        'Rule trigger: Your last 2 eligible days had 0 completed habits. Switching to minimum 5-minute versions restores momentum without guilt.',
      actionLabel: 'Enable Easy Mode',
      proposedChange: { enableEasyMode: true },
    });
  }

  // Rule 2: Too many incomplete habits -> Focus on 3 core priorities
  if (activeHabits.length > 5) {
    let completed7d = 0;
    let eligible7d = 0;
    for (let i = 1; i <= 7; i++) {
      const s = computeDaySummary(activeHabits, logs, shiftDateString(todayDate, -i));
      completed7d += s.totalCompletedCount;
      eligible7d += s.eligibleCount;
    }
    if (eligible7d > 0 && completed7d / eligible7d < 0.4) {
      suggestions.push({
        id: 'rule-focus-3',
        type: 'focus_three_priorities',
        title: 'Simplify down to your Top 3 priorities',
        explanation: `Rule trigger: You currently track ${activeHabits.length} active habits with under 40% completion over the past 7 days. Focusing on 3 priority habits dramatically improves consistency.`,
        actionLabel: 'Review Priorities',
      });
    }
  }

  // Rule 3: Per-habit struggle or mastery over last 7 eligible days
  for (const h of activeHabits) {
    let eligible = 0;
    let completed = 0;
    let fullCompleted = 0;

    for (let i = 1; i <= 10; i++) {
      const d = shiftDateString(todayDate, -i);
      if (!isHabitEligibleOnDate(h, d)) continue;
      eligible++;
      const log = logs.find((l) => l.habitId === h.id && l.logDate === d);
      if (log?.status === 'completed') {
        completed++;
        fullCompleted++;
      } else if (log?.status === 'minimum_completed') {
        completed++;
      }
      if (eligible >= 7) break;
    }

    if (eligible >= 5 && completed / eligible <= 0.25) {
      if (h.routineSlot === 'morning') {
        suggestions.push({
          id: `rule-shift-${h.id}`,
          type: 'adjust_morning_schedule',
          habitId: h.id,
          title: `Move "${h.name}" to an easier time slot`,
          explanation: `Rule trigger: "${h.name}" was completed on ${completed} of its last ${eligible} morning days. Moving it to afternoon or evening could remove morning friction.`,
          actionLabel: 'Move to Evening',
          proposedChange: { routineSlot: 'evening' },
        });
      } else if (h.targetValue > 10) {
        const reduced = Math.max(5, Math.round(h.targetValue * 0.6));
        suggestions.push({
          id: `rule-reduce-${h.id}`,
          type: 'reduce_difficulty',
          habitId: h.id,
          title: `Lower target for "${h.name}" to ${reduced} ${h.targetUnit}`,
          explanation: `Rule trigger: "${h.name}" had ${completed}/${eligible} completions recently. Lowering the target builds an effortless habit loop first.`,
          actionLabel: `Set to ${reduced} ${h.targetUnit}`,
          proposedChange: { targetValue: reduced },
        });
      }
    } else if (eligible >= 7 && fullCompleted === 7 && h.targetValue > 0 && h.habitType !== 'boolean') {
      const boosted = Math.round(h.targetValue * 1.15);
      if (boosted > h.targetValue) {
        suggestions.push({
          id: `rule-boost-${h.id}`,
          type: 'level_up_target',
          habitId: h.id,
          title: `Ready to level up "${h.name}"?`,
          explanation: `Rule trigger: 7/7 full completions in a row! You can safely increase your target from ${h.targetValue} to ${boosted} ${h.targetUnit}.`,
          actionLabel: `Upgrade to ${boosted} ${h.targetUnit}`,
          proposedChange: { targetValue: boosted },
        });
      }
    }
  }

  // Rule 4: Repeated late wake-ups -> Suggest reviewing bedtime
  const recentWakeups = wakeupLogs.filter((w) => w.wakeDate >= shiftDateString(todayDate, -7));
  const lateWakeups = recentWakeups.filter((w) => !w.onTime && !w.withinGrace);
  if (recentWakeups.length >= 3 && lateWakeups.length >= 3) {
    suggestions.push({
      id: 'rule-bedtime-review',
      type: 'review_bedtime',
      title: 'Review your bedtime target for easier mornings',
      explanation: `Rule trigger: ${lateWakeups.length} of your last ${recentWakeups.length} wake-up check-ins were after your grace window. Shifting bedtime 30 minutes earlier makes waking up sustainable without sleep deprivation.`,
      actionLabel: 'Adjust Sleep Target',
    });
  }

  return suggestions.slice(0, 4);
}
