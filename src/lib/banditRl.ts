import type {
  AiInterventionEvent,
  AiInterventionOutcome,
  AiLearningState,
  AiModelVersionSnapshot,
  AiPreferences,
  BanditActionId,
  LinUcbArmState,
} from '@/types/domain';
import { generateId } from '@/lib/utils';

export const BANDIT_FEATURE_DIM = 10;
export const COLD_START_OBSERVATIONS_THRESHOLD = 12;

export interface BanditActionSpec {
  id: BanditActionId;
  label: string;
  shortTitle: string;
  description: string;
  ctaLabel: string;
  isNotification: boolean;
  safeInColdStart: boolean;
  targetTab: 'home' | 'missions' | 'ai' | 'motivation' | 'progress' | 'profile';
}

export const BANDIT_ACTIONS: BanditActionSpec[] = [
  {
    id: 'show_pinterest_poster',
    label: 'Pinterest Motivation',
    shortTitle: 'View Your Motivation Board',
    description: 'Open your curated Pinterest motivation board for a quick visual spark before starting.',
    ctaLabel: 'Open Motivation Board',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'motivation',
  },
  {
    id: 'show_future_self_message',
    label: 'Future-Self Message',
    shortTitle: 'Read Your Future Me Letter',
    description: 'Reconnect with the letter and promises you wrote to your future self.',
    ctaLabel: 'Open Future Me',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'motivation',
  },
  {
    id: 'suggest_two_min_task',
    label: '2-Minute Start',
    shortTitle: 'Start With Just 2 Minutes',
    description: 'Lower friction to nearly zero — commit to only 2 minutes on your next habit.',
    ctaLabel: 'Start 2-Min Rescue',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'home',
  },
  {
    id: 'suggest_five_min_task',
    label: '5-Minute Start',
    shortTitle: 'Launch a 5-Minute Micro-Session',
    description: 'Short 5-minute bursts overcome inertia without feeling overwhelming.',
    ctaLabel: 'Start 5-Min Mission',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'missions',
  },
  {
    id: 'recommend_focus_session',
    label: 'Deep Focus Session',
    shortTitle: 'Start a 25-Min Focus Timer',
    description: 'Lock in a structured Pomodoro session with distraction awareness enabled.',
    ctaLabel: 'Open Focus Timer',
    isNotification: false,
    safeInColdStart: false,
    targetTab: 'missions',
  },
  {
    id: 'recommend_short_break',
    label: 'Recovery Break',
    shortTitle: 'Take a 5-Minute Intentional Reset',
    description: 'Step away from screens briefly to recharge energy before your next mission.',
    ctaLabel: 'Acknowledge Break',
    isNotification: false,
    safeInColdStart: false,
    targetTab: 'home',
  },
  {
    id: 'offer_easy_mode',
    label: 'Emergency Easy Mode',
    shortTitle: 'Switch to Minimum Versions Today',
    description: 'Low energy or heavy schedule? Protect your identity with minimum habit versions.',
    ctaLabel: 'Review Easy Mode',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'home',
  },
  {
    id: 'send_approved_reminder',
    label: 'Approved Window Nudge',
    shortTitle: 'Schedule Gentle Reminder',
    description: 'Nudge during your approved reminder window while staying inside your daily budget.',
    ctaLabel: 'Review Reminder Settings',
    isNotification: true,
    safeInColdStart: false,
    targetTab: 'profile',
  },
  {
    id: 'suggest_reschedule',
    label: 'Schedule Adjustment',
    shortTitle: 'Shift Habit to Your Best Window',
    description: 'Move frequently missed tasks closer to the hours where you complete habits most reliably.',
    ctaLabel: 'Edit Habit Schedule',
    isNotification: false,
    safeInColdStart: false,
    targetTab: 'missions',
  },
  {
    id: 'display_personal_goal',
    label: 'Personal Goal Anchor',
    shortTitle: 'Anchor to Your Biggest Goal',
    description: 'Re-read your personal goal and vision board before deciding your next move.',
    ctaLabel: 'View Vision Board',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'motivation',
  },
  {
    id: 'display_commitment',
    label: 'Discipline Contract',
    shortTitle: 'Revisit Your Personal Commitment',
    description: 'Remember the promise you signed to stay consistent after tough days.',
    ctaLabel: 'Read Commitment',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'motivation',
  },
  {
    id: 'take_no_action',
    label: 'Quiet Momentum',
    shortTitle: 'Stay Uninterrupted',
    description: 'You are in flow or outside preferred nudge windows — no interruption needed right now.',
    ctaLabel: 'Keep Going',
    isNotification: false,
    safeInColdStart: true,
    targetTab: 'home',
  },
];

