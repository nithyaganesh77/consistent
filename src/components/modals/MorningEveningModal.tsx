import React, { useState } from 'react';
import { Sunrise, Moon, CheckCircle2, Sparkles, X, ArrowRight } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Button, Card, Input, Textarea } from '@/components/ui/Primitives';
import { OfflinePosterVisual } from '@/components/pinterest/PinterestEmbed';
import { OFFLINE_POSTER_CARDS } from '@/data/posterCategories';
import { computeDaySummary } from '@/lib/streaks';

export function MorningRoutineModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { workspace, todayDate, recordWakeupCheckin, saveDailyPlan, setActiveTab } = useApp();
  const [step, setStep] = useState(0);
  const [goals, setGoals] = useState(['', '', '']);
  const [checkedIn, setCheckedIn] = useState(false);

  if (!open || !workspace) return null;

  const alreadyCheckedIn = checkedIn || workspace.wakeupLogs.some((w) => w.wakeDate === todayDate);
  const morningPoster =
    OFFLINE_POSTER_CARDS.find((c) => c.categorySlug === 'wake-up-early') ?? OFFLINE_POSTER_CARDS[0];
  const activeCommitment = workspace.commitments.find((c) => c.isActive && c.showInMorning);
  const morningHabits = workspace.habits.filter((h) => !h.archivedAt).slice(0, 4);

  const finishMorning = async () => {
    await saveDailyPlan({
      planDate: todayDate,
      topThreeGoals: goals.map((g) => g.trim()).filter(Boolean),
      morningRoutineCompletedAt: new Date().toISOString(),
    });
    onClose();
    setActiveTab('missions');
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <Card className="w-full max-w-xl max-h-[92dvh] overflow-y-auto space-y-5 border-amber-500/30">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sunrise className="h-5 w-5 text-amber-400" />
            <h2 className="font-display font-bold text-lg">Guided Morning Routine</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close morning routine">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {step === 0 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-2xl font-bold font-display">
                Good morning, {workspace.profile.displayName}.
              </h3>
              <p className="text-sm text-zinc-400">
                Target wake-up: <strong className="text-amber-300">{workspace.profile.targetWakeTime}</strong>. Record your check-in and ignite your day.
              </p>
            </div>

            {alreadyCheckedIn ? (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-3.5 text-sm text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5" /> Morning check-in recorded for today!
              </div>
            ) : (
              <Button
                variant="amber"
                className="w-full"
                onClick={async () => {
                  await recordWakeupCheckin({});
                  setCheckedIn(true);
                }}
              >
                <Sunrise className="h-4 w-4" /> Record Morning Wake-Up Check-In
              </Button>
            )}

            <OfflinePosterVisual card={morningPoster} compact />

            <Button className="w-full" onClick={() => setStep(1)}>
              Next: Remember Your Why <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-purple-500/10 border border-purple-500/30 p-4 space-y-1.5">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-purple-300 flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5" /> Your Reason for Discipline
              </span>
              <p className="text-sm text-zinc-100">
                {workspace.profile.disciplineWhy || 'I am becoming someone who keeps promises to myself.'}
              </p>
            </div>

            {activeCommitment && (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 text-xs text-emerald-200">
                <span className="font-semibold block mb-1 uppercase tracking-wider text-[10px]">Personal Commitment</span>
                “{activeCommitment.statement}”
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-semibold text-zinc-200">Today’s 3 Most Important Goals (Optional)</label>
              {[0, 1, 2].map((idx) => (
                <Input
                  key={idx}
                  value={goals[idx]}
                  onChange={(e) => setGoals((prev) => prev.map((g, i) => (i === idx ? e.target.value : g)))}
                  placeholder={`Priority #${idx + 1}`}
                />
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-zinc-300">First Missions Ready Today</div>
              <div className="space-y-1">
                {morningHabits.map((h) => (
                  <div key={h.id} className="text-xs rounded-lg bg-zinc-900/70 px-3 py-2 flex justify-between border border-white/5">
                    <span>{h.name}</span>
                    <span className="text-emerald-400">+{h.xpReward} XP</span>
                  </div>
                ))}
              </div>
            </div>

            <Button className="w-full" onClick={() => void finishMorning()}>
              Start First Daily Mission <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

export function EveningReflectionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { workspace, todayDate, saveDailyReflection } = useApp();
  const [accomplished, setAccomplished] = useState('');
  const [obstacles, setObstacles] = useState('');
  const [proudOf, setProudOf] = useState('');
  const [improveTomorrow, setImproveTomorrow] = useState('');
  const [tomorrowTopTask, setTomorrowTopTask] = useState('');
  const [energy, setEnergy] = useState(4);
  const [focus, setFocus] = useState(4);
  const [mood, setMood] = useState(4);
  const [satisfaction, setSatisfaction] = useState(4);

  if (!open || !workspace) return null;

  const daySummary = computeDaySummary(workspace.habits, workspace.habitLogs, todayDate);
  const eveningCard =
    OFFLINE_POSTER_CARDS.find((c) => c.categorySlug === 'future-self') ?? OFFLINE_POSTER_CARDS[0];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveDailyReflection({
      reflectionDate: todayDate,
      accomplished,
      obstacles,
      proudOf,
      improveTomorrow,
      tomorrowTopTask,
      energyRating: energy,
      focusRating: focus,
      moodRating: mood,
      satisfactionRating: satisfaction,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <Card className="w-full max-w-xl max-h-[92dvh] overflow-y-auto space-y-4 border-purple-500/35">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Moon className="h-5 w-5 text-purple-400" />
            <h2 className="font-display font-bold text-lg">Private Evening Reflection</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close reflection">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200 flex items-center justify-between">
          <span>
            Today’s win: <strong>{daySummary.totalCompletedCount}</strong> / {daySummary.eligibleCount} missions completed ({daySummary.completionPercent}%)
          </span>
          <span className="text-purple-300">Bedtime target: {workspace.settings.bedtimeTarget}</span>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-zinc-300">What did I accomplish today?</label>
            <Textarea rows={2} value={accomplished} onChange={(e) => setAccomplished(e.target.value)} placeholder="Celebrate every real win, big or small..." className="mt-1" />
          </div>
          <div>
            <label className="text-xs font-medium text-zinc-300">What prevented me from completing any habits?</label>
            <Input value={obstacles} onChange={(e) => setObstacles(e.target.value)} placeholder="No judgment — just honest pattern spotting" className="mt-1" />
          </div>
          <div>
            <label className="text-xs font-medium text-zinc-300">What am I proud of today?</label>
            <Input value={proudOf} onChange={(e) => setProudOf(e.target.value)} placeholder="e.g. I showed up even when tired" className="mt-1" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-zinc-300">What should I improve tomorrow?</label>
              <Input value={improveTomorrow} onChange={(e) => setImproveTomorrow(e.target.value)} placeholder="One small tweak" className="mt-1" />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-300">Tomorrow’s #1 Most Important Task</label>
              <Input value={tomorrowTopTask} onChange={(e) => setTomorrowTopTask(e.target.value)} placeholder="Win this first tomorrow" className="mt-1" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {[
              { label: 'Energy', val: energy, set: setEnergy },
              { label: 'Focus', val: focus, set: setFocus },
              { label: 'Mood', val: mood, set: setMood },
              { label: 'Satisfaction', val: satisfaction, set: setSatisfaction },
            ].map((r) => (
              <div key={r.label} className="rounded-xl bg-zinc-900/80 border border-white/10 p-2.5 text-center">
                <div className="text-[11px] text-zinc-400">{r.label}</div>
                <div className="flex justify-center gap-1 mt-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => r.set(n)}
                      className={`h-6 w-6 rounded-md text-xs font-semibold cursor-pointer ${
                        r.val >= n ? 'bg-purple-500 text-white' : 'bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <OfflinePosterVisual card={eveningCard} compact />

          <Button type="submit" variant="purple" className="w-full">
            Save Private Reflection & Rest Well
          </Button>
        </form>
      </Card>
    </div>
  );
}
