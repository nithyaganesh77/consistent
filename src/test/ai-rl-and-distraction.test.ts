import { describe, expect, it } from 'vitest';
import {
  BANDIT_ACTION_MAP,
  BANDIT_FEATURE_DIM,
  buildContextVector,
  computeBoundedReward,
  createInitialBanditState,
  getPermittedActions,
  rollbackBanditModel,
  runBanditOfflineSimulation,
  selectInterventionAction,
  updateBanditModel,
  type BanditContextInput,
} from '@/lib/banditRl';
import {
  buildDistractionIntelligenceOverview,
  computeEwma,
  predictHabitRisks,
  trainOnlineLogisticRegression,
} from '@/lib/aiAnalytics';
import {
  answerCoachQuestion,
  buildDailyPersonalizedReport,
  buildWeeklyBehavioralSummary,
  COACH_PREDEFINED_QUESTIONS,
} from '@/lib/aiCoach';
import { DEFAULT_AI_PREFERENCES } from '@/lib/nativeAndroid';
import { createInitialWorkspace } from '@/store/AppContext';
import { shiftDateString } from '@/lib/timezone';

const BASE_CTX: BanditContextInput = {
  hourOfDay: 19,
  dayOfWeek: 3,
  recent7dCompletionRate: 0.55,
  recentDistractionOpenings: 7,
  recentFocusMinutesToday: 25,
  missedYesterday: false,
  energyLevel: 3,
  priorHelpfulRate: 0.6,
  inQuietHours: false,
  remindersSentToday: 1,
  maxRemindersPerDay: 5,
  easyModeAlreadyActive: false,
  hasFutureSelfMessages: true,
  hasCommitments: true,
};

describe('Contextual Multi-Armed Bandit Reinforcement Learning (LinUCB)', () => {
  it('builds bounded d=10 context features and enforces cold-start & notification budget guardrails', () => {
    const x = buildContextVector(BASE_CTX);
    expect(x).toHaveLength(BANDIT_FEATURE_DIM);
    for (const v of x) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }

    // Quiet hours + exhausted daily budget must strictly block notification interventions
    const restricted = getPermittedActions(
      { ...BASE_CTX, inQuietHours: true, remindersSentToday: 5, maxRemindersPerDay: 5 },
      DEFAULT_AI_PREFERENCES,
      25
    );
    for (const actionId of restricted) {
      expect(BANDIT_ACTION_MAP[actionId].isNotification).toBe(false);
    }

    // Cold-start restricts to safe actions only
    const coldStartActions = getPermittedActions(BASE_CTX, DEFAULT_AI_PREFERENCES, 2);
    for (const actionId of coldStartActions) {
      expect(BANDIT_ACTION_MAP[actionId].safeInColdStart).toBe(true);
    }

    // Disabling AI personalization forces take_no_action only
    const disabled = getPermittedActions(
      BASE_CTX,
      { ...DEFAULT_AI_PREFERENCES, aiPersonalizationEnabled: false },
      50
    );
    expect(disabled).toEqual(['take_no_action']);
  });

  it('bounds rewards in [-1, 1], prevents duplicate reward updates, snapshots versions, and supports rollback', () => {
    const high = computeBoundedReward({
      habitCompleted: true,
      focusCompleted: true,
      comebackCompleted: true,
      userFeedback: 'helpful',
    });
    expect(high.normalizedReward).toBeLessThanOrEqual(1);
    expect(high.normalizedReward).toBeGreaterThan(0);

    const low = computeBoundedReward({
      userFeedback: 'unhelpful',
      exceededNotificationBudget: true,
    });
    expect(low.normalizedReward).toBeGreaterThanOrEqual(-1);
    expect(low.normalizedReward).toBeLessThan(0);

    let state = createInitialBanditState();
    const snapshots = [];
    let lastDecisionEvent = null;

    for (let i = 0; i < 10; i++) {
      const sel = selectInterventionAction(state, BASE_CTX, DEFAULT_AI_PREFERENCES, () => 0.9);
      lastDecisionEvent = sel.event;
      const upd = updateBanditModel(state, sel.event, { habitCompleted: true, userFeedback: 'helpful' }, snapshots);
      expect(upd.duplicateIgnored).toBe(false);
      state = upd.nextState;
      if (upd.newSnapshot) snapshots.push(upd.newSnapshot);
    }

    expect(state.totalObservations).toBe(10);
    expect(snapshots.length).toBe(1);
    expect(state.modelVersion).toBe(2);

    // Duplicate outcome for the exact same decisionId must be ignored
    const dup = updateBanditModel(state, lastDecisionEvent!, { habitCompleted: true }, snapshots);
    expect(dup.duplicateIgnored).toBe(true);
    expect(dup.nextState.totalObservations).toBe(10);

    // Independent second user's model starts completely clean (zero shared state)
    const userBState = createInitialBanditState();
    expect(userBState.totalObservations).toBe(0);

    // Rollback to snapshot restores saved model cleanly
    const restored = rollbackBanditModel(snapshots, snapshots[0].versionNumber);
    expect(restored).not.toBeNull();
    expect(restored?.totalObservations).toBe(10);
  });

  it('outperforms fixed rule-based baseline in offline behavioral simulation with zero notification budget violations', () => {
    const sim = runBanditOfflineSimulation(400, 2026);
    expect(sim.episodes).toBe(400);
    expect(sim.notificationBudgetViolations).toBe(0);
    expect(sim.banditAvgReward).toBeGreaterThan(sim.baselineAvgReward);
    expect(sim.banditCompletionRate).toBeGreaterThan(sim.baselineCompletionRate);
  });
});

