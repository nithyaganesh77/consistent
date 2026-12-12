import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  ShieldCheck,
  Sparkles,
  Activity,
  FileBarChart2,
  SlidersHorizontal,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  CheckCircle2,
  X,
  RotateCcw,
  Trash2,
  Smartphone,
  Clock,
  HelpCircle,
  AlertTriangle,
  Bell,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts';
import { useApp } from '@/store/AppContext';
import { Badge, Button, Card, Input, Switch } from '@/components/ui/Primitives';
import { buildDistractionIntelligenceOverview } from '@/lib/aiAnalytics';
import {
  answerCoachQuestion,
  buildAdaptiveReminderSuggestions,
  buildDailyPersonalizedReport,
  buildWeeklyBehavioralSummary,
  COACH_PREDEFINED_QUESTIONS,
  type CoachQuestionId,
} from '@/lib/aiCoach';
import {
  BANDIT_ACTION_MAP,
  COLD_START_OBSERVATIONS_THRESHOLD,
  normalizeBanditState,
  type BanditSelectionResult,
} from '@/lib/banditRl';
import {
  checkAndroidUsagePermission,
  DEFAULT_AI_PREFERENCES,
  isNativeAndroid,
  loadInstalledAndroidApps,
  openAndroidUsageAccessSettings,
} from '@/lib/nativeAndroid';
import { UsageAccessDisclosureModal } from '@/components/modals/UsageAccessDisclosureModal';
import { UpgradeProModal } from '@/components/modals/UpgradeProModal';
import type { AppClassification } from '@/types/domain';

type AiSubTab = 'coach' | 'distractions' | 'reports' | 'controls';