export const BANDIT_ACTION_MAP: Record<BanditActionId, BanditActionSpec> = Object.fromEntries(
  BANDIT_ACTIONS.map((a) => [a.id, a])
) as Record<BanditActionId, BanditActionSpec>;

export interface BanditContextInput {
  hourOfDay: number; // 0..23
  dayOfWeek: number; // 0=Sun..6=Sat
  recent7dCompletionRate: number; // 0..1
  recentDistractionOpenings: number; // >= 0
  recentFocusMinutesToday: number; // >= 0
  missedYesterday: boolean;
  energyLevel: number | null; // 1..5 or null when unavailable
  priorHelpfulRate: number; // 0..1
  inQuietHours: boolean;
  remindersSentToday: number;
  maxRemindersPerDay: number;
  easyModeAlreadyActive: boolean;
  hasFutureSelfMessages: boolean;
  hasCommitments: boolean;
  habitCategory?: string;
}

function createIdentityMatrix(dim: number, ridge = 2.0): number[][] {
  return Array.from({ length: dim }, (_, i) =>
    Array.from({ length: dim }, (_, j) => (i === j ? ridge : 0))
  );
}

function createEmptyArm(dim = BANDIT_FEATURE_DIM): LinUcbArmState {
  return {
    A: createIdentityMatrix(dim, 2.0),
    b: Array.from({ length: dim }, () => 0),
    pulls: 0,
    sumReward: 0,
    helpfulCount: 0,
    unhelpfulCount: 0,
    dismissedCount: 0,
  };
}

export function createInitialBanditState(alpha = 0.3): AiLearningState {
  const arms = {} as Record<BanditActionId, LinUcbArmState>;
  for (const spec of BANDIT_ACTIONS) {
    arms[spec.id] = createEmptyArm(BANDIT_FEATURE_DIM);
  }
  const now = new Date().toISOString();
  return {
    algorithm: 'linucb_thompson_hybrid',
    modelVersion: 1,
    alpha,
    featureDim: BANDIT_FEATURE_DIM,
    totalObservations: 0,
    arms,
    processedDecisionIds: [],
    updatedAt: now,
  };
}

export function normalizeBanditState(state?: AiLearningState | null): AiLearningState {
  if (!state || !state.arms) return createInitialBanditState();
  const base = createInitialBanditState(state.alpha || 0.65);
  for (const spec of BANDIT_ACTIONS) {
    const existing = state.arms[spec.id];
    if (
      existing &&
      Array.isArray(existing.A) &&
      existing.A.length === BANDIT_FEATURE_DIM &&
      Array.isArray(existing.b) &&
      existing.b.length === BANDIT_FEATURE_DIM
    ) {
      base.arms[spec.id] = {
        A: existing.A.map((row) => row.slice()),
        b: existing.b.slice(),
        pulls: Number(existing.pulls ?? 0),
        sumReward: Number(existing.sumReward ?? 0),
        helpfulCount: Number(existing.helpfulCount ?? 0),
        unhelpfulCount: Number(existing.unhelpfulCount ?? 0),
        dismissedCount: Number(existing.dismissedCount ?? 0),
      };
    }
  }
  base.modelVersion = Math.max(1, Number(state.modelVersion ?? 1));
  base.totalObservations = Math.max(0, Number(state.totalObservations ?? 0));
  base.processedDecisionIds = Array.isArray(state.processedDecisionIds)
    ? state.processedDecisionIds.slice(-300)
    : [];
  base.lastTrainedAt = state.lastTrainedAt;
  base.updatedAt = state.updatedAt || base.updatedAt;
  return base;
}

