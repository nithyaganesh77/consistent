import type { BanditActionId, UserWorkspaceData } from '@/types/domain';
import { shiftDateString, getLocalDateString } from '@/lib/timezone';
import { isHabitEligibleOnDate } from '@/lib/streaks';
import { buildDistractionIntelligenceOverview, type DistractionIntelligenceOverview } from '@/lib/aiAnalytics';
import { BANDIT_ACTION_MAP, normalizeBanditState } from '@/lib/banditRl';

export type CoachQuestionId =
  | 'why_missing'
  | 'most_distracted'
  | 'best_study_time'
  | 'improve_tomorrow'
  | 'which_simplify'
  | 'best_motivation'
  | 'consistency_improved'
  | 'focus_today';

export interface CoachQuestionOption {
  id: CoachQuestionId;
  question: string;
}

export const COACH_PREDEFINED_QUESTIONS: CoachQuestionOption[] = [
  { id: 'why_missing', question: 'Why am I missing my habits?' },
  { id: 'most_distracted', question: 'When am I most distracted?' },
  { id: 'best_study_time', question: 'What is my best study time?' },
  { id: 'improve_tomorrow', question: 'How can I improve tomorrow?' },
  { id: 'which_simplify', question: 'Which habits should I simplify?' },
  { id: 'best_motivation', question: 'What motivation works best for me?' },
  { id: 'consistency_improved', question: 'How has my consistency improved?' },
  { id: 'focus_today', question: 'What should I focus on today?' },
];

export interface CoachAnswer {
  questionId: CoachQuestionId;
  question: string;
  answer: string;
  evidenceSummary: string;
  suggestedAction: string;
  sampleSize: number;
}

export interface DailyPersonalizedReport {
  reportDate: string;
  scheduledCount: number;
  completedCount: number;
  minimumCount: number;
  missedCount: number;
  focusMinutes: number;
  observedDistractionMinutes: number | null;
  observedDistractionOpenings: number | null;
  mostDistractedPeriod: string | null;
  successfulInterventions: string[];
  xpEarnedToday: number;
  consistencyPercent: number;
  tomorrowPriorities: string[];
  summaryText: string;
}

export interface WeeklyBehavioralSummary {
  thisWeekConsistency: number;
  lastWeekConsistency: number;
  deltaConsistency: number;
  thisWeekFocusMinutes: number;
  lastWeekFocusMinutes: number;
  thisWeekDistractionMinutes: number | null;
  comebacksCompleted: number;
  headline: string;
}

export interface AdaptiveReminderRecommendation {
  id: string;
  title: string;
  detail: string;
  suggestedWindow: string;
  requiresUserApproval: true;
}

