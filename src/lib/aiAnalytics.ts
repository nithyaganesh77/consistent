import type {
  DistractionDailySummary,
  Habit,
  UserWorkspaceData,
} from '@/types/domain';
import { shiftDateString, getLocalDateString } from '@/lib/timezone';
import { isHabitEligibleOnDate } from '@/lib/streaks';

export type ConfidenceTier = 'cold_start' | 'emerging' | 'moderate' | 'high';

export interface BehavioralPatternInsight {
  id: string;
  category: 'distraction' | 'timing' | 'habit_risk' | 'focus' | 'comeback' | 'cold_start';
  title: string;
  message: string;
  suggestion: string;
  sampleSize: number;
  confidence: ConfidenceTier;
}

export interface HabitRiskPrediction {
  habitId: string;
  habitName: string;
  completionProbability: number; // 0..1
  ewmaRate: number; // 0..1
  sampleDays: number;
  riskLevel: 'low' | 'moderate' | 'high';
  modelUsed: 'ewma_baseline' | 'online_logistic_regression';
  reason: string;
}

export interface DistractionIntelligenceOverview {
  hasUsageData: boolean;
  todayDataSource: 'android_usage_stats' | 'manual_report' | 'unavailable';
  todayMinutes: number | null;
  todayOpenings: number | null;
  distractionsPerFocusHour: number | null;
  mostOpenedApp: string | null;
  longestUninterruptedFocusMinutes: number;
  mostProductiveWindow: string | null;
  mostDistractedWindow: string | null;
  vsYesterdayDeltaMinutes: number | null;
  vsPreviousWeekAvgDeltaMinutes: number | null;
  hourlyHeatmap: Array<{ hour: number; label: string; distractionMinutes: number; openings: number; focusMinutes: number }>;
  dailyBars: Array<{ date: string; label: string; distractionMinutes: number; focusMinutes: number; openings: number; dataSource: string }>;
  appBreakdown: Array<{ appLabel: string; category: string; minutes: number; openings: number }>;
  weeklyTrend: Array<{ label: string; consistencyPercent: number; distractionMinutes: number | null; focusMinutes: number }>;
  habitRiskPredictions: HabitRiskPrediction[];
  insights: BehavioralPatternInsight[];
  totalObservations: number;
  confidenceTier: ConfidenceTier;
}

export function getConfidenceTier(sampleSize: number): ConfidenceTier {
  if (sampleSize < 7) return 'cold_start';
  if (sampleSize < 21) return 'emerging';
  if (sampleSize < 45) return 'moderate';
  return 'high';
}

function formatHourRange(hour: number): string {
  const fmt = (h: number) => {
    const wrapped = ((h % 24) + 24) % 24;
    const period = wrapped >= 12 ? 'PM' : 'AM';
    const twelve = wrapped % 12 === 0 ? 12 : wrapped % 12;
    return `${twelve} ${period}`;
  };
  return `${fmt(hour)} – ${fmt(hour + 1)}`;
}

/**
 * Exponentially weighted moving average (EWMA) for non-stationary personal behavior.
 */
export function computeEwma(values: number[], alpha = 0.25): number {
  if (values.length === 0) return 0;
  let ewma = values[0];
  for (let i = 1; i < values.length; i++) {
    ewma = alpha * values[i] + (1 - alpha) * ewma;
  }
  return Number(ewma.toFixed(4));
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
}

/**
 * Lightweight on-device L2-regularized Online Logistic Regression for predicting
 * habit completion probability once sufficient personal history (>= 14 observations) exists.
 * Features: [1, isWeekend, isPriority, ewmaRate, prevDayCompleted, recentDistractionNorm]
 */
export function trainOnlineLogisticRegression(
  samples: Array<{ features: number[]; label: 0 | 1 }>,
  learningRate = 0.15,
  l2 = 0.02,
  epochs = 20
): number[] {
  const dim = samples[0]?.features.length || 6;
  const w = Array.from({ length: dim }, () => 0);
  if (samples.length === 0) return w;

  for (let epoch = 0; epoch < epochs; epoch++) {
    for (const sample of samples) {
      const z = sample.features.reduce((acc, f, idx) => acc + f * w[idx], 0);
      const pred = sigmoid(z);
      const err = pred - sample.label;
      for (let j = 0; j < dim; j++) {
        const reg = j === 0 ? 0 : l2 * w[j];
        w[j] -= learningRate * (err * sample.features[j] + reg);
      }
    }
  }
  return w;
}