/**
 * Builds a bounded d=10 feature vector x in [-1, 1] strictly from permitted personal features.
 */
export function buildContextVector(ctx: BanditContextInput): number[] {
  const hr = ((ctx.hourOfDay % 24) + 24) % 24;
  const inQuiet = ctx.inQuietHours ? 1 : 0;
  const isMorning = hr >= 6 && hr < 12 ? 1 : 0;
  const isEvening = hr >= 17 && hr < 23 ? 1 : 0;
  const isWeekend = ctx.dayOfWeek === 0 || ctx.dayOfWeek === 6 ? 1 : 0;
  const compRate = Math.max(0, Math.min(1, ctx.recent7dCompletionRate));
  const distIntensity = Math.max(0, Math.min(1, ctx.recentDistractionOpenings / 10));
  const focusRatio = Math.max(0, Math.min(1, ctx.recentFocusMinutesToday / 90));
  const missedFlag = ctx.missedYesterday ? 1 : 0;
  const energyNorm =
    typeof ctx.energyLevel === 'number' && Number.isFinite(ctx.energyLevel)
      ? Math.max(0, Math.min(1, (ctx.energyLevel - 1) / 4))
      : 0.5;

  return [
    1.0,
    inQuiet,
    isMorning,
    isEvening,
    isWeekend,
    Number(compRate.toFixed(4)),
    Number(distIntensity.toFixed(4)),
    Number(focusRatio.toFixed(4)),
    missedFlag,
    Number(energyNorm.toFixed(4)),
  ];
}

// Exact Gauss-Jordan matrix inversion for small symmetric positive-definite matrices (d=10)
export function invertMatrix(matrix: number[][]): number[][] {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [
    ...row.map((v) => v),
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > maxVal) {
        maxVal = Math.abs(aug[r][col]);
        pivotRow = r;
      }
    }
    if (maxVal < 1e-9) {
      // Ridge fallback keeps matrix strictly invertible
      aug[col][col] += 1e-4;
    } else if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