export function answerCoachQuestion(
  questionId: CoachQuestionId,
  workspace: UserWorkspaceData,
  overview?: DistractionIntelligenceOverview,
  todayStr?: string
): CoachAnswer {
  const tz = workspace.profile.timezone || 'Asia/Kolkata';
  const today = todayStr || getLocalDateString(new Date(), tz);
  const ov = overview || buildDistractionIntelligenceOverview(workspace, today);
  const qObj = COACH_PREDEFINED_QUESTIONS.find((q) => q.id === questionId)!;
  const rlState = normalizeBanditState(workspace.aiLearningState);

  switch (questionId) {
    case 'why_missing': {
      const risky = ov.habitRiskPredictions.filter((h) => h.riskLevel !== 'low' && h.sampleDays >= 2);
      const recentObstacles = workspace.dailyReflections
        .slice(0, 7)
        .map((r) => r.obstacles.trim())
        .filter(Boolean);
      const answer =
        risky.length === 0 && recentObstacles.length === 0
          ? 'Not enough missed-habit history has been collected yet to identify a reliable pattern. Keep logging completions and evening reflections.'
          : [
              risky.length > 0
                ? `In your recent logs, "${risky[0].habitName}" has the lowest weighted completion rate (${Math.round(risky[0].ewmaRate * 100)}% over ${risky[0].sampleDays} scheduled day(s)).`
                : null,
              recentObstacles.length > 0
                ? `Your recent reflections frequently mention: "${recentObstacles[0]}".`
                : null,
              ov.mostDistractedWindow
                ? `Higher distraction activity was observed around ${ov.mostDistractedWindow} (correlation only — not proven cause).`
                : null,
            ]
              .filter(Boolean)
              .join(' ');
      return {
        questionId,
        question: qObj.question,
        answer,
        evidenceSummary: `Based on ${workspace.habitLogs.length} habit logs and ${workspace.dailyReflections.length} reflections.`,
        suggestedAction: 'Pick one friction point and shrink that habit to a 2-minute starting version tomorrow.',
        sampleSize: workspace.habitLogs.length + workspace.dailyReflections.length,
      };
    }

    case 'most_distracted': {
      if (!ov.hasUsageData) {
        return {
          questionId,
          question: qObj.question,
          answer:
            'Distraction timing data is currently unavailable because optional Android Usage Access or manual distraction reports have not recorded any sessions yet.',
          evidenceSummary: '0 distraction summary days available (unavailable ≠ zero distractions).',
          suggestedAction: 'Enable optional Usage Access on the Android APK or log manual focus interruptions to track peak windows.',
          sampleSize: 0,
        };
      }
      const answer = ov.mostDistractedWindow
        ? `Your observed distraction minutes over the last 7 days peaked around ${ov.mostDistractedWindow}.${ov.mostOpenedApp ? ` The most frequently opened tracked app was ${ov.mostOpenedApp}.` : ''}`
        : 'Distraction tracking is active, and no sustained peak distraction window has emerged yet.';
      return {
        questionId,
        question: qObj.question,
        answer,
        evidenceSummary: `Based on ${(workspace.distractionSummaries ?? []).filter((s) => s.dataSource !== 'unavailable').length} day(s) of permitted usage summaries.`,
        suggestedAction: 'Move deep-focus tasks outside your peak distraction window and use a 5-minute start timer.',
        sampleSize: (workspace.distractionSummaries ?? []).filter((s) => s.dataSource !== 'unavailable').length,
      };
    }

    case 'best_study_time': {
      const answer = ov.mostProductiveWindow
        ? `Your recent habit completions and completed focus sessions cluster most strongly around ${ov.mostProductiveWindow}.`
        : 'You have not completed enough timestamped focus sessions or habits yet to identify a best study window.';
      return {
        questionId,
        question: qObj.question,
        answer,
        evidenceSummary: `Analyzed ${workspace.focusSessions.filter((f) => f.completed).length} completed focus sessions and ${workspace.habitLogs.length} habit logs.`,
        suggestedAction: ov.mostProductiveWindow
          ? `Schedule your most important study or coding mission near ${ov.mostProductiveWindow}.`
          : 'Complete 3–5 focus sessions across morning and evening so DUO can measure when you finish most consistently.',
        sampleSize: workspace.focusSessions.length + workspace.habitLogs.length,
      };
    }

    case 'improve_tomorrow': {
      const lastRefl = workspace.dailyReflections[0];
      const topRisk = ov.habitRiskPredictions[0];
      const parts: string[] = [];
      if (lastRefl?.tomorrowTopTask) parts.push(`Protect your chosen top task: "${lastRefl.tomorrowTopTask}".`);
      if (topRisk) parts.push(`Make "${topRisk.habitName}" effortless with a 2-minute starting trigger.`);
      if (ov.mostProductiveWindow) parts.push(`Anchor your deepest session around ${ov.mostProductiveWindow}.`);
      if (parts.length === 0) parts.push('Pick your top 3 habits tonight and set a reliable native phone alarm for your target wake-up time.');
      return {
        questionId,
        question: qObj.question,
        answer: parts.join(' '),
        evidenceSummary: `Synthesized from ${ov.totalObservations} personal behavioral observation(s).`,
        suggestedAction: 'Confirm tomorrow’s top 3 priorities in Evening Reflection before bedtime.',
        sampleSize: ov.totalObservations,
      };
    }

    case 'which_simplify': {
      const simplifyList = ov.habitRiskPredictions.filter((h) => h.sampleDays >= 2 && h.ewmaRate < 0.55);
      const answer =
        simplifyList.length > 0
          ? `Consider simplifying ${simplifyList
              .slice(0, 2)
              .map((h) => `"${h.habitName}" (${Math.round(h.ewmaRate * 100)}% weighted completion)`)
              .join(' and ')}. Using their minimum version protects consistency while rebuilding momentum.`
          : 'None of your active habits currently show repeated misses over enough days to require simplification.';
      return {
        questionId,
        question: qObj.question,
        answer,
        evidenceSummary: `Evaluated ${ov.habitRiskPredictions.length} scheduled habit(s) with EWMA & logistic baseline.`,
        suggestedAction: 'Use Emergency Easy Mode on low-energy days rather than skipping completely.',
        sampleSize: workspace.habitLogs.length,
      };
    }

    case 'best_motivation': {
      const rankedArms = (Object.entries(rlState.arms) as Array<[BanditActionId, typeof rlState.arms[BanditActionId]]>)
        .filter(([, a]) => a.pulls > 0)
        .map(([id, a]) => ({ id, avgReward: a.sumReward / a.pulls, pulls: a.pulls }))
        .sort((a, b) => b.avgReward - a.avgReward);

      if (rankedArms.length === 0 || rlState.totalObservations < 3) {
        return {
          questionId,
          question: qObj.question,
          answer: `Your AI coach is still learning which motivation strategies associate with your best follow-through (${rlState.totalObservations} intervention outcome(s) recorded).`,
          evidenceSummary: 'Cold-start phase: conservative defaults active.',
          suggestedAction: 'Rate coach suggestions as Helpful or Unhelpful so the contextual bandit learns faster.',
          sampleSize: rlState.totalObservations,
        };
      }
      const best = rankedArms[0];
      const spec = BANDIT_ACTION_MAP[best.id];
      return {
        questionId,
        question: qObj.question,
        answer: `"${spec.label}" currently has your strongest observed outcome score (${(best.avgReward * 10).toFixed(1)}/10 average reward across ${best.pulls} trial(s)).`,
        evidenceSummary: `Learned from ${rlState.totalObservations} contextual bandit observation(s) (Model v${rlState.modelVersion}).`,
        suggestedAction: spec.description,
        sampleSize: rlState.totalObservations,
      };
    }

    case 'consistency_improved': {
      const cur = ov.weeklyTrend[3]?.consistencyPercent ?? 0;
      const prev = ov.weeklyTrend[2]?.consistencyPercent ?? 0;
      const delta = cur - prev;
      const answer =
        workspace.habitLogs.length < 3
          ? 'Keep completing habits across a full week to see week-over-week consistency comparisons.'
          : delta > 0
            ? `Your consistency rose by +${delta}% this week (${cur}% vs ${prev}% last week). Keep protecting your core 3 habits!`
            : delta < 0
              ? `Your consistency is ${cur}% this week compared to ${prev}% last week (${delta}%). One slower week does not erase your character growth — apply Never Miss Twice today.`
              : `Your consistency held steady at ${cur}% compared to last week (${prev}%).`;
      return {
        questionId,
        question: qObj.question,
        answer,
        evidenceSummary: `4-week trend: ${ov.weeklyTrend.map((w) => `${w.label} ${w.consistencyPercent}%`).join(' → ')}.`,
        suggestedAction: 'Focus on showing up on consecutive days rather than chasing perfection.',
        sampleSize: workspace.habitLogs.length,
      };
    }

    case 'focus_today': {
      const active = workspace.habits.filter((h) => !h.archivedAt && isHabitEligibleOnDate(h, today));
      const pending = active.filter((h) => {
        const log = workspace.habitLogs.find((l) => l.habitId === h.id && l.logDate === today);
        return !log || log.status === 'pending' || log.status === 'missed';
      });
      const prioritized = pending.sort((a, b) => Number(b.isPriority) - Number(a.isPriority));
      const answer =
        prioritized.length === 0
          ? 'All scheduled missions for today are already complete or marked rest! Great consistency — take an evening reflection and protect your sleep.'
          : `Focus first on "${prioritized[0].name}"${prioritized[0].minimumVersion ? ` (minimum start: ${prioritized[0].minimumVersion})` : ''}. You have ${prioritized.length} remaining mission(s) today.`;
      return {
        questionId,
        question: qObj.question,
        answer,
        evidenceSummary: `${active.length - pending.length} of ${active.length} scheduled habits completed today.`,
        suggestedAction: prioritized[0] ? `Start a 5-minute focus burst on "${prioritized[0].name}".` : 'Complete your Evening Reflection.',
        sampleSize: active.length,
      };
    }
  }
}