export function predictHabitRisks(
  workspace: UserWorkspaceData,
  todayStr: string
): HabitRiskPrediction[] {
  const activeHabits = workspace.habits.filter((h) => !h.archivedAt);
  const distractionByDate = new Map<string, DistractionDailySummary>();
  for (const s of workspace.distractionSummaries ?? []) {
    distractionByDate.set(s.summaryDate, s);
  }

  // Build global personal training samples over the last 30 days
  const trainingSamples: Array<{ features: number[]; label: 0 | 1 }> = [];
  const habitSeries = new Map<string, number[]>();

  for (const habit of activeHabits) {
    const seq: number[] = [];
    for (let d = 29; d >= 1; d--) {
      const dateStr = shiftDateString(todayStr, -d);
      if (!isHabitEligibleOnDate(habit, dateStr)) continue;
      const log = workspace.habitLogs.find((l) => l.habitId === habit.id && l.logDate === dateStr);
      if (log?.status === 'planned_rest') continue;
      const label: 0 | 1 =
        log && (log.status === 'completed' || log.status === 'minimum_completed') ? 1 : 0;

      const dt = new Date(`${dateStr}T12:00:00Z`);
      const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6 ? 1 : 0;
      const ewmaSoFar = seq.length > 0 ? computeEwma(seq) : 0.5;
      const prevDone = seq.length > 0 ? seq[seq.length - 1] : 0.5;
      const distSummary = distractionByDate.get(dateStr);
      const distNorm =
        distSummary && distSummary.dataSource !== 'unavailable'
          ? Math.min(1, distSummary.distractingOpenings / 15)
          : 0.3;

      trainingSamples.push({
        features: [1, isWeekend, habit.isPriority ? 1 : 0, ewmaSoFar, prevDone, distNorm],
        label,
      });
      seq.push(label);
    }
    habitSeries.set(habit.id, seq);
  }

  const useLogistic = trainingSamples.length >= 14;
  const weights = useLogistic ? trainOnlineLogisticRegression(trainingSamples) : null;

  const todayDt = new Date(`${todayStr}T12:00:00Z`);
  const todayWeekend = todayDt.getUTCDay() === 0 || todayDt.getUTCDay() === 6 ? 1 : 0;
  const todayDist = distractionByDate.get(todayStr);
  const todayDistNorm =
    todayDist && todayDist.dataSource !== 'unavailable'
      ? Math.min(1, todayDist.distractingOpenings / 15)
      : 0.3;

  return activeHabits
    .filter((h) => isHabitEligibleOnDate(h, todayStr))
    .map((habit: Habit) => {
      const seq = habitSeries.get(habit.id) ?? [];
      const ewmaRate = seq.length > 0 ? computeEwma(seq) : 0.5;
      const prevDone = seq.length > 0 ? seq[seq.length - 1] : 0.5;
      let prob = ewmaRate;

      if (useLogistic && weights) {
        const feats = [1, todayWeekend, habit.isPriority ? 1 : 0, ewmaRate, prevDone, todayDistNorm];
        const z = feats.reduce((acc, f, idx) => acc + f * weights[idx], 0);
        prob = sigmoid(z);
      }

      const roundedProb = Number(Math.max(0.05, Math.min(0.98, prob)).toFixed(2));
      const riskLevel: HabitRiskPrediction['riskLevel'] =
        roundedProb < 0.45 ? 'high' : roundedProb < 0.72 ? 'moderate' : 'low';

      const reason =
        seq.length < 3
          ? 'Early baseline — gathering more personal completions.'
          : riskLevel === 'high'
            ? `Recent weighted completion rate is ${Math.round(ewmaRate * 100)}%; consider a 2-min start or Easy Mode.`
            : riskLevel === 'moderate'
              ? `Moderate consistency (${Math.round(ewmaRate * 100)}% weighted); pairing with a focus timer may help.`
              : `Strong recent consistency (${Math.round(ewmaRate * 100)}% weighted).`;

      return {
        habitId: habit.id,
        habitName: habit.name,
        completionProbability: roundedProb,
        ewmaRate,
        sampleDays: seq.length,
        riskLevel,
        modelUsed: (useLogistic ? 'online_logistic_regression' : 'ewma_baseline') as HabitRiskPrediction['modelUsed'],
        reason,
      };
    })
    .sort((a, b) => a.completionProbability - b.completionProbability);
}