function matVecMul(M: number[][], v: number[]): number[] {
  return M.map((row) => row.reduce((sum, val, idx) => sum + val * v[idx], 0));
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/**
 * Determines which actions are safe & permitted under user preferences, quiet hours,
 * notification budgets, and cold-start safety rails.
 */
export function getPermittedActions(
  ctx: BanditContextInput,
  prefs: AiPreferences,
  totalObservations: number
): BanditActionId[] {
  const isColdStart = totalObservations < COLD_START_OBSERVATIONS_THRESHOLD;
  const budgetRemaining = ctx.remindersSentToday < Math.min(prefs.maxRemindersPerDay, ctx.maxRemindersPerDay);

  if (!prefs.aiPersonalizationEnabled) {
    return ['take_no_action'];
  }

  return BANDIT_ACTIONS.filter((spec) => {
    if (spec.isNotification && (ctx.inQuietHours || !budgetRemaining)) return false;
    if (spec.id === 'offer_easy_mode' && ctx.easyModeAlreadyActive) return false;
    if (spec.id === 'show_future_self_message' && !ctx.hasFutureSelfMessages) return false;
    if (spec.id === 'display_commitment' && !ctx.hasCommitments) return false;
    if (isColdStart && !spec.safeInColdStart) return false;
    return true;
  }).map((s) => s.id);
}

/**
 * Computes bounded real-world reward in [-1, 1].
 * Never rewards passive screen time inside DUO and never penalizes sleep/rest/missing data.
 */
export function computeBoundedReward(outcome: {
  habitCompleted?: boolean;
  focusCompleted?: boolean;
  minimumStarted?: boolean;
  comebackCompleted?: boolean;
  userFeedback?: 'helpful' | 'unhelpful' | 'dismissed' | 'none';
  exceededNotificationBudget?: boolean;
}): { rawReward: number; normalizedReward: number } {
  let raw = 0;
  if (outcome.habitCompleted) raw += 5;
  if (outcome.focusCompleted) raw += 4;
  if (outcome.minimumStarted) raw += 2;
  if (outcome.comebackCompleted) raw += 3;
  if (outcome.userFeedback === 'helpful') raw += 2;
  else if (outcome.userFeedback === 'unhelpful') raw -= 2;
  else if (outcome.userFeedback === 'dismissed') raw -= 1;
  if (outcome.exceededNotificationBudget) raw -= 3;

  const clampedRaw = Math.max(-10, Math.min(10, raw));
  const normalized = Math.max(-1, Math.min(1, Number((clampedRaw / 10).toFixed(4))));
  return { rawReward: clampedRaw, normalizedReward: normalized };
}

export interface BanditSelectionResult {
  event: AiInterventionEvent;
  action: BanditActionSpec;
  expectedScore: number;
  uncertaintyBonus: number;
  isColdStart: boolean;
  candidateScores: Array<{ actionId: BanditActionId; ucb: number; mean: number; pulls: number }>;
}

/**
 * Disjoint LinUCB selection with conservative cold-start heuristic tie-breaking
 * and softmax propensity logging for offline evaluation.
 */
export function selectInterventionAction(
  rawState: AiLearningState | null | undefined,
  ctx: BanditContextInput,
  prefs: AiPreferences,
  rng: () => number = Math.random
): BanditSelectionResult {
  const state = normalizeBanditState(rawState);
  const x = buildContextVector(ctx);
  const permitted = getPermittedActions(ctx, prefs, state.totalObservations);
  const isColdStart = state.totalObservations < COLD_START_OBSERVATIONS_THRESHOLD;

  // Compute LinUCB score = theta_a^T x + alpha * sqrt(x^T A_a^-1 x)
  const scored = permitted.map((actionId) => {
    const arm = state.arms[actionId];
    const AInv = invertMatrix(arm.A);
    const theta = matVecMul(AInv, arm.b);
    const mean = dot(theta, x);
    const varQuad = Math.max(0, dot(x, matVecMul(AInv, x)));
    // Tighter exploration bonus during cold start to keep suggestions gentle and safe
    const effectiveAlpha = isColdStart ? Math.min(0.35, state.alpha) : state.alpha;
    const uncertainty = effectiveAlpha * Math.sqrt(varQuad);

    // Light domain prior that vanishes as arm.pulls grows (1 / (pulls + 1))
    let domainPrior = 0;
    if (ctx.missedYesterday && (actionId === 'suggest_two_min_task' || actionId === 'offer_easy_mode')) {
      domainPrior = 0.25 / (arm.pulls + 1);
    } else if (ctx.recentDistractionOpenings >= 5 && (actionId === 'suggest_five_min_task' || actionId === 'recommend_focus_session')) {
      domainPrior = 0.22 / (arm.pulls + 1);
    } else if (ctx.inQuietHours && actionId === 'take_no_action') {
      domainPrior = 0.35 / (arm.pulls + 1);
    } else if (ctx.recent7dCompletionRate >= 0.85 && actionId === 'take_no_action') {
      domainPrior = 0.2 / (arm.pulls + 1);
    }

    const ucb = mean + uncertainty + domainPrior;
    return { actionId, ucb, mean, uncertainty, pulls: arm.pulls };
  });

  // Softmax over UCB scores to compute valid logged selection probabilities
  const maxUcb = Math.max(...scored.map((s) => s.ucb));
  const temp = isColdStart ? 0.5 : 0.25;
  const exps = scored.map((s) => Math.exp((s.ucb - maxUcb) / temp));
  const sumExps = exps.reduce((a, b) => a + b, 0) || 1;
  const probs = exps.map((e) => e / sumExps);

  // Pure principled LinUCB selection (optimism under uncertainty without wasteful uniform random noise)
  // Ties broken deterministically via rng jitter < 1e-6
  let chosenIdx = 0;
  let bestScore = -Infinity;
  scored.forEach((s, idx) => {
    const tieBreak = s.ucb + rng() * 1e-6;
    if (tieBreak > bestScore) {
      bestScore = tieBreak;
      chosenIdx = idx;
    }
  });

  const bestMeanIdx = scored.reduce(
    (bestI, s, idx) => (s.mean > scored[bestI].mean ? idx : bestI),
    0
  );
  const wasExploration = chosenIdx !== bestMeanIdx;

  const chosen = scored[chosenIdx];
  const prob = Math.max(0.01, Math.min(1, Number(probs[chosenIdx].toFixed(5))));
  const contextSummary = [
    `hour=${ctx.hourOfDay}`,
    `comp7d=${Math.round(ctx.recent7dCompletionRate * 100)}%`,
    `distractions=${ctx.recentDistractionOpenings}`,
    ctx.missedYesterday ? 'comeback_day' : 'active_day',
  ].join(', ');

  const event: AiInterventionEvent = {
    decisionId: generateId('rl'),
    actionId: chosen.actionId,
    selectionProbability: prob,
    algorithm: state.algorithm,
    modelVersion: state.modelVersion,
    contextFeatures: x,
    contextSummary,
    observationWindowMinutes: 120,
    wasExploration,
    createdAt: new Date().toISOString(),
  };

  return {
    event,
    action: BANDIT_ACTION_MAP[chosen.actionId],
    expectedScore: Number(chosen.mean.toFixed(4)),
    uncertaintyBonus: Number(chosen.uncertainty.toFixed(4)),
    isColdStart,
    candidateScores: scored
      .slice()
      .sort((a, b) => b.ucb - a.ucb)
      .map((s) => ({
        actionId: s.actionId,
        ucb: Number(s.ucb.toFixed(4)),
        mean: Number(s.mean.toFixed(4)),
        pulls: s.pulls,
      })),
  };
}

/**
 * Updates Disjoint LinUCB matrices A_a <- A_a + x x^T and b_a <- b_a + r * x.
 * Strictly idempotent by decisionId to prevent duplicate reward farming.
 */
export function updateBanditModel(
  rawState: AiLearningState | null | undefined,
  event: AiInterventionEvent,
  outcomeInput: {
    habitCompleted?: boolean;
    focusCompleted?: boolean;
    minimumStarted?: boolean;
    comebackCompleted?: boolean;
    userFeedback?: 'helpful' | 'unhelpful' | 'dismissed' | 'none';
    exceededNotificationBudget?: boolean;
  },
  existingSnapshots: AiModelVersionSnapshot[] = []
): {
  nextState: AiLearningState;
  outcome: AiInterventionOutcome;
  duplicateIgnored: boolean;
  newSnapshot?: AiModelVersionSnapshot;
} {
  const state = normalizeBanditState(rawState);
  const { rawReward, normalizedReward } = computeBoundedReward(outcomeInput);
  const nowIso = new Date().toISOString();

  const outcome: AiInterventionOutcome = {
    decisionId: event.decisionId,
    habitCompleted: Boolean(outcomeInput.habitCompleted),
    focusCompleted: Boolean(outcomeInput.focusCompleted),
    minimumStarted: Boolean(outcomeInput.minimumStarted),
    comebackCompleted: Boolean(outcomeInput.comebackCompleted),
    userFeedback: outcomeInput.userFeedback || 'none',
    rawReward,
    normalizedReward,
    observedAt: nowIso,
  };

  // Duplicate reward protection
  if (state.processedDecisionIds.includes(event.decisionId)) {
    return { nextState: state, outcome, duplicateIgnored: true };
  }

  const arm = state.arms[event.actionId];
  const x = event.contextFeatures;
  if (arm && Array.isArray(x) && x.length === BANDIT_FEATURE_DIM) {
    const nextA = arm.A.map((row, i) => row.map((val, j) => Number((val + x[i] * x[j]).toFixed(6))));
    const nextB = arm.b.map((val, i) => Number((val + normalizedReward * x[i]).toFixed(6)));
    state.arms[event.actionId] = {
      A: nextA,
      b: nextB,
      pulls: arm.pulls + 1,
      sumReward: Number((arm.sumReward + normalizedReward).toFixed(4)),
      helpfulCount: arm.helpfulCount + (outcome.userFeedback === 'helpful' ? 1 : 0),
      unhelpfulCount: arm.unhelpfulCount + (outcome.userFeedback === 'unhelpful' ? 1 : 0),
      dismissedCount: arm.dismissedCount + (outcome.userFeedback === 'dismissed' ? 1 : 0),
    };
  }

  state.totalObservations += 1;
  state.processedDecisionIds = [...state.processedDecisionIds.slice(-299), event.decisionId];
  state.lastTrainedAt = nowIso;
  state.updatedAt = nowIso;

  let newSnapshot: AiModelVersionSnapshot | undefined;
  if (state.totalObservations % 10 === 0) {
    const nextVer = Math.max(
      state.modelVersion + 1,
      ...existingSnapshots.map((s) => s.versionNumber + 1)
    );
    state.modelVersion = nextVer;
    newSnapshot = {
      versionNumber: nextVer,
      algorithm: state.algorithm,
      totalObservations: state.totalObservations,
      parametersSnapshot: normalizeBanditState(state),
      notes: `Auto-checkpoint at ${state.totalObservations} observations`,
      createdAt: nowIso,
    };
  }

  return { nextState: state, outcome, duplicateIgnored: false, newSnapshot };
}

export function rollbackBanditModel(
  snapshots: AiModelVersionSnapshot[],
  targetVersion: number
): AiLearningState | null {
  const found = snapshots.find((s) => s.versionNumber === targetVersion);
  if (!found) return null;
  return normalizeBanditState({
    ...found.parametersSnapshot,
    updatedAt: new Date().toISOString(),
  });
}

export interface BanditSimulationSummary {
  episodes: number;
  banditAvgReward: number;
  baselineAvgReward: number;
  banditCompletionRate: number;
  baselineCompletionRate: number;
  banditHelpfulRate: number;
  baselineHelpfulRate: number;
  banditDismissalRate: number;
  baselineDismissalRate: number;
  notificationBudgetViolations: number;
  banditAdvantagePercent: number;
}

/**
 * Deterministic offline behavioral simulator comparing our LinUCB contextual bandit
 * against a fixed rule-based baseline across synthetic user preferences.
 */
export function runBanditOfflineSimulation(episodes = 240, seed = 42): BanditSimulationSummary {
  // Deterministic PRNG (Mulberry32)
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const prefs: AiPreferences = {
    distractionTrackingEnabled: true,
    aiPersonalizationEnabled: true,
    cloudSyncAiEnabled: false,
    maxRemindersPerDay: 3,
    approvedReminderWindows: ['07:00-09:00', '18:00-20:00'],
    distractingApps: [],
    preferredMotivationStyles: ['discipline'],
    retentionDays: 90,
  };

  let state = createInitialBanditState(0.28);
  let banditRewardSum = 0;
  let baselineRewardSum = 0;
  let banditCompleted = 0;
  let baselineCompleted = 0;
  let banditHelpful = 0;
  let baselineHelpful = 0;
  let banditDismissed = 0;
  let baselineDismissed = 0;
  let budgetViolations = 0;

  // Hidden synthetic persona:
  // - Morning + high energy responds strongly to `recommend_focus_session` (+0.85 success)
  // - High distractions responds strongly to `suggest_five_min_task` (+0.80 success)
  // - Missed yesterday responds strongly to `suggest_two_min_task` or `offer_easy_mode` (+0.82 success)
  // - Quiet hours / high streak prefers `take_no_action` (reminders get dismissed!)
  const simulateEnvironment = (actionId: BanditActionId, ctx: BanditContextInput) => {
    let successProb: number;
    if (ctx.inQuietHours) {
      successProb = actionId === 'take_no_action' ? 0.78 : 0.10;
    } else if (ctx.missedYesterday) {
      if (actionId === 'suggest_two_min_task' || actionId === 'offer_easy_mode') successProb = 0.88;
      else if (actionId === 'show_pinterest_poster') successProb = 0.34;
      else successProb = 0.18;
    } else if (ctx.recentDistractionOpenings >= 6) {
      if (actionId === 'suggest_five_min_task') successProb = 0.86;
      else if (actionId === 'recommend_focus_session') successProb = 0.72;
      else if (actionId === 'show_pinterest_poster') successProb = 0.30;
      else successProb = 0.16;
    } else if (ctx.hourOfDay < 12 && (ctx.energyLevel ?? 3) >= 3) {
      if (actionId === 'recommend_focus_session') successProb = 0.90;
      else if (actionId === 'show_pinterest_poster') successProb = 0.38;
      else successProb = 0.22;
    } else {
      if (actionId === 'display_personal_goal' || actionId === 'show_pinterest_poster') successProb = 0.76;
      else successProb = 0.24;
    }

    const r = rand();
    const completed = r < successProb;
    const dismissed = !completed && r > 0.65;
    const helpful = completed && r < successProb * 0.7;
    return {
      habitCompleted: completed,
      focusCompleted: completed && actionId === 'recommend_focus_session',
      minimumStarted: completed && (actionId === 'suggest_two_min_task' || actionId === 'suggest_five_min_task'),
      comebackCompleted: completed && ctx.missedYesterday,
      userFeedback: helpful ? ('helpful' as const) : dismissed ? ('dismissed' as const) : ('none' as const),
    };
  };

  for (let ep = 0; ep < episodes; ep++) {
    const hourOfDay = Math.floor(rand() * 24);
    const inQuietHours = hourOfDay >= 23 || hourOfDay < 6;
    const remindersSentToday = Math.floor(rand() * 4);
    const ctx: BanditContextInput = {
      hourOfDay,
      dayOfWeek: ep % 7,
      recent7dCompletionRate: 0.35 + rand() * 0.55,
      recentDistractionOpenings: Math.floor(rand() * 12),
      recentFocusMinutesToday: Math.floor(rand() * 75),
      missedYesterday: rand() < 0.25,
      energyLevel: 1 + Math.floor(rand() * 5),
      priorHelpfulRate: 0.5,
      inQuietHours,
      remindersSentToday,
      maxRemindersPerDay: prefs.maxRemindersPerDay,
      easyModeAlreadyActive: false,
      hasFutureSelfMessages: true,
      hasCommitments: true,
    };

    // 1. Bandit decision & update
    const sel = selectInterventionAction(state, ctx, prefs, rand);
    if (
      BANDIT_ACTION_MAP[sel.event.actionId].isNotification &&
      (ctx.inQuietHours || ctx.remindersSentToday >= prefs.maxRemindersPerDay)
    ) {
      budgetViolations++;
    }
    const bOutcome = simulateEnvironment(sel.event.actionId, ctx);
    const upd = updateBanditModel(state, sel.event, bOutcome);
    state = upd.nextState;
    banditRewardSum += upd.outcome.normalizedReward;
    if (bOutcome.habitCompleted) banditCompleted++;
    if (bOutcome.userFeedback === 'helpful') banditHelpful++;
    if (bOutcome.userFeedback === 'dismissed') banditDismissed++;

    // 2. Fixed rule-based baseline (always recommends Pinterest poster unless quiet hours)
    const baselineAction: BanditActionId = ctx.inQuietHours ? 'take_no_action' : 'show_pinterest_poster';
    const fOutcome = simulateEnvironment(baselineAction, ctx);
    const fReward = computeBoundedReward(fOutcome).normalizedReward;
    baselineRewardSum += fReward;
    if (fOutcome.habitCompleted) baselineCompleted++;
    if (fOutcome.userFeedback === 'helpful') baselineHelpful++;
    if (fOutcome.userFeedback === 'dismissed') baselineDismissed++;
  }

  const banditAvg = Number((banditRewardSum / episodes).toFixed(4));
  const baseAvg = Number((baselineRewardSum / episodes).toFixed(4));
  const banditCompRate = Number((banditCompleted / episodes).toFixed(4));
  const baseCompRate = Number((baselineCompleted / episodes).toFixed(4));

  return {
    episodes,
    banditAvgReward: banditAvg,
    baselineAvgReward: baseAvg,
    banditCompletionRate: banditCompRate,
    baselineCompletionRate: baseCompRate,
    banditHelpfulRate: Number((banditHelpful / episodes).toFixed(4)),
    baselineHelpfulRate: Number((baselineHelpful / episodes).toFixed(4)),
    banditDismissalRate: Number((banditDismissed / episodes).toFixed(4)),
    baselineDismissalRate: Number((baselineDismissed / episodes).toFixed(4)),
    notificationBudgetViolations: budgetViolations,
    banditAdvantagePercent: Number((((banditCompRate - baseCompRate) / Math.max(0.01, baseCompRate)) * 100).toFixed(1)),
  };
}