export function buildDailyPersonalizedReport(
  workspace: UserWorkspaceData,
  todayStr?: string
): DailyPersonalizedReport {
  const tz = workspace.profile.timezone || 'Asia/Kolkata';
  const today = todayStr || getLocalDateString(new Date(), tz);
  const ov = buildDistractionIntelligenceOverview(workspace, today);

  const scheduled = workspace.habits.filter((h) => !h.archivedAt && isHabitEligibleOnDate(h, today));
  let completedCount = 0;
  let minimumCount = 0;
  let missedCount = 0;
  const incompleteNames: string[] = [];

  for (const h of scheduled) {
    const log = workspace.habitLogs.find((l) => l.habitId === h.id && l.logDate === today);
    if (log?.status === 'planned_rest') continue;
    if (log?.status === 'completed') completedCount++;
    else if (log?.status === 'minimum_completed') minimumCount++;
    else {
      missedCount++;
      incompleteNames.push(h.name);
    }
  }

  const eligible = completedCount + minimumCount + missedCount;
  const consistencyPercent = eligible > 0 ? Math.round(((completedCount + minimumCount) / eligible) * 100) : 0;

  const focusMinutes = workspace.focusSessions
    .filter((f) => f.completed && getLocalDateString(new Date(f.startedAt), tz) === today)
    .reduce((sum, f) => sum + f.actualMinutes, 0);

  const xpEarnedToday = workspace.xpTransactions
    .filter((t) => getLocalDateString(new Date(t.createdAt), tz) === today)
    .reduce((sum, t) => sum + t.amount, 0);

  const successfulInterventions = (workspace.aiInterventionOutcomes ?? [])
    .filter((o) => o.normalizedReward > 0)
    .slice(-5)
    .map((o) => {
      const ev = (workspace.aiInterventionEvents ?? []).find((e) => e.decisionId === o.decisionId);
      return ev ? BANDIT_ACTION_MAP[ev.actionId].label : 'Helpful Coaching Nudge';
    });

  const tomorrowPriorities = [
    ...workspace.habits
      .filter((h) => !h.archivedAt && h.isPriority)
      .slice(0, 2)
      .map((h) => h.name),
    ...incompleteNames.slice(0, 1),
  ].filter((v, idx, arr) => arr.indexOf(v) === idx).slice(0, 3);

  const summaryText =
    eligible === 0
      ? 'No scheduled habits were due today. Prepare 3 core priorities for tomorrow.'
      : `You completed ${completedCount + minimumCount} of ${eligible} scheduled mission(s) (${consistencyPercent}%), logged ${focusMinutes} focus minute(s), and earned +${Math.max(0, xpEarnedToday)} XP.`;

  return {
    reportDate: today,
    scheduledCount: eligible,
    completedCount,
    minimumCount,
    missedCount,
    focusMinutes,
    observedDistractionMinutes: ov.todayMinutes,
    observedDistractionOpenings: ov.todayOpenings,
    mostDistractedPeriod: ov.mostDistractedWindow,
    successfulInterventions: Array.from(new Set(successfulInterventions)),
    xpEarnedToday: Math.max(0, xpEarnedToday),
    consistencyPercent,
    tomorrowPriorities,
    summaryText,
  };
}