export function AiInsightsPage() {
  const {
    workspace,
    todayDate,
    setActiveTab,
    updateAiPreferences,
    refreshDistractionSummary,
    recordManualDistractionReport,
    requestBanditRecommendation,
    recordBanditFeedback,
    rollbackAiModel,
    resetAiLearningModel,
    clearDistractionHistory,
    isPro,
    pushToast,
  } = useApp();

  const [subTab, setSubTab] = useState<AiSubTab>('coach');
  const [selectedQuestion, setSelectedQuestion] = useState<CoachQuestionId>('focus_today');
  const [activeRec, setActiveRec] = useState<BanditSelectionResult | null>(null);
  const [usageGranted, setUsageGranted] = useState<boolean>(false);
  const [refreshingStats, setRefreshingStats] = useState(false);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  // Manual distraction entry (for Web/PWA or non-phone interruptions)
  const [manualApp, setManualApp] = useState('Instagram / Social Media');
  const [manualMins, setManualMins] = useState('15');
  const [manualOpens, setManualOpens] = useState('3');
  const [manualDuringFocus, setManualDuringFocus] = useState(false);

  const isAndroid = isNativeAndroid();

  useEffect(() => {
    if (!isAndroid) return;
    void checkAndroidUsagePermission().then((res) => setUsageGranted(res.granted));
  }, [isAndroid]);

  const aiPrefs = workspace?.aiPreferences ?? DEFAULT_AI_PREFERENCES;
  const rlState = useMemo(() => normalizeBanditState(workspace?.aiLearningState), [workspace?.aiLearningState]);

  const overview = useMemo(
    () => (workspace ? buildDistractionIntelligenceOverview(workspace, todayDate) : null),
    [workspace, todayDate]
  );

  const coachAnswer = useMemo(
    () => (workspace && overview ? answerCoachQuestion(selectedQuestion, workspace, overview, todayDate) : null),
    [selectedQuestion, workspace, overview, todayDate]
  );

  const dailyReport = useMemo(
    () => (workspace ? buildDailyPersonalizedReport(workspace, todayDate) : null),
    [workspace, todayDate]
  );

  const weeklySummary = useMemo(
    () => (workspace ? buildWeeklyBehavioralSummary(workspace, todayDate) : null),
    [workspace, todayDate]
  );

  const adaptiveReminderHints = useMemo(
    () => (workspace ? buildAdaptiveReminderSuggestions(workspace, todayDate) : []),
    [workspace, todayDate]
  );

  if (!workspace || !overview || !coachAnswer || !dailyReport || !weeklySummary) return null;

  const isColdStart = rlState.totalObservations < COLD_START_OBSERVATIONS_THRESHOLD;
  const learningProgressPct = Math.min(
    100,
    Math.round((rlState.totalObservations / COLD_START_OBSERVATIONS_THRESHOLD) * 100)
  );

  const handleGetRecommendation = async () => {
    const rec = await requestBanditRecommendation();
    setActiveRec(rec);
  };

  const handleFeedback = async (
    kind: 'completed' | 'helpful' | 'unhelpful' | 'dismissed'
  ) => {
    if (!activeRec) return;
    await recordBanditFeedback(activeRec.event.decisionId, {
      habitCompleted: kind === 'completed',
      minimumStarted: kind === 'completed',
      userFeedback: kind === 'completed' ? 'helpful' : kind,
    });
    setActiveRec(null);
  };

  const handleRefreshAndroidStats = async () => {
    setRefreshingStats(true);
    try {
      const perm = await checkAndroidUsagePermission();
      setUsageGranted(perm.granted);
      if (!perm.granted) {
        pushToast('Usage Access Not Granted', 'Enable Usage Access in Android Settings first.', 'amber');
        return;
      }
      await refreshDistractionSummary();
      pushToast('Usage Summary Updated', 'Today’s on-device distraction summary refreshed cleanly.');
    } finally {
      setRefreshingStats(false);
    }
  };

  const handleUpdateAppClass = async (pkg: string, nextClass: AppClassification) => {
    const updated = aiPrefs.distractingApps.map((a) =>
      a.packageName === pkg ? { ...a, classification: nextClass } : a
    );
    await updateAiPreferences({ distractingApps: updated });
  };

  const handleLoadAndroidApps = async () => {
    const apps = await loadInstalledAndroidApps();
    const mergedMap = new Map(aiPrefs.distractingApps.map((a) => [a.packageName, a]));
    for (const a of apps) {
      if (!mergedMap.has(a.packageName)) mergedMap.set(a.packageName, a);
    }
    await updateAiPreferences({ distractingApps: Array.from(mergedMap.values()).slice(0, 60) });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-purple-400" />
            <h1 className="font-display text-2xl font-bold tracking-tight">AI Insights & Coach</h1>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Personalized behavioral learning coach powered by on-device statistics & contextual bandit RL. Strictly private — never shared with your friend.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge tone={isColdStart ? 'amber' : 'purple'}>
            {isColdStart
              ? `Learning (${rlState.totalObservations}/${COLD_START_OBSERVATIONS_THRESHOLD})`
              : `Model v${rlState.modelVersion} • ${rlState.totalObservations} obs`}
          </Badge>
          <Badge tone="emerald">
            <ShieldCheck className="h-3 w-3 mr-1" /> Private On-Device
          </Badge>
          {!isPro && (
            <Button size="sm" variant="purple" onClick={() => setUpgradeOpen(true)}>
              Upgrade to Pro
            </Button>
          )}
        </div>
      </div>
      <UpgradeProModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
      <UsageAccessDisclosureModal
        open={disclosureOpen}
        onConsent={async () => {
          setDisclosureOpen(false);
          await updateAiPreferences({ distractionTrackingEnabled: true });
          await openAndroidUsageAccessSettings();
        }}
        onDecline={() => {
          setDisclosureOpen(false);
          pushToast('Usage Access Declined', 'Core DUO features remain 100% available without Usage Access.');
        }}
      />

      {/* Sub-navigation */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-zinc-900/90 p-1.5 border border-white/10">
        {[
          { id: 'coach', label: 'AI Coach', icon: Sparkles },
          { id: 'distractions', label: 'Distractions', icon: Activity },
          { id: 'reports', label: 'Reports', icon: FileBarChart2 },
          { id: 'controls', label: 'Privacy & Apps', icon: SlidersHorizontal },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as AiSubTab)}
              className={`h-10 rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/20' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: AI COACH & REINFORCEMENT LEARNING ==================== */}
      {subTab === 'coach' && (
        <div className="space-y-4">
          {/* Cold-start / Learning Status Banner */}
          <Card className="border-purple-500/30 bg-gradient-to-br from-purple-950/30 via-zinc-900/90 to-emerald-950/20 space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-purple-400" />
                  <h2 className="font-display font-bold text-base">
                    {isColdStart
                      ? 'Your AI coach is learning which strategies help you stay consistent.'
                      : 'Personalized Discipline Policy Active (LinUCB Contextual Bandit)'}
                  </h2>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {isColdStart
                    ? 'Conservative safe defaults are active while DUO observes your real habit completions, focus sessions, and intervention ratings. No fabricated predictions.'
                    : `Personal contextual bandit trained on ${rlState.totalObservations} verified outcome(s). Respects quiet hours and your ${aiPrefs.maxRemindersPerDay}/day notification budget.`}
                </p>
              </div>
              <Button size="sm" variant="purple" onClick={() => void handleGetRecommendation()}>
                <Brain className="h-3.5 w-3.5" /> Ask Coach for Next Action
              </Button>
            </div>

            {isColdStart && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Personal learning observations</span>
                  <span>{rlState.totalObservations} / {COLD_START_OBSERVATIONS_THRESHOLD} baseline outcomes</span>
                </div>
                <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-emerald-500 transition-all duration-300"
                    style={{ width: `${Math.max(6, learningProgressPct)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Active Contextual Bandit Recommendation Card */}
            {activeRec && (
              <div className="rounded-2xl border border-emerald-500/30 bg-zinc-950/80 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge tone="emerald">{activeRec.action.label}</Badge>
                      <span className="text-[11px] text-zinc-400">
                        {activeRec.event.wasExploration ? 'Safe Exploration' : 'Best Contextual Match'} • p=
                        {Math.round(activeRec.event.selectionProbability * 100)}%
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-base mt-1.5">{activeRec.action.shortTitle}</h3>
                    <p className="text-xs text-zinc-300 mt-0.5">{activeRec.action.description}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss recommendation"
                    onClick={() => void handleFeedback('dismissed')}
                    className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    onClick={() => {
                      const target = activeRec.action.targetTab;
                      void handleFeedback('completed');
                      if (target !== 'ai') setActiveTab(target);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> {activeRec.action.ctaLabel} (+5)
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void handleFeedback('helpful')}>
                    <ThumbsUp className="h-3.5 w-3.5 text-emerald-400" /> Helpful (+2)
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void handleFeedback('unhelpful')}>
                    <ThumbsDown className="h-3.5 w-3.5 text-rose-400" /> Not Helpful (-2)
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Interactive Predefined Q&A Coach */}
          <Card className="space-y-3">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display font-bold text-base">Ask Your Behavioral Coach</h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COACH_PREDEFINED_QUESTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedQuestion(q.id)}
                  className={`px-3 py-1.5 rounded-full text-xs border transition-all cursor-pointer ${
                    selectedQuestion === q.id
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200 font-medium'
                      : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {q.question}
                </button>
              ))}
            </div>

            <div className="rounded-xl bg-zinc-900/90 border border-white/10 p-4 space-y-2">
              <div className="text-xs font-semibold text-purple-300">{coachAnswer.question}</div>
              <p className="text-sm text-zinc-100 leading-relaxed">{coachAnswer.answer}</p>
              <div className="text-xs text-emerald-300 pt-1">
                <strong>Next step:</strong> {coachAnswer.suggestedAction}
              </div>
              <div className="text-[11px] text-zinc-500 flex items-center justify-between pt-1 border-t border-white/5">
                <span>{coachAnswer.evidenceSummary}</span>
                <span>n={coachAnswer.sampleSize}</span>
              </div>
            </div>
          </Card>

          {/* Habit Completion Likelihood (EWMA / Online Logistic Regression) */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="font-display font-bold text-base">Today’s Habit Consistency Forecast</h2>
                <p className="text-xs text-zinc-400">
                  Estimated completion likelihood from personal history (correlation only — never medical advice).
                </p>
              </div>
              <Badge tone="default">
                {overview.habitRiskPredictions[0]?.modelUsed === 'online_logistic_regression'
                  ? 'Online Logistic Regression'
                  : 'EWMA Statistical Baseline'}
              </Badge>
            </div>
            {overview.habitRiskPredictions.length === 0 ? (
              <p className="text-xs text-zinc-400 py-2">No scheduled habits due today.</p>
            ) : (
              <div className="space-y-2">
                {overview.habitRiskPredictions.map((pred) => (
                  <div
                    key={pred.habitId}
                    className="rounded-xl bg-zinc-900/70 border border-white/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">{pred.habitName}</div>
                      <div className="text-xs text-zinc-400">{pred.reason}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <Badge
                        tone={
                          pred.riskLevel === 'high'
                            ? 'rose'
                            : pred.riskLevel === 'moderate'
                              ? 'amber'
                              : 'emerald'
                        }
                      >
                        {Math.round(pred.completionProbability * 100)}% likely
                      </Badge>
                      <div className="text-[10px] text-zinc-500 mt-0.5">{pred.sampleDays}d history</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Adaptive Reminder Suggestions (Approval Required) */}
          {adaptiveReminderHints.length > 0 && (
            <Card className="space-y-2.5 border-amber-500/25">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-400" />
                <h2 className="font-display font-bold text-sm">Adaptive Reminder Suggestions (Requires Your Approval)</h2>
              </div>
              {adaptiveReminderHints.map((hint) => (
                <div
                  key={hint.id}
                  className="rounded-xl bg-zinc-900/70 border border-white/10 p-3 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-zinc-100">{hint.title}</div>
                    <div className="text-xs text-zinc-400">{hint.detail}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setActiveTab('profile')}>
                    Review in Settings ({hint.suggestedWindow})
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {/* ==================== TAB 2: DISTRACTION INTELLIGENCE DASHBOARD ==================== */}
      {subTab === 'distractions' && (
        <div className="space-y-4">
          {/* Honest Data Availability Banner */}
          <Card className="space-y-2.5 border-white/10">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-emerald-400" />
                <span className="font-semibold text-sm">
                  {overview.todayDataSource === 'android_usage_stats'
                    ? 'Android UsageStatsManager Active (On-Device)'
                    : overview.todayDataSource === 'manual_report'
                      ? 'Manual Distraction Reports Recorded'
                      : isAndroid
                        ? 'Android Usage Data Currently Unavailable'
                        : 'Web Browser Mode — Optional Manual Logging'}
                </span>
              </div>
              {isAndroid ? (
                <Button size="sm" variant="secondary" disabled={refreshingStats} onClick={() => void handleRefreshAndroidStats()}>
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingStats ? 'animate-spin' : ''}`} /> Refresh Usage Stats
                </Button>
              ) : (
                <Badge tone="default">Install Android APK for UsageStats</Badge>
              )}
            </div>
            {overview.todayDataSource === 'unavailable' && (
              <p className="text-xs text-zinc-400">
                No automated distraction data is available today. Unavailable data is shown as &ldquo;Unavailable&rdquo; — never fabricated as zero distractions.
              </p>
            )}
          </Card>

          {/* KPI Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="p-3.5">
              <div className="text-[11px] text-zinc-400">Today’s Distraction Time</div>
              <div className="font-display text-xl font-bold mt-1">
                {overview.todayMinutes !== null ? `${overview.todayMinutes}m` : 'Unavailable'}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                {overview.vsYesterdayDeltaMinutes !== null
                  ? `${overview.vsYesterdayDeltaMinutes > 0 ? '+' : ''}${overview.vsYesterdayDeltaMinutes}m vs yesterday`
                  : 'No yesterday baseline'}
              </div>
            </Card>

            <Card className="p-3.5">
              <div className="text-[11px] text-zinc-400">Distracting App Openings</div>
              <div className="font-display text-xl font-bold mt-1">
                {overview.todayOpenings !== null ? overview.todayOpenings : 'Unavailable'}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                {overview.distractionsPerFocusHour !== null
                  ? `${overview.distractionsPerFocusHour} / focus hr`
                  : 'Needs ≥15m focus today'}
              </div>
            </Card>

            <Card className="p-3.5">
              <div className="text-[11px] text-zinc-400">Most Opened App</div>
              <div className="font-display text-base font-bold mt-1 truncate">
                {overview.mostOpenedApp || 'Unavailable'}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                Peak: {overview.mostDistractedWindow || 'Unavailable'}
              </div>
            </Card>

            <Card className="p-3.5">
              <div className="text-[11px] text-zinc-400">Longest Clean Focus</div>
              <div className="font-display text-xl font-bold mt-1 text-emerald-400">
                {overview.longestUninterruptedFocusMinutes}m
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                Best window: {overview.mostProductiveWindow || 'Learning'}
              </div>
            </Card>
          </div>

          {/* Hourly Distraction Heatmap (24h) */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">24-Hour Distraction Heatmap (7-Day Aggregate)</h2>
              <span className="text-[11px] text-zinc-400">Darker purple = higher observed distraction</span>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
              {overview.hourlyHeatmap.map((cell) => {
                const intensity =
                  cell.distractionMinutes === 0
                    ? 'bg-zinc-900 border-white/5 text-zinc-500'
                    : cell.distractionMinutes < 15
                      ? 'bg-purple-500/20 border-purple-500/30 text-purple-200'
                      : cell.distractionMinutes < 40
                        ? 'bg-purple-500/45 border-purple-400/40 text-white'
                        : 'bg-rose-500/60 border-rose-400/50 text-white';
                return (
                  <div
                    key={cell.hour}
                    title={`${cell.label}: ${cell.distractionMinutes}m distraction (${cell.openings} opens), ${cell.focusMinutes}m focus`}
                    className={`rounded-lg border p-1.5 text-center ${intensity}`}
                  >
                    <div className="text-[10px] font-mono">{String(cell.hour).padStart(2, '0')}h</div>
                    <div className="text-[10px] font-semibold">{cell.distractionMinutes}m</div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Focus vs Distraction Bar Chart + Weekly Improvement Line Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="space-y-2">
              <h3 className="font-display font-bold text-sm">Focus vs Distraction (Last 7 Days, mins)</h3>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.dailyBars}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#18181b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12 }}
                    />
                    <Bar dataKey="focusMinutes" name="Focus (m)" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="distractionMinutes" name="Distraction (m)" fill="#a855f7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="space-y-2">
              <h3 className="font-display font-bold text-sm">4-Week Consistency Improvement (%)</h3>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overview.weeklyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#18181b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12 }}
                    />
                    <Line type="monotone" dataKey="consistencyPercent" name="Consistency %" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* App Usage Breakdown */}
          {overview.appBreakdown.length > 0 && (
            <Card className="space-y-2.5">
              <h3 className="font-display font-bold text-sm">Tracked Application Breakdown</h3>
              <div className="space-y-2">
                {overview.appBreakdown.slice(0, 8).map((app) => (
                  <div key={app.appLabel} className="flex items-center justify-between text-xs rounded-xl bg-zinc-900/70 px-3 py-2 border border-white/5">
                    <div>
                      <span className="font-medium text-zinc-100">{app.appLabel}</span>
                      <span className="text-zinc-500 ml-2 capitalize">{app.category}</span>
                    </div>
                    <div className="text-zinc-300 font-mono">
                      {app.minutes}m • {app.openings} opens
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Optional Manual Distraction Self-Report */}
          <Card className="space-y-3">
            <div>
              <h3 className="font-display font-bold text-sm">Log Optional Self-Reported Distraction</h3>
              <p className="text-xs text-zinc-400">
                Useful on web browsers or for non-phone interruptions (TV, desktop browsing, daydreaming).
              </p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await recordManualDistractionReport({
                  appLabel: manualApp,
                  minutes: Number(manualMins) || 10,
                  openings: Number(manualOpens) || 1,
                  duringFocus: manualDuringFocus,
                });
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
            >
              <div>
                <label className="text-[11px] text-zinc-400">App / Source</label>
                <Input value={manualApp} onChange={(e) => setManualApp(e.target.value)} placeholder="Instagram / YouTube" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400">Minutes</label>
                <Input type="number" min={1} max={360} value={manualMins} onChange={(e) => setManualMins(e.target.value)} />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400">Openings</label>
                <Input type="number" min={1} max={100} value={manualOpens} onChange={(e) => setManualOpens(e.target.value)} />
              </div>
              <Button type="submit" size="sm">Log Privately</Button>
            </form>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={manualDuringFocus}
                onChange={(e) => setManualDuringFocus(e.target.checked)}
                className="rounded border-white/20 bg-zinc-900"
              />
              Happened during a planned focus or study period
            </label>
          </Card>
        </div>
      )}

      {/* ==================== TAB 3: DAILY & WEEKLY PERSONALIZED REPORTS ==================== */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          <Card className="space-y-3 border-emerald-500/25">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <FileBarChart2 className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display font-bold text-base">Daily Personalized Report ({dailyReport.reportDate})</h2>
              </div>
              <Badge tone="emerald">{dailyReport.consistencyPercent}% Today</Badge>
            </div>
            <p className="text-sm text-zinc-200 leading-relaxed">{dailyReport.summaryText}</p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl bg-zinc-900/70 p-3 border border-white/5">
                <div className="text-zinc-400">Full / Min / Missed</div>
                <div className="font-bold text-sm mt-1">
                  {dailyReport.completedCount} / {dailyReport.minimumCount} / {dailyReport.missedCount}
                </div>
              </div>
              <div className="rounded-xl bg-zinc-900/70 p-3 border border-white/5">
                <div className="text-zinc-400">Focus Duration</div>
                <div className="font-bold text-sm mt-1 text-emerald-400">{dailyReport.focusMinutes}m</div>
              </div>
              <div className="rounded-xl bg-zinc-900/70 p-3 border border-white/5">
                <div className="text-zinc-400">Observed Distractions</div>
                <div className="font-bold text-sm mt-1">
                  {dailyReport.observedDistractionMinutes !== null
                    ? `${dailyReport.observedDistractionMinutes}m (${dailyReport.observedDistractionOpenings ?? 0} opens)`
                    : 'Unavailable'}
                </div>
              </div>
              <div className="rounded-xl bg-zinc-900/70 p-3 border border-white/5">
                <div className="text-zinc-400">Character XP Earned</div>
                <div className="font-bold text-sm mt-1 text-purple-300">+{dailyReport.xpEarnedToday} XP</div>
              </div>
            </div>

            {dailyReport.successfulInterventions.length > 0 && (
              <div className="text-xs text-zinc-300">
                <strong className="text-emerald-300">Effective Coaching Interventions:</strong>{' '}
                {dailyReport.successfulInterventions.join(', ')}
              </div>
            )}

            <div className="rounded-xl bg-zinc-900/80 border border-white/10 p-3 space-y-1">
              <div className="text-xs font-semibold text-zinc-200">Suggested Priorities for Tomorrow</div>
              {dailyReport.tomorrowPriorities.length === 0 ? (
                <p className="text-xs text-zinc-400">Add 1–3 priority habits in Missions to focus tomorrow.</p>
              ) : (
                <ul className="list-disc pl-4 text-xs text-zinc-300 space-y-0.5">
                  {dailyReport.tomorrowPriorities.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base">Weekly Behavioral Summary</h2>
              <Badge tone={weeklySummary.deltaConsistency >= 0 ? 'emerald' : 'amber'}>
                {weeklySummary.deltaConsistency >= 0 ? '+' : ''}
                {weeklySummary.deltaConsistency}% WoW
              </Badge>
            </div>
            <p className="text-sm text-zinc-200">{weeklySummary.headline}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl bg-zinc-900/70 p-3 border border-white/5">
                <div className="text-zinc-400">Weekly Focus Time</div>
                <div className="font-bold text-sm mt-1">
                  {weeklySummary.thisWeekFocusMinutes}m{' '}
                  <span className="text-zinc-500 font-normal">(prev {weeklySummary.lastWeekFocusMinutes}m)</span>
                </div>
              </div>
              <div className="rounded-xl bg-zinc-900/70 p-3 border border-white/5">
                <div className="text-zinc-400">Comeback Days (7d)</div>
                <div className="font-bold text-sm mt-1 text-emerald-400">{weeklySummary.comebacksCompleted}</div>
              </div>
              <div className="rounded-xl bg-zinc-900/70 p-3 border border-white/5">
                <div className="text-zinc-400">Weekly Distraction Total</div>
                <div className="font-bold text-sm mt-1">
                  {weeklySummary.thisWeekDistractionMinutes !== null
                    ? `${weeklySummary.thisWeekDistractionMinutes}m`
                    : 'Unavailable'}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ==================== TAB 4: CONTROLS, TRACKED APPS & PRIVACY ==================== */}
      {subTab === 'controls' && (
        <div className="space-y-4">
          {/* Android Usage Access Consent & Permission Card */}
          <Card className="space-y-3 border-emerald-500/25">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display font-bold text-base">Android Usage Access Permission (Strictly Opt-In)</h2>
              </div>
              <Badge tone={usageGranted ? 'emerald' : 'default'}>
                {isAndroid ? (usageGranted ? 'Granted' : 'Not Granted') : 'Android APK Feature'}
              </Badge>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              DUO uses Android&rsquo;s official <code>UsageStatsManager</code> solely on your own device to calculate foreground duration and openings for apps you select below. DUO <strong>never</strong> uses Accessibility Services, screen recording, keylogging, message reading, or friend surveillance. Declining or revoking this permission keeps all core habit, character, focus, and Pinterest features 100% functional.
            </p>
            <div className="flex flex-wrap gap-2">
              {isAndroid ? (
                <>
                  <Button
                    size="sm"
                    onClick={() => setDisclosureOpen(true)}
                  >
                    <Smartphone className="h-3.5 w-3.5" /> Enable / Review Android Usage Access
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void handleLoadAndroidApps()}>
                    Load My Installed Launchable Apps
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setDisclosureOpen(true)}>
                  <ShieldCheck className="h-3.5 w-3.5" /> View Usage Access Prominent Disclosure
                </Button>
              )}
            </div>
          </Card>

          {/* Privacy & Personalization Switches */}
          <Card className="space-y-4">
            <h2 className="font-display font-bold text-base">AI Personalization & Privacy Controls</h2>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">Enable On-Device Distraction Tracking</div>
                <div className="text-xs text-zinc-400">
                  Compute daily & focus-window distraction aggregates locally via Android UsageStatsManager.
                </div>
              </div>
              <Switch
                checked={aiPrefs.distractionTrackingEnabled}
                onChange={(v) => void updateAiPreferences({ distractionTrackingEnabled: v })}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">Enable Reinforcement Learning Personalization</div>
                <div className="text-xs text-zinc-400">
                  Allow your independent contextual bandit model to personalize coaching recommendations.
                </div>
              </div>
              <Switch
                checked={aiPrefs.aiPersonalizationEnabled}
                onChange={(v) => void updateAiPreferences({ aiPersonalizationEnabled: v })}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">Sync Aggregate Insights to My Private Cloud</div>
                <div className="text-xs text-zinc-400">
                  Optional owner-only sync of daily aggregates & model weights (OFF by default; raw usage events never leave your phone).
                </div>
              </div>
              <Switch
                checked={aiPrefs.cloudSyncAiEnabled}
                onChange={(v) => void updateAiPreferences({ cloudSyncAiEnabled: v })}
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/10">
              <div>
                <div className="text-sm font-medium flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-emerald-400" /> Strict Daily Notification Budget
                </div>
                <div className="text-xs text-zinc-400">Maximum reminders per day (1–12). Never exceeded by AI exploration.</div>
              </div>
              <select
                value={aiPrefs.maxRemindersPerDay}
                onChange={(e) => void updateAiPreferences({ maxRemindersPerDay: Number(e.target.value) })}
                className="h-9 rounded-xl bg-zinc-900 border border-white/15 px-3 text-xs text-zinc-100"
              >
                {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>{n} / day</option>
                ))}
              </select>
            </div>
          </Card>

          {/* User-Selected App Classification */}
          <Card className="space-y-3">
            <div>
              <h2 className="font-display font-bold text-base">Your App Classification</h2>
              <p className="text-xs text-zinc-400">
                Mark apps as <strong>Distracting</strong>, <strong>Context-Dependent</strong> (e.g., YouTube counts only during planned focus sessions), or <strong>Productive</strong>.
              </p>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {aiPrefs.distractingApps.map((app) => (
                <div
                  key={app.packageName}
                  className="flex items-center justify-between gap-2 rounded-xl bg-zinc-900/70 border border-white/10 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-100 truncate">{app.appLabel}</div>
                    <div className="text-[10px] text-zinc-500 truncate">{app.category}</div>
                  </div>
                  <select
                    value={app.classification}
                    onChange={(e) => void handleUpdateAppClass(app.packageName, e.target.value as AppClassification)}
                    className="h-8 rounded-lg bg-zinc-950 border border-white/15 px-2 text-[11px] text-zinc-200"
                  >
                    <option value="distracting">Distracting</option>
                    <option value="context_dependent">Context-Dependent</option>
                    <option value="productive">Productive</option>
                  </select>
                </div>
              ))}
            </div>
          </Card>

          {/* Model Rollback, Reset & Data Deletion */}
          <Card className="space-y-3 border-rose-500/20">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <h2 className="font-display font-bold text-base">Model Versioning, Reset & Data Deletion</h2>
            </div>

            {(workspace.aiModelVersions ?? []).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs text-zinc-400">Saved Model Checkpoints (Rollback Anytime):</div>
                {(workspace.aiModelVersions ?? []).slice(0, 4).map((snap) => (
                  <div key={snap.versionNumber} className="flex items-center justify-between text-xs rounded-xl bg-zinc-900/70 px-3 py-2 border border-white/5">
                    <span>
                      v{snap.versionNumber} • {snap.totalObservations} obs ({snap.notes})
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => void rollbackAiModel(snap.versionNumber)}>
                      <RotateCcw className="h-3 w-3" /> Rollback
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => void resetAiLearningModel()}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset RL Learning Model
              </Button>
              <Button size="sm" variant="danger" onClick={() => void clearDistractionHistory()}>
                <Trash2 className="h-3.5 w-3.5" /> Clear Distraction History
              </Button>
            </div>

            <p className="text-[11px] text-zinc-500">
              Note: Observed patterns reflect statistical correlations from your logs — never medical diagnoses (such as ADHD, addiction, or depression). Each DUO account has an isolated learning model; your friend can never view your AI insights, distractions, or focus logs.
            </p>
          </Card>

          {/* Quick Arm Performance Telemetry */}
          {rlState.totalObservations > 0 && (
            <Card className="space-y-2">
              <h3 className="font-display font-bold text-sm">Learned Intervention Performance (On-Device Bandit)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.entries(rlState.arms) as Array<[keyof typeof BANDIT_ACTION_MAP, typeof rlState.arms[keyof typeof BANDIT_ACTION_MAP]]>)
                  .filter(([, arm]) => arm.pulls > 0)
                  .sort((a, b) => b[1].sumReward / b[1].pulls - a[1].sumReward / a[1].pulls)
                  .map(([id, arm]) => (
                    <div key={id} className="rounded-xl bg-zinc-900/70 border border-white/5 px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200">{BANDIT_ACTION_MAP[id].label}</span>
                      <span className="text-zinc-400 font-mono">
                        avg {((arm.sumReward / arm.pulls) * 10).toFixed(1)}/10 ({arm.pulls}x)
                      </span>
                    </div>
                  ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