describe('AI Behavioral Analytics, Logistic Risk Model & Personalized Discipline Coach', () => {
  it('distinguishes unavailable distraction data from zero distractions and never fabricates usage stats', () => {
    const ws = createInitialWorkspace('u-ai-1', 'Aarav_AI', 'Aarav');
    const overview = buildDistractionIntelligenceOverview(ws, '2026-12-12');

    expect(overview.hasUsageData).toBe(false);
    expect(overview.todayDataSource).toBe('unavailable');
    expect(overview.todayMinutes).toBeNull();
    expect(overview.todayOpenings).toBeNull();
    expect(overview.confidenceTier).toBe('cold_start');

    const distAnswer = answerCoachQuestion('most_distracted', ws, overview, '2026-12-12');
    expect(distAnswer.answer.toLowerCase()).toContain('unavailable');
    expect(distAnswer.sampleSize).toBe(0);
  });

  it('trains online L2 logistic regression once >=14 observations accumulate and answers all 8 coach questions', () => {
    const ws = createInitialWorkspace('u-ai-2', 'Priya_AI', 'Priya');
    const today = '2026-12-12';
    ws.habits.push({
      id: 'h-study',
      userId: 'u-ai-2',
      name: 'Study Algorithms',
      icon: 'code',
      color: '#10b981',
      description: 'Daily coding prep',
      habitType: 'duration',
      targetValue: 60,
      targetUnit: 'minutes',
      difficulty: 'important',
      xpReward: 20,
      personalReason: 'Dream engineering role',
      posterCategory: 'coding-motivation',
      minimumVersion: '5 mins',
      isPriority: true,
      sortOrder: 0,
      frequencyType: 'daily',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTargetCount: 7,
      routineSlot: 'morning',
      plannedRestDays: [],
      scheduleVersions: [],
      createdAt: '2026-11-01T00:00:00Z',
    });

    for (let d = 20; d >= 1; d--) {
      const dateStr = shiftDateString(today, -d);
      ws.habitLogs.push({
        id: `log-${d}`,
        userId: 'u-ai-2',
        habitId: 'h-study',
        logDate: dateStr,
        status: d % 3 === 0 ? 'missed' : 'completed',
        actualValue: d % 3 === 0 ? 0 : 60,
        completedAt: `${dateStr}T08:15:00Z`,
        xpAwarded: d % 3 === 0 ? 0 : 20,
      });
    }

    const ewma = computeEwma([0, 1, 1, 1, 1]);
    expect(ewma).toBeGreaterThan(0.5);

    const w = trainOnlineLogisticRegression([
      { features: [1, 0, 1, 0.9, 1, 0.1], label: 1 },
      { features: [1, 1, 0, 0.1, 0, 0.9], label: 0 },
    ]);
    expect(w).toHaveLength(6);

    const risks = predictHabitRisks(ws, today);
    expect(risks).toHaveLength(1);
    expect(risks[0].modelUsed).toBe('online_logistic_regression');
    expect(risks[0].sampleDays).toBeGreaterThanOrEqual(20);

    const overview = buildDistractionIntelligenceOverview(ws, today);
    for (const q of COACH_PREDEFINED_QUESTIONS) {
      const ans = answerCoachQuestion(q.id, ws, overview, today);
      expect(ans.answer.length).toBeGreaterThan(20);
      expect(ans.suggestedAction.length).toBeGreaterThan(10);
    }

    const daily = buildDailyPersonalizedReport(ws, today);
    expect(daily.scheduledCount).toBe(1);
    expect(daily.observedDistractionMinutes).toBeNull();

    const weekly = buildWeeklyBehavioralSummary(ws, today);
    expect(weekly.headline.length).toBeGreaterThan(10);
  });
});