export function buildWeeklyBehavioralSummary(
  workspace: UserWorkspaceData,
  todayStr?: string
): WeeklyBehavioralSummary {
  const tz = workspace.profile.timezone || 'Asia/Kolkata';
  const today = todayStr || getLocalDateString(new Date(), tz);
  const ov = buildDistractionIntelligenceOverview(workspace, today);
  const thisWeek = ov.weeklyTrend[3];
  const lastWeek = ov.weeklyTrend[2];
  const weekCutoff = shiftDateString(today, -6);
  const comebacksCompleted = workspace.comebackLogs.filter((c) => c.comebackDate >= weekCutoff).length;

  const delta = (thisWeek?.consistencyPercent ?? 0) - (lastWeek?.consistencyPercent ?? 0);
  const headline =
    delta > 0
      ? `Consistency improved +${delta}% week-over-week (${thisWeek.consistencyPercent}% vs ${lastWeek.consistencyPercent}%).`
      : delta < 0
        ? `Consistency dipped ${delta}% this week (${thisWeek.consistencyPercent}% vs ${lastWeek.consistencyPercent}%) — refocus on your top 3 habits.`
        : `Steady weekly consistency at ${thisWeek?.consistencyPercent ?? 0}%.`;

  return {
    thisWeekConsistency: thisWeek?.consistencyPercent ?? 0,
    lastWeekConsistency: lastWeek?.consistencyPercent ?? 0,
    deltaConsistency: delta,
    thisWeekFocusMinutes: thisWeek?.focusMinutes ?? 0,
    lastWeekFocusMinutes: lastWeek?.focusMinutes ?? 0,
    thisWeekDistractionMinutes: thisWeek?.distractionMinutes ?? null,
    comebacksCompleted,
    headline,
  };
}

