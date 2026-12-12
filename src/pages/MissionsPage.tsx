import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  Flame,
  Info,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sunrise,
  Target,
  Timer,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '@/store/AppContext';
import { Badge, Button, Card, Input } from '@/components/ui/Primitives';
import { HABIT_TEMPLATES } from '@/data/habitTemplates';
import { POSTER_CATEGORIES } from '@/data/posterCategories';
import { CHALLENGE_PRESETS } from '@/data/challengeTemplates';
import { CharacterRenderer } from '@/components/character/CharacterRenderer';
import { ambientAudio } from '@/lib/ambientAudio';
import { compressImageFile } from '@/lib/imageCompress';
import { dataUrlToBlob, uploadMediaWithFallback } from '@/lib/storage';
import { DEFAULT_AI_PREFERENCES, queryNativeFocusDistractions } from '@/lib/nativeAndroid';
import { shiftDateString, timeToMinutes } from '@/lib/timezone';
import { UpgradeProModal } from '@/components/modals/UpgradeProModal';
import type { HabitDifficulty, HabitFrequency, HabitType, RoutineSlot } from '@/types/domain';

type MissionSubTab = 'habits' | 'wakeup' | 'focus' | 'challenges';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function MissionsPage() {
  const { workspace } = useApp();
  if (!workspace) return null;
  return <MissionsPageInner workspace={workspace} />;
}