/**
 * Generates the complete AI Insights & Distraction Intelligence overview strictly
 * from actual observed personal records — distinguishing unavailable data from zero.
 */
export function buildDistractionIntelligenceOverview(
  workspace: UserWorkspaceData,
  todayStr?: string
): DistractionIntelligenceOverview {
  const tz = workspace.profile.timezone || 'Asia/Kolkata';
  const today = todayStr || getLocalDateString(new Date(), tz);
  const summaries = workspace.distractionSummaries ?? [];
  const byDate = new Map<string, DistractionDailySummary>();
  for (const s of summaries) byDate.set(s.summaryDate, s);

  const todaySummary = byDate.get(today);
  const yesterdaySummary = byDate.get(shiftDateString(today, -1));
  const availableSummaries = summaries.filter((s) => s.dataSource !== 'unavailable');
  const hasUsageData = availableSummaries.length > 0;
  const todayHasData = Boolean(todaySummary && todaySummary.dataSource !== 'unavailable');

  // Focus minutes & longest uninterrupted focus session
  const completedFocus = workspace.focusSessions.filter((f) => f.completed);
  const todayFocusSessions = completedFocus.filter(
    (f) => getLocalDateString(new Date(f.startedAt), tz) === today
  );
  const todayFocusMinutes = todayFocusSessions.reduce((acc, f) => acc + f.actualMinutes, 0);
  const longestUninterruptedFocusMinutes = completedFocus.reduce((best, f) => {
    const cleanDuration =
      typeof f.observedDistractionOpenings === 'number' && f.observedDistractionOpenings > 0
        ? Math.max(0, f.actualMinutes - (f.observedDistractionMinutes ?? 0))
        : f.actualMinutes;
    return Math.max(best, cleanDuration);
  }, 0);

  const distractionsPerFocusHour =
    todayHasData && todaySummary && todayFocusMinutes >= 15
      ? Number(((todaySummary.focusDistractionOpenings / todayFocusMinutes) * 60).toFixed(1))
      : null;

  // Comparison with yesterday & previous 7 days
  const vsYesterdayDeltaMinutes =
    todayHasData && todaySummary && yesterdaySummary && yesterdaySummary.dataSource !== 'unavailable'
      ? todaySummary.totalDistractionMinutes - yesterdaySummary.totalDistractionMinutes
      : null;

  const prev7Days: number[] = [];
  for (let d = 1; d <= 7; d++) {
    const s = byDate.get(shiftDateString(today, -d));
    if (s && s.dataSource !== 'unavailable') prev7Days.push(s.totalDistractionMinutes);
  }
  const prev7Avg =
    prev7Days.length > 0 ? prev7Days.reduce((a, b) => a + b, 0) / prev7Days.length : null;
  const vsPreviousWeekAvgDeltaMinutes =
    todayHasData && todaySummary && prev7Avg !== null
      ? Math.round(todaySummary.totalDistractionMinutes - prev7Avg)
      : null;

  // Hourly heatmap (aggregate over last 7 days of real data + focus start hours)
  const hourlyDistMins = new Array<number>(24).fill(0);
  const hourlyOpens = new Array<number>(24).fill(0);
  const hourlyFocusMins = new Array<number>(24).fill(0);
  const hourlyCompletions = new Array<number>(24).fill(0);

  for (let d = 0; d < 7; d++) {
    const dateKey = shiftDateString(today, -d);
    const s = byDate.get(dateKey);
    if (s && s.dataSource !== 'unavailable') {
      for (const h of s.hourlyBreakdown ?? []) {
        if (h.hourOfDay >= 0 && h.hourOfDay <= 23) {
          hourlyDistMins[h.hourOfDay] += h.distractionMinutes;
          hourlyOpens[h.hourOfDay] += h.openingsCount;
        }
      }
    }
  }

  for (const f of completedFocus) {
    const hr = new Date(f.startedAt).getHours();
    if (hr >= 0 && hr <= 23) hourlyFocusMins[hr] += f.actualMinutes;
  }
  for (const l of workspace.habitLogs) {
    if ((l.status === 'completed' || l.status === 'minimum_completed') && l.completedAt) {
      const hr = new Date(l.completedAt).getHours();
      if (hr >= 0 && hr <= 23) hourlyCompletions[hr] += 1;
    }
  }

  let bestProdHour: number | null = null;
  let bestProdScore = 0;
  let worstDistHour: number | null = null;
  let worstDistScore = 0;

  const hourlyHeatmap = Array.from({ length: 24 }, (_, hour) => {
    const prodScore = hourlyFocusMins[hour] + hourlyCompletions[hour] * 15;
    if (prodScore > bestProdScore) {
      bestProdScore = prodScore;
      bestProdHour = hour;
    }
    if (hourlyDistMins[hour] > worstDistScore) {
      worstDistScore = hourlyDistMins[hour];
      worstDistHour = hour;
    }
    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      distractionMinutes: hourlyDistMins[hour],
      openings: hourlyOpens[hour],
      focusMinutes: hourlyFocusMins[hour],
    };
  });

  // 7-day daily bars (focus vs distraction)
  const dailyBars = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDateString(today, -(6 - i));
    const s = byDate.get(date);
    const focusMins = completedFocus
      .filter((f) => getLocalDateString(new Date(f.startedAt), tz) === date)
      .reduce((acc, f) => acc + f.actualMinutes, 0);
    return {
      date,
      label: date.slice(5),
      distractionMinutes: s && s.dataSource !== 'unavailable' ? s.totalDistractionMinutes : 0,
      focusMinutes: focusMins,
      openings: s && s.dataSource !== 'unavailable' ? s.distractingOpenings : 0,
      dataSource: s?.dataSource ?? 'unavailable',
    };
  });

  // App breakdown (today if available, else 7-day aggregate)
  const appAgg = new Map<string, { appLabel: string; category: string; minutes: number; openings: number }>();
  const sourceSummaries = todayHasData && todaySummary ? [todaySummary] : availableSummaries.slice(0, 7);
  for (const s of sourceSummaries) {
    for (const a of s.appBreakdown ?? []) {
      const prev = appAgg.get(a.packageName) || {
        appLabel: a.appLabel,
        category: a.category,
        minutes: 0,
        openings: 0,
      };
      prev.minutes += a.minutes;
      prev.openings += a.openings;
      appAgg.set(a.packageName, prev);
    }
  }
  const appBreakdown = Array.from(appAgg.values()).sort((a, b) => b.minutes - a.minutes);

  // Weekly 4-week improvement graph
  const activeHabits = workspace.habits.filter((h) => !h.archivedAt);
  const weeklyTrend = Array.from({ length: 4 }, (_, wIdx) => {
    const weekOffset = 3 - wIdx;
    let eligible = 0;
    let done = 0;
    let focusSum = 0;
    let distSum = 0;
    let distDays = 0;
    for (let d = 0; d < 7; d++) {
      const date = shiftDateString(today, -(weekOffset * 7 + d));
      for (const h of activeHabits) {
        if (!isHabitEligibleOnDate(h, date)) continue;
        const log = workspace.habitLogs.find((l) => l.habitId === h.id && l.logDate === date);
        if (log?.status === 'planned_rest') continue;
        eligible++;
        if (log && (log.status === 'completed' || log.status === 'minimum_completed')) done++;
      }
      focusSum += completedFocus
        .filter((f) => getLocalDateString(new Date(f.startedAt), tz) === date)
        .reduce((acc, f) => acc + f.actualMinutes, 0);
      const ds = byDate.get(date);
      if (ds && ds.dataSource !== 'unavailable') {
        distSum += ds.totalDistractionMinutes;
        distDays++;
      }
    }
    return {
      label: weekOffset === 0 ? 'This Week' : `${weekOffset}w ago`,
      consistencyPercent: eligible > 0 ? Math.round((done / eligible) * 100) : 0,
      distractionMinutes: distDays > 0 ? distSum : null,
      focusMinutes: focusSum,
    };
  });

  const habitRiskPredictions = predictHabitRisks(workspace, today);
  const totalObservations =
    workspace.habitLogs.length +
    completedFocus.length +
    availableSummaries.length +
    (workspace.aiInterventionOutcomes?.length ?? 0);
  const confidenceTier = getConfidenceTier(totalObservations);

  // Evidence-backed behavioral insights (never fabricated!)
  const insights: BehavioralPatternInsight[] = [];

  if (confidenceTier === 'cold_start') {
    insights.push({
      id: 'cold-start',
      category: 'cold_start',
      title: 'Personal Learning In Progress',
      message: `Your AI coach is learning which strategies help you stay consistent (${totalObservations} personal observation${totalObservations === 1 ? '' : 's'} recorded so far).`,
      suggestion: 'Complete habits, log focus sessions, or enable optional Android Usage Access to unlock deeper pattern recognition.',
      sampleSize: totalObservations,
      confidence: confidenceTier,
    });
  }

  if (todayHasData && todaySummary && todaySummary.focusDistractionOpenings > 0) {
    insights.push({
      id: 'focus-interruptions',
      category: 'distraction',
      title: 'Interruptions During Planned Focus',
      message: `You opened distracting apps ${todaySummary.focusDistractionOpenings} time(s) during planned focus periods today (${todaySummary.focusDistractionMinutes}m total).`,
      suggestion:
        todaySummary.focusDistractionOpenings >= 4
          ? 'Consider trying shorter 25-minute focus blocks with a 5-minute intentional break.'
          : 'Starting with your phone face-down for the first 10 minutes often reduces early switches.',
      sampleSize: availableSummaries.length,
      confidence: getConfidenceTier(availableSummaries.length * 3),
    });
  }

  if (worstDistHour !== null && worstDistScore > 0) {
    insights.push({
      id: 'peak-distraction-window',
      category: 'timing',
      title: 'Peak Distraction Window Observed',
      message: `Recent distraction usage has been highest around ${formatHourRange(worstDistHour)} (${worstDistScore}m over the past 7 days).`,
      suggestion: 'Avoid scheduling your hardest study or coding task inside this high-distraction window when possible.',
      sampleSize: availableSummaries.length,
      confidence: getConfidenceTier(availableSummaries.length * 2),
    });
  }

  if (bestProdHour !== null && bestProdScore >= 15) {
    insights.push({
      id: 'best-productive-window',
      category: 'focus',
      title: 'Most Consistent Action Window',
      message: `Your recent habit completions and focus minutes have clustered around ${formatHourRange(bestProdHour)}.`,
      suggestion: `Consider placing your top priority mission near ${formatHourRange(bestProdHour)} to ride your natural momentum.`,
      sampleSize: workspace.habitLogs.length + completedFocus.length,
      confidence: getConfidenceTier(workspace.habitLogs.length + completedFocus.length),
    });
  }

  const highRisk = habitRiskPredictions.find((p) => p.riskLevel === 'high' && p.sampleDays >= 3);
  if (highRisk) {
    insights.push({
      id: `risk-${highRisk.habitId}`,
      category: 'habit_risk',
      title: `Habit Needing Friction Reduction: ${highRisk.habitName}`,
      message: `"${highRisk.habitName}" has an estimated ${Math.round(highRisk.completionProbability * 100)}% completion likelihood today based on ${highRisk.sampleDays} scheduled day(s).`,
      suggestion: 'Try a 2-minute minimum version or shift its scheduled time before dropping it.',
      sampleSize: highRisk.sampleDays,
      confidence: getConfidenceTier(highRisk.sampleDays),
    });
  }

  return {
    hasUsageData,
    todayDataSource: todaySummary?.dataSource ?? 'unavailable',
    todayMinutes: todayHasData && todaySummary ? todaySummary.totalDistractionMinutes : null,
    todayOpenings: todayHasData && todaySummary ? todaySummary.distractingOpenings : null,
    distractionsPerFocusHour,
    mostOpenedApp: appBreakdown[0]?.appLabel ?? todaySummary?.topDistractingApp ?? null,
    longestUninterruptedFocusMinutes,
    mostProductiveWindow: bestProdHour !== null ? formatHourRange(bestProdHour) : null,
    mostDistractedWindow: worstDistHour !== null ? formatHourRange(worstDistHour) : null,
    vsYesterdayDeltaMinutes,
    vsPreviousWeekAvgDeltaMinutes,
    hourlyHeatmap,
    dailyBars,
    appBreakdown,
    weeklyTrend,
    habitRiskPredictions,
    insights,
    totalObservations,
    confidenceTier,
  };
}