/**
 * Generates adaptive reminder suggestions based on observed productive/distraction windows.
 * Always requires explicit user approval before modifying any notification or wake-up time.
 */
export function buildAdaptiveReminderSuggestions(
  workspace: UserWorkspaceData,
  todayStr?: string
): AdaptiveReminderRecommendation[] {
  const ov = buildDistractionIntelligenceOverview(workspace, todayStr);
  const suggestions: AdaptiveReminderRecommendation[] = [];

  if (ov.mostProductiveWindow) {
    suggestions.push({
      id: 'align-productive-window',
      title: 'Align Habit Reminders With Peak Momentum',
      detail: `Your recent completions cluster near ${ov.mostProductiveWindow}. Moving your primary study/work reminder here may improve follow-through.`,
      suggestedWindow: ov.mostProductiveWindow,
      requiresUserApproval: true,
    });
  }

  const dismissedCount = (workspace.aiInterventionOutcomes ?? []).filter(
    (o) => o.userFeedback === 'dismissed'
  ).length;
  if (dismissedCount >= 3) {
    suggestions.push({
      id: 'trim-reminder-budget',
      title: 'Reduce Daily Reminder Frequency',
      detail: `You dismissed ${dismissedCount} recent nudges. Lowering your max reminders/day keeps notifications meaningful instead of noisy.`,
      suggestedWindow: `Max ${Math.max(2, (workspace.aiPreferences?.maxRemindersPerDay ?? 5) - 1)}/day`,
      requiresUserApproval: true,
    });
  }

  return suggestions;
}