function MissionsPageInner({
  workspace,
}: {
  workspace: NonNullable<ReturnType<typeof useApp>['workspace']>;
}) {
  const {
    duoRoom,
    todayDate,
    addHabit,
    updateHabit,
    archiveHabit,
    deleteHabit,
    reorderHabits,
    completeHabit,
    undoHabit,
    updateProfile,
    updateSettings,
    recordWakeupCheckin,
    recordFocusSession,
    createChallenge,
    logChallengeDay,
    pushToast,
    isPro,
    entitlement,
  } = useApp();

  const [subTab, setSubTab] = useState<MissionSubTab>('habits');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editTargetVal, setEditTargetVal] = useState(30);
  const [editMinVersion, setEditMinVersion] = useState('');
  const [editTime, setEditTime] = useState('07:00');

  // Create habit state
  const [hName, setHName] = useState('');
  const [hDesc, setHDesc] = useState('');
  const [hType, setHType] = useState<HabitType>('duration');
  const [hTargetVal, setHTargetVal] = useState(30);
  const [hTargetUnit, setHTargetUnit] = useState('minutes');
  const [hDifficulty, setHDifficulty] = useState<HabitDifficulty>('important');
  const [hMinVersion, setHMinVersion] = useState('Do just 5 minutes');
  const [hCategory, setHCategory] = useState('discipline');
  const [hRestDays, setHRestDays] = useState<number[]>([]);
  const [hTime, setHTime] = useState('07:00');
  const [hSlot, setHSlot] = useState<RoutineSlot>('morning');
  const [hPriority, setHPriority] = useState(true);

  // Wake-up form state
  const [selfWakeTime, setSelfWakeTime] = useState('');
  const [sleepHours, setSleepHours] = useState('7.5');
  const [morningPhoto, setMorningPhoto] = useState<{ dataUrl: string; storagePath?: string } | undefined>(undefined);
  const [showAlarmGuide, setShowAlarmGuide] = useState(false);

  // Focus timer state (timestamp-based for background accuracy)
  const [focusMode, setFocusMode] = useState<'pomodoro_25' | 'deep_50' | 'custom'>('pomodoro_25');
  const [customMins, setCustomMins] = useState(35);
  const [linkedHabitId, setLinkedHabitId] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [endTimestamp, setEndTimestamp] = useState<number | null>(null);
  const [pausedRemainingSec, setPausedRemainingSec] = useState(25 * 60);
  const [displaySec, setDisplaySec] = useState(25 * 60);
  const [sessionStartIso, setSessionStartIso] = useState<string | null>(null);
  const [soundMode, setSoundMode] = useState<'off' | 'rain' | 'brown' | 'zen'>('off');
  const [intendedTask, setIntendedTask] = useState('');
  const [manualNonPhoneInterruptions, setManualNonPhoneInterruptions] = useState(0);
  const [lastFocusSummary, setLastFocusSummary] = useState<{
    plannedMinutes: number;
    observedMinutes: number | null;
    openings: number | null;
    manualInterruptions: number;
    consistencyScore: number;
    recommendation: string;
  } | null>(null);

  // Challenge custom form
  const [customChName, setCustomChName] = useState('');
  const [customChDays, setCustomChDays] = useState(14);
  const [shareWithDuo, setShareWithDuo] = useState(false);
  const [certificateChallengeId, setCertificateChallengeId] = useState<string | null>(null);

  useEffect(() => {
    if (!isRunning || !endTimestamp) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
      setDisplaySec(left);
      if (left <= 0) {
        setIsRunning(false);
        setEndTimestamp(null);
        const planned = focusMode === 'pomodoro_25' ? 25 : focusMode === 'deep_50' ? 50 : customMins;
        const startIso = sessionStartIso || new Date(Date.now() - planned * 60000).toISOString();
        const endIso = new Date().toISOString();
        const startMs = new Date(startIso).getTime();
        const endMs = new Date(endIso).getTime();
        const aiPrefs = workspace.aiPreferences ?? DEFAULT_AI_PREFERENCES;

        void (async () => {
          const nativeDist = aiPrefs.distractionTrackingEnabled
            ? await queryNativeFocusDistractions({
                startMs,
                endMs,
                distractingApps: aiPrefs.distractingApps,
              })
            : { available: false, observedMinutes: 0, openings: 0, topApp: null };

          const obsMins = nativeDist.available ? nativeDist.observedMinutes : undefined;
          const obsOpens = nativeDist.available ? nativeDist.openings : undefined;
          const totalInterruptions = (obsOpens ?? 0) + manualNonPhoneInterruptions;
          const consistencyScore = Math.max(
            20,
            Math.min(100, Math.round(100 - (obsMins ?? 0) * 2 - totalInterruptions * 7))
          );
          const recommendation =
            totalInterruptions >= 4 || (obsMins ?? 0) >= 8
              ? 'Multiple interruptions occurred — try a shorter 25-minute session next time.'
              : totalInterruptions > 0
                ? 'Good finish despite brief interruptions — placing your phone out of reach may help.'
                : 'Clean session completed! Remember that app tracking alone never proves full mental focus — keep honoring real rest.';

          setLastFocusSummary({
            plannedMinutes: planned,
            observedMinutes: nativeDist.available ? nativeDist.observedMinutes : null,
            openings: nativeDist.available ? nativeDist.openings : null,
            manualInterruptions: manualNonPhoneInterruptions,
            consistencyScore,
            recommendation,
          });

          await recordFocusSession({
            habitId: linkedHabitId || undefined,
            mode: focusMode,
            plannedMinutes: planned,
            actualMinutes: planned,
            startedAt: startIso,
            endedAt: endIso,
            completed: true,
            intendedTask: intendedTask.trim() || undefined,
            observedDistractionMinutes: obsMins,
            observedDistractionOpenings: obsOpens,
            manualDistractionsCount: manualNonPhoneInterruptions,
            consistencyScore,
            distractionDataSource: nativeDist.available
              ? 'android_usage_stats'
              : manualNonPhoneInterruptions > 0
                ? 'manual_report'
                : 'unavailable',
          });
          setManualNonPhoneInterruptions(0);
        })();

        ambientAudio.stop();
        setSoundMode('off');
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [
    isRunning,
    endTimestamp,
    focusMode,
    customMins,
    linkedHabitId,
    sessionStartIso,
    recordFocusSession,
    workspace.aiPreferences,
    intendedTask,
    manualNonPhoneInterruptions,
  ]);

  const activeHabits = useMemo(
    () => workspace.habits.filter((h) => !h.archivedAt).sort((a, b) => a.sortOrder - b.sortOrder),
    [workspace.habits]
  );
  const maxActiveHabits = entitlement.limits.maxActiveHabits;
  const atFreeHabitLimit = !isPro && activeHabits.length >= maxActiveHabits;

  const todayWakeup = workspace.wakeupLogs.find((w) => w.wakeDate === todayDate);
  const wakeStreak = useMemo(() => {
    let s = 0;
    for (let i = 0; i < 60; i++) {
      const d = shiftDateString(todayDate, -i);
      const log = workspace.wakeupLogs.find((w) => w.wakeDate === d);
      if (log && (log.onTime || log.withinGrace)) s++;
      else if (i > 0) break;
    }
    return s;
  }, [workspace.wakeupLogs, todayDate]);

  const wakeupChartData = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const d = shiftDateString(todayDate, -i);
      const log = workspace.wakeupLogs.find((w) => w.wakeDate === d);
      const checkinHHMM = log
        ? new Intl.DateTimeFormat('en-GB', {
            timeZone: workspace.profile.timezone,
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(new Date(log.actualCheckinAt))
        : null;
      arr.push({
        day: d.slice(5),
        hour: checkinHHMM ? Number((timeToMinutes(checkinHHMM) / 60).toFixed(2)) : 0,
        target: Number((timeToMinutes(workspace.profile.targetWakeTime || '06:00') / 60).toFixed(2)),
      });
    }
    return arr;
  }, [workspace.wakeupLogs, workspace.profile.timezone, workspace.profile.targetWakeTime, todayDate]);

  const focusStats = useMemo(() => {
    const completed = workspace.focusSessions.filter((s) => s.completed);
    const todayMins = completed
      .filter((s) => s.startedAt.slice(0, 10) === todayDate)
      .reduce((acc, s) => acc + s.actualMinutes, 0);
    const weekCutoff = shiftDateString(todayDate, -7);
    const weekMins = completed
      .filter((s) => s.startedAt.slice(0, 10) >= weekCutoff)
      .reduce((acc, s) => acc + s.actualMinutes, 0);
    const longest = completed.reduce((m, s) => Math.max(m, s.actualMinutes), 0);
    return { count: completed.length, todayMins, weekMins, longest };
  }, [workspace.focusSessions, todayDate]);

  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hName.trim()) return;
    if (atFreeHabitLimit) {
      pushToast(`Free plan includes up to ${maxActiveHabits} active habits. Upgrade to DUO Pro for unlimited habits.`, 'info');
      setShowUpgradeModal(true);
      return;
    }
    await addHabit({
      name: hName.trim(),
      icon: 'target',
      color: '#10b981',
      description: hDesc.trim(),
      habitType: hType,
      targetValue: Number(hTargetVal) || 1,
      targetUnit: hTargetUnit.trim() || 'times',
      difficulty: hDifficulty,
      xpReward: hDifficulty === 'normal' ? 10 : 20,
      personalReason: '',
      posterCategory: hCategory,
      minimumVersion: hMinVersion.trim(),
      isPriority: hPriority,
      frequencyType: 'daily' as HabitFrequency,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTargetCount: 7,
      targetTime: hTime,
      reminderTime: hTime,
      routineSlot: hSlot,
      plannedRestDays: hRestDays,
    });
    setHName('');
    setHDesc('');
    setShowCreateForm(false);
  };

  const applyFocusPreset = (mode: 'pomodoro_25' | 'deep_50' | 'custom', mins: number) => {
    setIsRunning(false);
    setEndTimestamp(null);
    setFocusMode(mode);
    setPausedRemainingSec(mins * 60);
    setDisplaySec(mins * 60);
  };

  const toggleFocusRun = () => {
    if (isRunning) {
      const left = endTimestamp ? Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000)) : displaySec;
      setPausedRemainingSec(left);
      setDisplaySec(left);
      setEndTimestamp(null);
      setIsRunning(false);
    } else {
      const secs = pausedRemainingSec > 0 ? pausedRemainingSec : 25 * 60;
      setSessionStartIso(new Date().toISOString());
      setEndTimestamp(Date.now() + secs * 1000);
      setIsRunning(true);
    }
  };

  const handleSoundSwitch = (next: 'off' | 'rain' | 'brown' | 'zen') => {
    setSoundMode(next);
    if (next === 'off') ambientAudio.stop();
    else ambientAudio.start(next, 0.14);
  };

  const moveHabit = (idx: number, dir: -1 | 1) => {
    const swap = idx + dir;
    if (swap < 0 || swap >= activeHabits.length) return;
    const ids = activeHabits.map((h) => h.id);
    [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
    void reorderHabits(ids);
  };

  const certChallenge = workspace.challenges.find((c) => c.id === certificateChallengeId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-display">Missions & Discipline</h1>
          <p className="text-xs text-zinc-400">100% private habits, wake-up system, deep focus & personal challenges.</p>
        </div>
        <Button
          size="sm"
          variant={workspace.profile.easyModeActive ? 'purple' : 'secondary'}
          onClick={() => void updateProfile({ easyModeActive: !workspace.profile.easyModeActive })}
        >
          <Zap className="h-3.5 w-3.5" />
          {workspace.profile.easyModeActive ? 'Easy Mode Active' : 'Enable Easy Mode'}
        </Button>
      </div>

      {/* Sub-tab Switcher */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-zinc-900/90 p-1.5 border border-white/10">
        {[
          { id: 'habits', label: 'Habits', icon: Target },
          { id: 'wakeup', label: 'Wake-Up', icon: Sunrise },
          { id: 'focus', label: 'Focus', icon: Timer },
          { id: 'challenges', label: 'Challenges', icon: Trophy },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as MissionSubTab)}
              className={`h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: HABITS ==================== */}
      {subTab === 'habits' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-base">Your Active Habits ({activeHabits.length})</h2>
              <Badge tone={isPro ? 'purple' : 'default'}>
                {isPro ? 'Pro Unlimited' : `${activeHabits.length}/${maxActiveHabits} Free`}
              </Badge>
            </div>
            <Button
              size="sm"
              variant={atFreeHabitLimit && !showCreateForm ? 'purple' : 'primary'}
              onClick={() => {
                if (!showCreateForm && atFreeHabitLimit) {
                  setShowUpgradeModal(true);
                  return;
                }
                setShowCreateForm((v) => !v);
              }}
            >
              <Plus className="h-4 w-4" />{' '}
              {showCreateForm ? 'Close Form' : atFreeHabitLimit ? 'Unlock Unlimited Habits' : 'New Habit'}
            </Button>
          </div>

          {showCreateForm && (
            <Card className="space-y-4 border-emerald-500/35">
              <div className="text-sm font-semibold">Quick Templates (click to prefill)</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {HABIT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setHName(tpl.name);
                      setHDesc(tpl.description);
                      setHType(tpl.habitType);
                      setHTargetVal(tpl.targetValue);
                      setHTargetUnit(tpl.targetUnit);
                      setHDifficulty(tpl.difficulty);
                      setHMinVersion(tpl.minimumVersion);
                      setHCategory(tpl.posterCategory);
                      setHTime(tpl.defaultTime);
                      setHSlot(tpl.routineSlot);
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-full bg-zinc-900 border border-white/10 text-xs text-zinc-300 hover:border-emerald-400 cursor-pointer"
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>

              <form onSubmit={handleCreateHabit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-zinc-300">Habit Name *</label>
                    <Input value={hName} onChange={(e) => setHName(e.target.value)} placeholder="e.g. Study Python" required className="mt-1" />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Minimum Achievable Version (Easy Mode)</label>
                    <Input value={hMinVersion} onChange={(e) => setHMinVersion(e.target.value)} placeholder="e.g. Study for 5 minutes" className="mt-1" />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs text-zinc-300">Type</label>
                    <select
                      value={hType}
                      onChange={(e) => setHType(e.target.value as HabitType)}
                      className="mt-1 w-full h-11 rounded-xl bg-zinc-900 border border-white/10 px-2.5 text-xs text-zinc-100"
                    >
                      <option value="duration">Duration</option>
                      <option value="quantity">Quantity</option>
                      <option value="boolean">Yes / No</option>
                      <option value="time">Time-based</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Target</label>
                    <Input type="number" min={1} value={hTargetVal} onChange={(e) => setHTargetVal(Number(e.target.value))} className="mt-1" />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Unit</label>
                    <Input value={hTargetUnit} onChange={(e) => setHTargetUnit(e.target.value)} placeholder="minutes / pages" className="mt-1" />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Target Time</label>
                    <Input type="time" value={hTime} onChange={(e) => setHTime(e.target.value)} className="mt-1" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-zinc-300">Difficulty & XP</label>
                    <select
                      value={hDifficulty}
                      onChange={(e) => setHDifficulty(e.target.value as HabitDifficulty)}
                      className="mt-1 w-full h-11 rounded-xl bg-zinc-900 border border-white/10 px-2.5 text-xs text-zinc-100"
                    >
                      <option value="normal">Normal (+10 XP)</option>
                      <option value="important">Important (+20 XP)</option>
                      <option value="hard">Hard (+20 XP)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Routine Slot</label>
                    <select
                      value={hSlot}
                      onChange={(e) => setHSlot(e.target.value as RoutineSlot)}
                      className="mt-1 w-full h-11 rounded-xl bg-zinc-900 border border-white/10 px-2.5 text-xs text-zinc-100"
                    >
                      <option value="morning">Morning</option>
                      <option value="afternoon">Afternoon</option>
                      <option value="evening">Evening</option>
                      <option value="anytime">Anytime</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Poster Category</label>
                    <select
                      value={hCategory}
                      onChange={(e) => setHCategory(e.target.value)}
                      className="mt-1 w-full h-11 rounded-xl bg-zinc-900 border border-white/10 px-2.5 text-xs text-zinc-100"
                    >
                      {POSTER_CATEGORIES.map((c) => (
                        <option key={c.slug} value={c.slug}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-zinc-300">Planned Rest Days (excluded from missed stats)</label>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {WEEKDAY_LABELS.map((lbl, idx) => {
                      const isRest = hRestDays.includes(idx);
                      return (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() =>
                            setHRestDays((prev) => (isRest ? prev.filter((x) => x !== idx) : [...prev, idx]))
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs border cursor-pointer ${
                            isRest ? 'bg-purple-500/20 border-purple-400 text-purple-200' : 'bg-zinc-900 border-white/10 text-zinc-400'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input type="checkbox" checked={hPriority} onChange={(e) => setHPriority(e.target.checked)} className="accent-emerald-500" />
                    Mark as Priority Mission (+20 XP)
                  </label>
                  <Button type="submit">Save Private Habit</Button>
                </div>
              </form>
            </Card>
          )}

          <div className="space-y-2.5">
            {activeHabits.map((h, idx) => {
              const log = workspace.habitLogs.find((l) => l.habitId === h.id && l.logDate === todayDate);
              const isDone = log?.status === 'completed' || log?.status === 'minimum_completed';
              const isRest = log?.status === 'planned_rest';

              return (
                <Card key={h.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">{h.name}</span>
                        {h.isPriority && <Badge tone="emerald">Priority</Badge>}
                        <Badge tone="default">{h.routineSlot}</Badge>
                        {isRest && <Badge tone="purple">Planned Rest</Badge>}
                      </div>
                      <div className="text-xs text-zinc-400">
                        Target: {h.targetValue} {h.targetUnit} {h.targetTime ? `• ${h.targetTime}` : ''} • Easy: {h.minimumVersion || '5 mins'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit ${h.name}`}
                        onClick={() => {
                          if (editingHabitId === h.id) {
                            setEditingHabitId(null);
                          } else {
                            setEditingHabitId(h.id);
                            setEditName(h.name);
                            setEditTargetVal(h.targetValue);
                            setEditMinVersion(h.minimumVersion);
                            setEditTime(h.targetTime || '07:00');
                          }
                        }}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-white/5 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move up"
                        onClick={() => moveHabit(idx, -1)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/5 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move down"
                        onClick={() => moveHabit(idx, 1)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/5 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Archive habit"
                        onClick={() => void archiveHabit(h.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-white/5 cursor-pointer"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${h.name}`}
                        onClick={() => void deleteHabit(h.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-white/5 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {editingHabitId === h.id && (
                    <div className="rounded-xl bg-zinc-900/90 border border-emerald-500/30 p-3 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Habit name" />
                        <Input type="number" min={1} value={editTargetVal} onChange={(e) => setEditTargetVal(Number(e.target.value))} />
                        <Input type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} />
                        <Input value={editMinVersion} onChange={(e) => setEditMinVersion(e.target.value)} placeholder="Minimum version" />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setEditingHabitId(null)}>Cancel</Button>
                        <Button
                          size="sm"
                          onClick={async () => {
                            if (!editName.trim()) return;
                            await updateHabit(h.id, {
                              name: editName.trim(),
                              targetValue: Math.max(1, editTargetVal),
                              targetTime: editTime,
                              minimumVersion: editMinVersion.trim(),
                            });
                            setEditingHabitId(null);
                            pushToast('Habit updated', 'Schedule history preserved.');
                          }}
                        >
                          Save Changes
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/5">
                    {isDone ? (
                      <Button size="sm" variant="secondary" onClick={() => void undoHabit(h.id)}>
                        <RotateCcw className="h-3.5 w-3.5" /> Undo Today
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" onClick={() => void completeHabit(h.id, 'completed', h.targetValue)}>
                          <Check className="h-3.5 w-3.5" /> Complete Full (+{h.isPriority || h.difficulty !== 'normal' ? 20 : 10} XP)
                        </Button>
                        <Button size="sm" variant="purple" onClick={() => void completeHabit(h.id, 'minimum_completed', 1)}>
                          Minimum (+5 XP)
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void completeHabit(h.id, 'planned_rest', 0)}>
                          Rest Day
                        </Button>
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: WAKE-UP CHALLENGE ==================== */}
      {subTab === 'wakeup' && (
        <div className="space-y-4">
          <Card className="space-y-4 border-amber-500/30">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <Badge tone="amber"><Sunrise className="h-3 w-3" /> Private Wake-Up Challenge</Badge>
                <h2 className="text-xl font-bold font-display mt-1">
                  Target Wake-Up: {workspace.profile.targetWakeTime} • Bedtime: {workspace.settings.bedtimeTarget}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Grace period: +{workspace.settings.gracePeriodMinutes} mins. Healthy sleep is encouraged — never reward sleep deprivation.
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold font-display text-amber-400">{wakeStreak}d</div>
                <div className="text-[11px] text-zinc-400">Morning Streak</div>
              </div>
            </div>

            {todayWakeup ? (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 space-y-1 text-xs">
                <div className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
                  <Check className="h-4 w-4" /> Today’s Wake-Up Logged (+{todayWakeup.xpAwarded} XP)
                </div>
                <div className="text-zinc-300">
                  Actual app check-in timestamp: <strong>{new Date(todayWakeup.actualCheckinAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong>
                  {todayWakeup.selfReportedWakeTime && (
                    <span> • Self-reported wake time: <strong>{todayWakeup.selfReportedWakeTime}</strong></span>
                  )}
                </div>
                {todayWakeup.sleepDurationMinutes && (
                  <div className="text-zinc-400">Sleep tracked: {(todayWakeup.sleepDurationMinutes / 60).toFixed(1)} hours</div>
                )}
              </div>
            ) : (
              <div className="space-y-3 rounded-2xl bg-zinc-900/70 border border-white/10 p-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-zinc-300">Self-reported wake time (optional)</label>
                    <Input type="time" value={selfWakeTime} onChange={(e) => setSelfWakeTime(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Hours slept (optional)</label>
                    <Input type="number" step="0.5" min="3" max="14" value={sleepHours} onChange={(e) => setSleepHours(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-300">Morning photo (optional, private)</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const res = await compressImageFile(file);
                          const uploaded = await uploadMediaWithFallback(
                            workspace.profile.id,
                            'wakeup',
                            dataUrlToBlob(res.dataUrl),
                            res.mimeType
                          );
                          setMorningPhoto({ dataUrl: uploaded.previewUrl, storagePath: uploaded.storagePath });
                          pushToast('Photo ready', 'Compressed & stored privately for morning log.');
                        } catch (err) {
                          pushToast('Upload error', err instanceof Error ? err.message : 'Invalid image', 'rose');
                        }
                      }}
                      className="mt-1.5 text-xs text-zinc-400 w-full"
                    />
                  </div>
                </div>
                <Button
                  variant="amber"
                  className="w-full"
                  onClick={() =>
                    void recordWakeupCheckin({
                      selfReportedWakeTime: selfWakeTime || undefined,
                      sleepDurationMinutes: Math.round((Number(sleepHours) || 7.5) * 60),
                      photoDataUrl: morningPhoto?.dataUrl,
                      photoStoragePath: morningPhoto?.storagePath,
                    })
                  }
                >
                  <Sunrise className="h-4 w-4" /> Check In Now (Records Real Timestamp)
                </Button>
              </div>
            )}

            {/* Target & Grace Adjuster */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
              <div>
                <label className="text-xs text-zinc-400">Gradual Wake Target</label>
                <Input
                  type="time"
                  value={workspace.profile.targetWakeTime}
                  onChange={(e) => void updateProfile({ targetWakeTime: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Bedtime Target</label>
                <Input
                  type="time"
                  value={workspace.settings.bedtimeTarget}
                  onChange={(e) => void updateSettings({ bedtimeTarget: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Grace Period (minutes)</label>
                <Input
                  type="number"
                  min={0}
                  max={60}
                  value={workspace.settings.gracePeriodMinutes}
                  onChange={(e) => void updateSettings({ gracePeriodMinutes: Number(e.target.value) })}
                  className="mt-1"
                />
              </div>
            </div>

            {/* Honest Native Phone Alarm Guide */}
            <div className="rounded-xl bg-zinc-900/80 border border-white/10 p-3 text-xs space-y-2">
              <button
                type="button"
                onClick={() => setShowAlarmGuide((v) => !v)}
                className="w-full flex items-center justify-between font-semibold text-amber-300 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Info className="h-4 w-4" /> Important: Always set a native phone alarm (Web Push is best-effort)
                </span>
                <span>{showAlarmGuide ? 'Hide' : 'Setup Guide'}</span>
              </button>
              {showAlarmGuide && (
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li>Browser push notifications can be delayed by Android Doze or iOS Focus modes and cannot guarantee exact wake-up alarms.</li>
                  <li>Set a repeating alarm in your phone’s native Clock app for <strong>{workspace.profile.targetWakeTime}</strong> and place your phone across the room.</li>
                  <li>Open DUO right after turning off your alarm to record your Morning Check-In & view your morning Pinterest poster.</li>
                </ul>
              )}
            </div>
          </Card>

          {/* Weekly Wake-Up Chart */}
          <Card className="space-y-3">
            <h3 className="font-display font-bold text-sm">Weekly Wake-Up Check-In Trend (Hour of Day)</h3>
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wakeupChartData}>
                  <XAxis dataKey="day" stroke="#71717a" fontSize={11} />
                  <YAxis stroke="#71717a" fontSize={11} domain={[0, 12]} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#18181b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 }}
                  />
                  <Bar dataKey="hour" name="Check-in Hour" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* ==================== TAB 3: DISTRACTION-FREE FOCUS TIMER ==================== */}
      {subTab === 'focus' && (
        <div className="space-y-4">
          <Card className="space-y-5 text-center border-emerald-500/25">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button size="sm" variant={focusMode === 'pomodoro_25' ? 'primary' : 'secondary'} onClick={() => applyFocusPreset('pomodoro_25', 25)}>
                25m Pomodoro
              </Button>
              <Button size="sm" variant={focusMode === 'deep_50' ? 'primary' : 'secondary'} onClick={() => applyFocusPreset('deep_50', 50)}>
                50m Deep Work
              </Button>
              <Button size="sm" variant={focusMode === 'custom' ? 'primary' : 'secondary'} onClick={() => applyFocusPreset('custom', customMins)}>
                Custom ({customMins}m)
              </Button>
              <Button size="sm" variant="ghost" onClick={() => applyFocusPreset('custom', 5)}>
                5m Break
              </Button>
            </div>

            {focusMode === 'custom' && !isRunning && (
              <div className="max-w-[180px] mx-auto">
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={customMins}
                  onChange={(e) => {
                    const m = Math.max(1, Number(e.target.value) || 15);
                    setCustomMins(m);
                    setPausedRemainingSec(m * 60);
                    setDisplaySec(m * 60);
                  }}
                />
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
              <CharacterRenderer
                name={workspace.character.characterName}
                style={workspace.character.style}
                customization={workspace.character.customization}
                level={workspace.character.level}
                evolutionStage={workspace.character.evolutionStage}
                animationState={isRunning ? 'studying' : 'idle'}
                size="sm"
              />
              <div className="space-y-3">
                <div className="text-6xl font-bold font-display tabular-nums tracking-tight text-white">
                  {String(Math.floor(displaySec / 60)).padStart(2, '0')}:
                  {String(displaySec % 60).padStart(2, '0')}
                </div>
                <div className="flex items-center justify-center gap-2">
                  <Button size="lg" onClick={toggleFocusRun}>
                    {isRunning ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                    {isRunning ? 'Pause' : 'Start Focus'}
                  </Button>
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => {
                      const mins = focusMode === 'pomodoro_25' ? 25 : focusMode === 'deep_50' ? 50 : customMins;
                      applyFocusPreset(focusMode, mins);
                    }}
                  >
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Intelligent Focus Context: Intended Task + Manual Non-Phone Interruptions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10 text-left">
              <div>
                <label className="text-xs text-zinc-400">Intended Task for This Session</label>
                <Input
                  value={intendedTask}
                  onChange={(e) => setIntendedTask(e.target.value)}
                  placeholder="e.g. Finish Chapter 4 algorithms"
                  className="mt-1 h-10 text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Manual Non-Phone Interruptions</label>
                <div className="mt-1 flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setManualNonPhoneInterruptions((c) => Math.max(0, c - 1))}
                  >
                    −
                  </Button>
                  <span className="text-sm font-mono font-bold px-2">{manualNonPhoneInterruptions}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setManualNonPhoneInterruptions((c) => c + 1)}
                  >
                    + Log Interruption
                  </Button>
                </div>
              </div>
            </div>

            {lastFocusSummary && (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 text-left space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-300">Post-Session Focus Summary</span>
                  <Badge tone="emerald">Consistency Score: {lastFocusSummary.consistencyScore}/100</Badge>
                </div>
                <div className="text-xs text-zinc-200">
                  Planned: <strong>{lastFocusSummary.plannedMinutes} min</strong> • Observed distracting app usage:{' '}
                  <strong>
                    {lastFocusSummary.observedMinutes !== null
                      ? `${lastFocusSummary.observedMinutes} min (${lastFocusSummary.openings ?? 0} openings)`
                      : 'Unavailable on this device'}
                  </strong>{' '}
                  • Manual interruptions: <strong>{lastFocusSummary.manualInterruptions}</strong>
                </div>
                <div className="text-xs text-zinc-300">{lastFocusSummary.recommendation}</div>
              </div>
            )}

            {/* Link habit + Ambient Audio */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10 text-left">
              <div>
                <label className="text-xs text-zinc-400">Associate with Habit (optional)</label>
                <select
                  value={linkedHabitId}
                  onChange={(e) => setLinkedHabitId(e.target.value)}
                  className="mt-1 w-full h-10 rounded-xl bg-zinc-900 border border-white/10 px-3 text-xs text-zinc-100"
                >
                  <option value="">General Deep Focus</option>
                  {activeHabits.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-zinc-400">Gentle Ambient Audio (never autoplays)</label>
                <div className="grid grid-cols-4 gap-1.5 mt-1">
                  {(['off', 'rain', 'brown', 'zen'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSoundSwitch(m)}
                      className={`h-10 rounded-xl text-xs font-medium border flex items-center justify-center gap-1 capitalize cursor-pointer ${
                        soundMode === m ? 'bg-purple-500/25 border-purple-400 text-purple-200' : 'bg-zinc-900 border-white/10 text-zinc-400'
                      }`}
                    >
                      {m === 'off' ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500">
              Timestamp-accurate timer stays exact when minimized. Note: PWAs cannot block other mobile apps—put your phone on Do Not Disturb for deep focus.
            </p>
          </Card>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="p-3.5 text-center">
              <div className="text-xl font-bold font-display text-emerald-400">{focusStats.todayMins}m</div>
              <div className="text-[11px] text-zinc-400">Today’s Focus</div>
            </Card>
            <Card className="p-3.5 text-center">
              <div className="text-xl font-bold font-display text-purple-400">{focusStats.weekMins}m</div>
              <div className="text-[11px] text-zinc-400">This Week</div>
            </Card>
            <Card className="p-3.5 text-center">
              <div className="text-xl font-bold font-display text-white">{focusStats.count}</div>
              <div className="text-[11px] text-zinc-400">Sessions Done</div>
            </Card>
            <Card className="p-3.5 text-center">
              <div className="text-xl font-bold font-display text-amber-400">{focusStats.longest}m</div>
              <div className="text-[11px] text-zinc-400">Longest Block</div>
            </Card>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: PERSONAL CHALLENGES ==================== */}
      {subTab === 'challenges' && (
        <div className="space-y-4">
          {workspace.challenges.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-display font-bold text-base">Your Active & Completed Challenges</h2>
              {workspace.challenges.map((ch) => {
                const pct = Math.min(100, Math.round((ch.completedDates.length / Math.max(1, ch.durationDays)) * 100));
                const doneToday = ch.completedDates.includes(todayDate);
                return (
                  <Card key={ch.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-bold text-base">{ch.name}</h3>
                          <Badge tone={ch.status === 'completed' ? 'emerald' : 'purple'}>{ch.status}</Badge>
                          {ch.sharedWithDuoRoom && <Badge tone="default">Shared DUO Challenge (Logs Private)</Badge>}
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {ch.startDate} → {ch.endDate} • {ch.completedDates.length}/{ch.durationDays} days ({pct}%)
                        </p>
                      </div>
                      {ch.status === 'completed' ? (
                        <Button size="sm" variant="amber" onClick={() => setCertificateChallengeId(ch.id)}>
                          <Award className="h-4 w-4" /> Certificate
                        </Button>
                      ) : (
                        <Button size="sm" disabled={doneToday} onClick={() => void logChallengeDay(ch.id)}>
                          {doneToday ? 'Logged Today ✓' : 'Log Today'}
                        </Button>
                      )}
                    </div>
                    <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-purple-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          <Card className="space-y-3">
            <h3 className="font-display font-bold text-base">Launch a Proven Challenge</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CHALLENGE_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className="rounded-xl border border-white/10 bg-zinc-900/60 p-3.5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm">{preset.name}</span>
                      <Badge tone="emerald">+{preset.rewardXp} XP</Badge>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">{preset.description}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void createChallenge({
                        name: preset.name,
                        description: preset.description,
                        durationDays: preset.durationDays,
                        startDate: todayDate,
                        endDate: shiftDateString(todayDate, preset.durationDays - 1),
                        personalGoals: preset.suggestedGoals,
                        dailyMissionIds: activeHabits.slice(0, 3).map((h) => h.id),
                        sharedWithDuoRoom: Boolean(duoRoom) && shareWithDuo,
                      })
                    }
                  >
                    <Flame className="h-3.5 w-3.5 text-emerald-400" /> Start {preset.durationDays}-Day Challenge
                  </Button>
                </div>
              ))}
            </div>

            {/* Custom Challenge Creator */}
            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="text-xs font-semibold text-zinc-300">Or Create a Custom Challenge</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input value={customChName} onChange={(e) => setCustomChName(e.target.value)} placeholder="Challenge name" />
                <Input type="number" min={3} max={365} value={customChDays} onChange={(e) => setCustomChDays(Number(e.target.value))} />
                <Button
                  onClick={() => {
                    if (!customChName.trim()) return;
                    void createChallenge({
                      name: customChName.trim(),
                      description: 'Custom personal discipline challenge.',
                      durationDays: Math.max(3, customChDays),
                      startDate: todayDate,
                      endDate: shiftDateString(todayDate, Math.max(3, customChDays) - 1),
                      personalGoals: [],
                      dailyMissionIds: [],
                      sharedWithDuoRoom: Boolean(duoRoom) && shareWithDuo,
                    });
                    setCustomChName('');
                  }}
                >
                  Create Custom
                </Button>
              </div>
              {duoRoom && (
                <label className="inline-flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                  <input type="checkbox" checked={shareWithDuo} onChange={(e) => setShareWithDuo(e.target.checked)} className="accent-purple-500" />
                  Participate alongside DUO room (individual daily logs remain strictly private)
                </label>
              )}
            </div>
          </Card>

          {/* Completion Certificate Modal */}
          {certChallenge && (
            <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
              <Card className="w-full max-w-md text-center space-y-4 border-amber-400/50 bg-gradient-to-b from-zinc-900 to-zinc-950 p-7">
                <Award className="h-12 w-12 text-amber-400 mx-auto" />
                <div className="text-xs uppercase tracking-[0.2em] text-amber-400 font-semibold">
                  Certificate of Discipline
                </div>
                <h3 className="text-2xl font-bold font-display text-white">{workspace.profile.displayName}</h3>
                <p className="text-sm text-zinc-300">
                  Successfully completed <strong>{certChallenge.name}</strong> ({certChallenge.durationDays} days)
                  with individual consistency and resilience.
                </p>
                <div className="text-xs text-zinc-500">
                  Issued on {certChallenge.certificateIssuedAt?.slice(0, 10) || todayDate} • DUO — Rise Together
                </div>
                <div className="flex gap-2 justify-center pt-2">
                  <Button variant="amber" onClick={() => window.print()}>Print / Save PDF</Button>
                  <Button variant="secondary" onClick={() => setCertificateChallengeId(null)}>Close</Button>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      <UpgradeProModal open={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </div>
  );
}
