import React, { useEffect, useState } from 'react';
import { Clock, Play, Sparkles, X, CheckCircle2, Zap } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Button, Card } from '@/components/ui/Primitives';
import { recommendPoster } from '@/lib/posterEngine';
import { OfflinePosterVisual, PinterestEmbed } from '@/components/pinterest/PinterestEmbed';
import { OFFLINE_POSTER_CARDS } from '@/data/posterCategories';
import { getLocalTimeParts } from '@/lib/timezone';

const OBSTACLES = [
  { id: 'tired', label: 'Tiredness / Low energy', tip: 'Drink a glass of water, stand up for 30 seconds, and do only the 2-minute minimum version.' },
  { id: 'distracted', label: 'Phone / Distractions', tip: 'Place your phone face-down in another room for just 5 minutes. You can check it right after.' },
  { id: 'unmotivated', label: 'Lack of motivation', tip: 'Motivation arrives AFTER you start, not before. Commit to 2 tiny minutes.' },
  { id: 'stressed', label: 'Stress / Overwhelmed', tip: 'Take 3 slow breaths (4s in, 6s out). Pick ONE tiny step and ignore the rest for now.' },
  { id: 'unclear', label: 'Unclear where to begin', tip: 'Open the document, notebook, or shoes right now — setup counts as starting.' },
  { id: 'toomuch', label: 'Feels like too much work', tip: 'Shrink the task by 90%. Five minutes beats zero every single time.' },
];

export function ProcrastinationRescueModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { workspace, todayDate, isOnline, recordFocusSession, pushToast } = useApp();
  const [selectedObstacle, setSelectedObstacle] = useState<string | null>(null);
  const [timerEndAt, setTimerEndAt] = useState<number | null>(null);
  const [timerDurationMin, setTimerDurationMin] = useState<2 | 5>(2);
  const [remainingSec, setRemainingSec] = useState(0);
  const [startedDone, setStartedDone] = useState(false);

  useEffect(() => {
    if (!timerEndAt) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        setTimerEndAt(null);
        setStartedDone(true);
        void recordFocusSession({
          mode: timerDurationMin === 2 ? 'rescue_2' : 'rescue_5',
          plannedMinutes: timerDurationMin,
          actualMinutes: timerDurationMin,
          startedAt: new Date(Date.now() - timerDurationMin * 60000).toISOString(),
          endedAt: new Date().toISOString(),
          completed: true,
        });
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [timerEndAt, timerDurationMin, recordFocusSession]);

  if (!open || !workspace) return null;

  const obstacleObj = OBSTACLES.find((o) => o.id === selectedObstacle);
  const nextPendingHabit = workspace.habits.find(
    (h) =>
      !h.archivedAt &&
      !workspace.habitLogs.some(
        (l) => l.habitId === h.id && l.logDate === todayDate && (l.status === 'completed' || l.status === 'minimum_completed')
      )
  );

  const localHour = getLocalTimeParts(new Date(), workspace.profile.timezone).hour;
  const poster = recommendPoster({
    localHour,
    todayDate,
    userInterests: workspace.profile.posterInterests,
    needsComeback: false,
    isProcrastinating: true,
    userPins: workspace.pinterestPins,
    favoritePosters: workspace.favoritePosters,
    posterHistory: workspace.posterHistory,
    disableExternalEmbeds: workspace.settings.disableExternalEmbeds,
  });

  const startStarterTimer = (mins: 2 | 5) => {
    setTimerDurationMin(mins);
    setStartedDone(false);
    setTimerEndAt(Date.now() + mins * 60 * 1000);
    pushToast('You Started!', `Just focus for ${mins} minutes — you’ve already beaten inertia.`);
  };

  const minsDisplay = `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <Card className="w-full max-w-xl max-h-[92dvh] overflow-y-auto space-y-5 border-amber-500/35">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-bold font-display">Procrastination Rescue</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Dismiss rescue mode">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <p className="text-xs text-zinc-400">
          Zero guilt. You don’t need to feel motivated — you just need a tiny 2-minute entry ramp.
        </p>

        {/* Step 1: Ask what's stopping them */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-zinc-200">1. What’s stopping you right now?</div>
          <div className="grid grid-cols-2 gap-2">
            {OBSTACLES.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSelectedObstacle(o.id)}
                className={`text-left px-3 py-2.5 rounded-xl border text-xs transition-all cursor-pointer ${
                  selectedObstacle === o.id
                    ? 'bg-amber-500/20 border-amber-400 text-amber-100 font-medium'
                    : 'bg-zinc-900/70 border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {/* Step 2: Rule-based tailored advice + Personal Why */}
        {obstacleObj && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-1.5 text-xs">
            <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" /> Smallest Achievable Action
            </div>
            <p className="text-zinc-200">{obstacleObj.tip}</p>
            {nextPendingHabit && (
              <p className="text-emerald-200 pt-1">
                <strong>Micro-mission for “{nextPendingHabit.name}”:</strong>{' '}
                {nextPendingHabit.minimumVersion || 'Do just 2 focused minutes right now.'}
              </p>
            )}
          </div>
        )}

        {workspace.profile.disciplineWhy && (
          <div className="rounded-xl bg-purple-500/10 border border-purple-500/30 p-3 text-xs text-purple-200">
            <span className="font-semibold uppercase tracking-wider text-[10px] text-purple-400 block mb-1">
              Your Personal Why
            </span>
            “{workspace.profile.disciplineWhy}”
          </div>
        )}

        {/* Step 3: Action Poster */}
        {poster.type === 'pin' && poster.pin ? (
          <PinterestEmbed
            type="pin"
            url={poster.pin.pinUrl}
            title={poster.pin.title}
            width="medium"
            disableExternalEmbeds={workspace.settings.disableExternalEmbeds}
            isOnline={isOnline}
            fallbackCard={OFFLINE_POSTER_CARDS.find((c) => c.categorySlug === 'stop-procrastinating') ?? OFFLINE_POSTER_CARDS[0]}
          />
        ) : (
          poster.offlineCard && <OfflinePosterVisual card={poster.offlineCard} compact />
        )}

        {/* Step 4: 2-Min or 5-Min Starter Timer */}
        <div className="rounded-2xl border border-white/10 bg-zinc-900/80 p-4 text-center space-y-3">
          {startedDone ? (
            <div className="space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
              <div className="font-display font-bold text-base text-white">
                You broke inertia! (+8 XP earned)
              </div>
              <p className="text-xs text-zinc-400">
                Keep riding the momentum or stop proudly knowing you showed up.
              </p>
            </div>
          ) : timerEndAt ? (
            <div className="space-y-2">
              <div className="text-xs text-emerald-400 font-semibold uppercase tracking-wider">
                Starter Timer Running — Just Begin!
              </div>
              <div className="text-4xl font-bold font-display text-white tabular-nums">{minsDisplay}</div>
              <Button variant="secondary" size="sm" onClick={() => setTimerEndAt(null)}>
                Stop Timer
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-xs font-medium text-zinc-300 flex items-center justify-center gap-1.5">
                <Clock className="h-4 w-4 text-emerald-400" /> Launch a guilt-free starter timer
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Button onClick={() => startStarterTimer(2)}>
                  <Play className="h-4 w-4" /> Start 2-Min Timer
                </Button>
                <Button variant="purple" onClick={() => startStarterTimer(5)}>
                  <Play className="h-4 w-4" /> Start 5-Min Timer
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="text-center">
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer"
          >
            Dismiss without penalty
          </button>
        </div>
      </Card>
    </div>
  );
}
