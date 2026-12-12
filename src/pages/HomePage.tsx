import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  Check,
  ChevronRight,
  Clock,
  ExternalLink,
  Flame,
  Heart,
  Maximize2,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sunrise,
  Target,
  Timer,
  Undo2,
  Users,
  Zap,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Badge, Button, Card, ProgressRing } from '@/components/ui/Primitives';
import { CharacterRenderer } from '@/components/character/CharacterRenderer';
import {
  OfflinePosterVisual,
  PinterestEmbed,
  PosterFullscreenModal,
  type FullscreenPosterTarget,
} from '@/components/pinterest/PinterestEmbed';
import { formatReadableDate, getLocalTimeParts, getTimeOfDayGreeting } from '@/lib/timezone';
import { computeLevelProgress } from '@/lib/xp';
import {
  computeDaySummary,
  computeRangeConsistency,
  computeStreaksAndComeback,
  isHabitEligibleOnDate,
} from '@/lib/streaks';
import { recommendPoster } from '@/lib/posterEngine';
import { evaluateDifficultySuggestions } from '@/lib/difficulty';
import { OFFLINE_POSTER_CARDS } from '@/data/posterCategories';

export function HomePage(props: {
  onOpenMotivateMe: () => void;
  onOpenRescue: () => void;
  onOpenMorning: () => void;
  onOpenEvening: () => void;
}) {
  const { workspace } = useApp();
  if (!workspace) return null;
  return <HomePageInner {...props} workspace={workspace} />;
}

function HomePageInner({
  workspace,
  onOpenMotivateMe,
  onOpenRescue,
  onOpenMorning,
  onOpenEvening,
}: {
  workspace: NonNullable<ReturnType<typeof useApp>['workspace']>;
  onOpenMotivateMe: () => void;
  onOpenRescue: () => void;
  onOpenMorning: () => void;
  onOpenEvening: () => void;
}) {
  const {
    duoRoom,
    todayDate,
    isOnline,
    characterAnim,
    setActiveTab,
    completeHabit,
    undoHabit,
    updateProfile,
    updateHabit,
    toggleFavoritePoster,
    recordPosterDisplay,
    markPinUnavailable,
    dismissNotification,
    snoozeNotification,
    pushToast,
  } = useApp();

  const [posterOffset, setPosterOffset] = useState(0);
  const [boardRefreshKey, setBoardRefreshKey] = useState(0);
  const [heroPosterView, setHeroPosterView] = useState<'auto' | 'daily' | 'board'>('auto');
  const [fullscreenPoster, setFullscreenPoster] = useState<FullscreenPosterTarget | null>(null);
  const [showNotifs, setShowNotifs] = useState(false);
  const [dismissedRules, setDismissedRules] = useState<string[]>([]);
  const [avatarTapped, setAvatarTapped] = useState(false);
  const [xpBurstHabitId, setXpBurstHabitId] = useState<string | null>(null);

  const handleToggleHabit = async (habitId: string, targetValue: number, isDone: boolean) => {
    if (isDone) {
      await undoHabit(habitId);
      return;
    }
    setXpBurstHabitId(habitId);
    setTimeout(() => setXpBurstHabitId((cur) => (cur === habitId ? null : cur)), 1100);
    await completeHabit(habitId, 'completed', targetValue);
  };

  const { profile, settings, character, habits, habitLogs, wakeupLogs, comebackLogs } = workspace;
  const activeHabits = useMemo(
    () =>
      habits
        .filter((h) => !h.archivedAt)
        .sort((a, b) => Number(b.isPriority) - Number(a.isPriority) || a.sortOrder - b.sortOrder),
    [habits]
  );

  const localTime = getLocalTimeParts(new Date(), profile.timezone);
  const greetingInfo = getTimeOfDayGreeting(localTime.hour, profile.displayName);
  const readableDate = formatReadableDate(new Date(), profile.timezone);

  const todaySummary = useMemo(() => computeDaySummary(habits, habitLogs, todayDate), [habits, habitLogs, todayDate]);
  const streaks = useMemo(
    () => computeStreaksAndComeback(habits, habitLogs, todayDate, comebackLogs),
    [habits, habitLogs, todayDate, comebackLogs]
  );
  const weekly = useMemo(() => computeRangeConsistency(habits, habitLogs, todayDate, 7), [habits, habitLogs, todayDate]);
  const levelProg = useMemo(() => computeLevelProgress(character.totalXp), [character.totalXp]);

  const todaysEligibleHabits = useMemo(
    () => activeHabits.filter((h) => isHabitEligibleOnDate(h, todayDate)),
    [activeHabits, todayDate]
  );

  const nextUpcomingHabit = useMemo(() => {
    return (
      todaysEligibleHabits.find((h) => {
        const log = habitLogs.find((l) => l.habitId === h.id && l.logDate === todayDate);
        return !log || log.status === 'pending' || log.status === 'in_progress';
      }) ?? null
    );
  }, [todaysEligibleHabits, habitLogs, todayDate]);

  const recommendedPoster = useMemo(
    () =>
      recommendPoster({
        localHour: localTime.hour,
        todayDate,
        userInterests: profile.posterInterests,
        upcomingHabit: nextUpcomingHabit,
        needsComeback: streaks.needsComebackToday,
        userPins: workspace.pinterestPins,
        favoritePosters: workspace.favoritePosters,
        posterHistory: workspace.posterHistory,
        disableExternalEmbeds: settings.disableExternalEmbeds,
        offsetIndex: posterOffset,
      }),
    [
      localTime.hour,
      todayDate,
      profile.posterInterests,
      nextUpcomingHabit,
      streaks.needsComebackToday,
      workspace.pinterestPins,
      workspace.favoritePosters,
      workspace.posterHistory,
      settings.disableExternalEmbeds,
      posterOffset,
    ]
  );

  useEffect(() => {
    void recordPosterDisplay(
      recommendedPoster.type,
      recommendedPoster.id,
      recommendedPoster.categorySlug,
      recommendedPoster.contextReason
    );
  }, [recommendedPoster.id, recommendedPoster.type, recommendedPoster.categorySlug, recommendedPoster.contextReason, recordPosterDisplay]);

  const isPosterFav = workspace.favoritePosters.includes(`${recommendedPoster.type}:${recommendedPoster.id}`);
  const primaryBoard = workspace.pinterestBoards[0] ?? null;
  const showingBoard =
    heroPosterView === 'board' ||
    (heroPosterView === 'auto' &&
      workspace.pinterestPins.length === 0 &&
      Boolean(primaryBoard) &&
      !settings.disableExternalEmbeds);
  const isBoardFav = primaryBoard ? workspace.favoritePosters.includes(`board:${primaryBoard.id}`) : false;
  const difficultySuggestions = useMemo(
    () =>
      evaluateDifficultySuggestions(habits, habitLogs, wakeupLogs, todayDate).filter(
        (s) => !dismissedRules.includes(s.id)
      ),
    [habits, habitLogs, wakeupLogs, todayDate, dismissedRules]
  );

  const unreadNotifs = workspace.notifications.filter((n) => !n.readAt);
  const activeChallenge = workspace.challenges.find((c) => c.status === 'active');
  const visionPreview = workspace.visionBoardItems.slice(0, 3);

  return (
    <div className="space-y-5">
      {/* 1. HEADER */}
      <header className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-medium text-emerald-400 uppercase tracking-wider">{readableDate}</div>
          <h1 className="text-2xl sm:text-3xl font-bold font-display tracking-tight">{greetingInfo.greeting}</h1>
          <p className="text-xs sm:text-sm text-zinc-400">{greetingInfo.tagline}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0 relative">
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setShowNotifs((v) => !v)}
            aria-label="Notifications"
            className="relative"
          >
            <Bell className="h-4.5 w-4.5" />
            {unreadNotifs.length > 0 && (
              <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-emerald-500 text-[10px] font-bold text-zinc-950 flex items-center justify-center">
                {unreadNotifs.length}
              </span>
            )}
          </Button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            aria-label="Open profile"
            className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-500 to-purple-600 text-zinc-950 font-display font-bold text-sm flex items-center justify-center shadow-lg cursor-pointer"
          >
            {profile.displayName.slice(0, 2).toUpperCase()}
          </button>

          {showNotifs && (
            <div className="absolute right-0 top-12 z-40 w-80 rounded-2xl border border-white/15 bg-zinc-950/95 backdrop-blur-xl p-3.5 shadow-2xl space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Smart Reminders</span>
                <button type="button" onClick={() => setShowNotifs(false)} className="text-zinc-400 hover:text-white cursor-pointer">
                  Close
                </button>
              </div>
              {unreadNotifs.length === 0 ? (
                <p className="text-xs text-zinc-400 py-3 text-center">
                  All clear! Your private habit & comeback reminders will appear here.
                </p>
              ) : (
                unreadNotifs.map((n) => (
                  <div key={n.id} className="rounded-xl bg-zinc-900/90 border border-white/10 p-2.5 text-xs space-y-1">
                    <div className="font-semibold text-zinc-100">{n.title}</div>
                    <p className="text-zinc-400">{n.body}</p>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void snoozeNotification(n.id, 15)}
                        className="text-amber-400 font-medium cursor-pointer"
                      >
                        Snooze 15m
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void dismissNotification(n.id);
                          setActiveTab(n.targetTab);
                          setShowNotifs(false);
                        }}
                        className="text-emerald-400 font-medium cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </header>

      {/* Quick Routine & Action Strip */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <Button size="sm" variant="amber" className="shrink-0" onClick={onOpenMorning}>
          <Sunrise className="h-3.5 w-3.5" /> Morning Routine
        </Button>
        <Button size="sm" variant="purple" className="shrink-0" onClick={onOpenMotivateMe}>
          <Flame className="h-3.5 w-3.5" /> MOTIVATE ME
        </Button>
        <Button size="sm" variant="secondary" className="shrink-0" onClick={onOpenRescue}>
          <Zap className="h-3.5 w-3.5 text-amber-400" /> I don’t feel like doing it
        </Button>
        <Button size="sm" variant="secondary" className="shrink-0" onClick={onOpenEvening}>
          <Moon className="h-3.5 w-3.5 text-purple-400" /> Evening Reflection
        </Button>
      </div>

      {/* 2. NEVER MISS TWICE — COMEBACK BANNER (when yesterday was missed) */}
      {streaks.needsComebackToday && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-purple-500/40 bg-gradient-to-r from-purple-950/70 via-zinc-900 to-emerald-950/60 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <Badge tone="purple">
                <RotateCcw className="h-3 w-3" /> Never Miss Twice — Comeback Mission
              </Badge>
              <h2 className="text-lg font-bold font-display text-white">
                Yesterday is finished. Win today with one small action.
              </h2>
              <p className="text-xs text-zinc-300">
                Your Level ({character.level}), XP ({character.totalXp}), and achievements are 100% preserved. Complete any single habit today to earn a <strong>+20 Comeback XP</strong> bonus.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                if (nextUpcomingHabit) {
                  void completeHabit(nextUpcomingHabit.id, 'minimum_completed');
                }
              }}
              disabled={!nextUpcomingHabit}
            >
              Complete 1 Micro-Habit (+25 XP)
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void updateProfile({ easyModeActive: !profile.easyModeActive })}
            >
              {profile.easyModeActive ? 'Exit Easy Mode' : 'Activate Easy Mode'}
            </Button>
          </div>
        </motion.div>
      )}

      {/* 3. DAILY MOTIVATIONAL POSTER HERO (Central visual anchor) */}
      <section aria-label="Daily Motivational Poster" className="space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
              Poster of the Day
            </h2>
            {primaryBoard && (
              <div className="inline-flex rounded-lg bg-zinc-900 border border-white/10 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setHeroPosterView('board')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    showingBoard ? 'bg-emerald-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Live Board
                </button>
                <button
                  type="button"
                  onClick={() => setHeroPosterView('daily')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    !showingBoard ? 'bg-emerald-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Daily Card
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              aria-label="Favorite poster"
              onClick={() =>
                showingBoard && primaryBoard
                  ? void toggleFavoritePoster('board', primaryBoard.id)
                  : void toggleFavoritePoster(recommendedPoster.type, recommendedPoster.id)
              }
            >
              <Heart
                className={`h-4 w-4 ${(showingBoard ? isBoardFav : isPosterFav) ? 'fill-rose-500 text-rose-500' : ''}`}
              />
            </Button>
            {showingBoard && primaryBoard ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setBoardRefreshKey((k) => k + 1);
                  pushToast('Board Refreshed', 'Fetching latest pins saved to your Pinterest board.');
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setPosterOffset((n) => n + 1)}>
                Next Poster
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (showingBoard && primaryBoard) {
                  setFullscreenPoster({
                    kind: 'board',
                    id: primaryBoard.id,
                    title: primaryBoard.title,
                    categorySlug: primaryBoard.categorySlug,
                    url: primaryBoard.boardUrl,
                    offlineCard: OFFLINE_POSTER_CARDS[0],
                  });
                } else if (recommendedPoster.type === 'pin' && recommendedPoster.pin) {
                  setFullscreenPoster({
                    kind: 'pin',
                    id: recommendedPoster.pin.id,
                    title: recommendedPoster.pin.title || 'Saved Pinterest Poster',
                    categorySlug: recommendedPoster.categorySlug,
                    url: recommendedPoster.pin.pinUrl,
                    offlineCard: OFFLINE_POSTER_CARDS[0],
                  });
                } else if (recommendedPoster.offlineCard) {
                  setFullscreenPoster({
                    kind: 'offline_card',
                    id: recommendedPoster.offlineCard.id,
                    title: recommendedPoster.offlineCard.headline,
                    categorySlug: recommendedPoster.categorySlug,
                    offlineCard: recommendedPoster.offlineCard,
                  });
                }
              }}
              aria-label="Fullscreen poster view"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {showingBoard && primaryBoard ? (
          <Card className="p-3 sm:p-4 space-y-2">
            <PinterestEmbed
              type="board"
              url={primaryBoard.boardUrl}
              title={primaryBoard.title}
              refreshKey={boardRefreshKey}
              boardWidth={780}
              boardHeight={300}
              disableExternalEmbeds={settings.disableExternalEmbeds}
              isOnline={isOnline}
              fallbackCard={OFFLINE_POSTER_CARDS[0]}
            />
          </Card>
        ) : recommendedPoster.type === 'pin' && recommendedPoster.pin ? (
          <Card className="p-3 sm:p-4">
            <PinterestEmbed
              type="pin"
              url={recommendedPoster.pin.pinUrl}
              title={recommendedPoster.pin.title}
              creatorAttribution={recommendedPoster.pin.creatorAttribution}
              width="large"
              disableExternalEmbeds={settings.disableExternalEmbeds}
              isOnline={isOnline}
              fallbackCard={
                OFFLINE_POSTER_CARDS.find((c) => c.categorySlug === recommendedPoster.categorySlug) ??
                OFFLINE_POSTER_CARDS[0]
              }
              onUnavailable={() => void markPinUnavailable(recommendedPoster.pin!.id)}
            />
          </Card>
        ) : (
          recommendedPoster.offlineCard && (
            <OfflinePosterVisual
              card={recommendedPoster.offlineCard}
              contextReason={recommendedPoster.contextReason}
            />
          )
        )}

        <div className="flex items-center justify-between gap-2 px-1 text-xs">
          <span className="text-zinc-500">
            {workspace.pinterestPins.length > 0
              ? `${workspace.pinterestPins.length} synced pins • Daily rotation`
              : 'Live Pinterest Motivation Board'}
          </span>
          <div className="flex items-center gap-3 shrink-0">
            {primaryBoard && (
              <a
                href={primaryBoard.boardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-400 font-medium hover:text-emerald-300 inline-flex items-center gap-1"
              >
                Open Board <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('motivation')}
              className="text-purple-300 font-medium hover:text-purple-200 inline-flex items-center gap-0.5 cursor-pointer"
            >
              Gallery <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      <PosterFullscreenModal
        item={fullscreenPoster}
        isFavorite={
          fullscreenPoster
            ? workspace.favoritePosters.includes(`${fullscreenPoster.kind}:${fullscreenPoster.id}`)
            : false
        }
        onToggleFavorite={
          fullscreenPoster
            ? () => void toggleFavoritePoster(fullscreenPoster.kind, fullscreenPoster.id)
            : undefined
        }
        onNext={
          fullscreenPoster && fullscreenPoster.kind !== 'board'
            ? () => setPosterOffset((n) => n + 1)
            : undefined
        }
        onClose={() => setFullscreenPoster(null)}
        disableExternalEmbeds={settings.disableExternalEmbeds}
        isOnline={isOnline}
      />

      {/* 4. SIDE-BY-SIDE CHARACTERS SECTION (Strict Privacy Boundary) */}
      <section aria-label="DUO Characters">
        <Card className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="font-display font-bold text-base">
                {duoRoom ? duoRoom.name : 'Your Discipline Avatar'}
              </h2>
              <p className="text-[11px] text-zinc-400 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {duoRoom
                  ? 'Private DUO Room — individual habits & activity are never shared'
                  : 'Solo Mode — invite 1 friend anytime without surveillance'}
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setActiveTab('profile')}>
              {duoRoom ? 'Customize / Privacy' : 'Create or Join DUO Room'}
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Current User Character (Interactive tap-to-celebrate) */}
            <motion.div
              whileTap={{ scale: 0.985 }}
              onClick={() => {
                setAvatarTapped(true);
                setTimeout(() => setAvatarTapped(false), 1200);
              }}
              className="rounded-2xl border border-emerald-500/25 bg-zinc-950/60 p-4 flex items-center gap-4 cursor-pointer hover:border-emerald-400/45 transition-colors"
            >
              <CharacterRenderer
                name={character.characterName}
                style={character.style}
                customization={character.customization}
                level={character.level}
                evolutionStage={character.evolutionStage}
                animationState={avatarTapped ? 'celebrating' : characterAnim}
                size="sm"
              />
              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-base truncate">{character.characterName}</span>
                    <Badge tone="emerald">You</Badge>
                  </div>
                  <div className="text-xs text-zinc-400">
                    Lv.{character.level} • {character.evolutionStage}
                  </div>
                </div>

                {/* XP Progress Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>{levelProg.currentLevelXp} / {levelProg.xpForNextLevel} XP</span>
                    <span>{levelProg.progressPercent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                      style={{ width: `${levelProg.progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-[11px] text-zinc-300">
                  <span>🔥 {streaks.currentStreak}d</span>
                  <span>✅ {todaySummary.completionPercent}%</span>
                  <span>🪙 {character.coins}</span>
                </div>
              </div>
            </motion.div>

            {/* Friend's Character OR Solo Invite Slot */}
            {duoRoom?.partner ? (
              <div className="rounded-2xl border border-purple-500/25 bg-zinc-950/60 p-4 flex items-center gap-4">
                <CharacterRenderer
                  name={duoRoom.partner.characterName}
                  style={duoRoom.partner.characterStyle}
                  customization={duoRoom.partner.customization}
                  level={duoRoom.partner.level}
                  evolutionStage={duoRoom.partner.evolutionStage}
                  isPartner={true}
                  size="sm"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-base truncate">
                      {duoRoom.partner.characterName}
                    </span>
                    <Badge tone="purple">Partner</Badge>
                  </div>
                  <div className="text-xs text-zinc-400">
                    {duoRoom.partner.level !== null
                      ? `Lv.${duoRoom.partner.level} • ${duoRoom.partner.evolutionStage}`
                      : 'Growing alongside you'}
                  </div>
                  {duoRoom.partner.overallChallengePercent !== null && (
                    <div className="text-xs text-purple-300">
                      Challenge: <strong>{duoRoom.partner.overallChallengePercent}%</strong>
                    </div>
                  )}
                  <div className="text-[11px] text-zinc-500">Private habits never shared</div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/15 bg-zinc-950/40 p-4 flex flex-col items-center justify-center text-center gap-2">
                <Users className="h-6 w-6 text-purple-400" />
                <div className="text-sm font-semibold">
                  {duoRoom ? 'Waiting for your friend' : 'Solo Mode Active'}
                </div>
                <p className="text-xs text-zinc-400 max-w-xs">
                  {duoRoom?.inviteCode
                    ? `Code: ${duoRoom.inviteCode} (24h)`
                    : 'Invite 1 friend privately — only avatar & name are shared.'}
                </p>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('profile')}>
                  Manage DUO Room
                </Button>
              </div>
            )}
          </div>
        </Card>
      </section>

      {/* 5. TODAY'S MISSIONS CHECKLIST */}
      <section aria-label="Today's Missions" className="space-y-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="font-display font-bold text-lg">Today’s Missions</h2>
              <p className="text-xs text-zinc-400">
                {todaySummary.totalCompletedCount} of {todaySummary.eligibleCount} done ({todaySummary.completionPercent}%)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={profile.easyModeActive ? 'purple' : 'secondary'}
                onClick={() => void updateProfile({ easyModeActive: !profile.easyModeActive })}
              >
                <Zap className="h-3.5 w-3.5" /> {profile.easyModeActive ? 'Easy Mode: ON' : 'Easy Mode'}
              </Button>
              <Button size="sm" onClick={() => setActiveTab('missions')}>
                <Plus className="h-3.5 w-3.5" /> Manage
              </Button>
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-zinc-800/80 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-emerald-500 to-purple-500 rounded-full"
              initial={false}
              animate={{ width: `${todaySummary.completionPercent}%` }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            />
          </div>
        </div>

        {todaysEligibleHabits.length === 0 ? (
          <Card className="text-center py-6 space-y-2.5">
            <Target className="h-7 w-7 text-emerald-400 mx-auto" />
            <div className="font-semibold text-sm">No missions scheduled today</div>
            <Button size="sm" onClick={() => setActiveTab('missions')}>Add Your First Habit</Button>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {todaysEligibleHabits.map((h) => {
              const log = habitLogs.find((l) => l.habitId === h.id && l.logDate === todayDate);
              const isFull = log?.status === 'completed';
              const isMin = log?.status === 'minimum_completed';
              const isDone = isFull || isMin;
              const xpReward = profile.easyModeActive ? 5 : h.isPriority || h.difficulty !== 'normal' ? 20 : 10;

              return (
                <motion.div
                  key={h.id}
                  layout
                  transition={{ duration: 0.18 }}
                >
                  <Card
                    className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 border transition-all ${
                      isDone ? 'border-emerald-500/35 bg-emerald-950/15' : 'border-white/10 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.85 }}
                        onClick={() => void handleToggleHabit(h.id, h.targetValue, isDone)}
                        aria-label={isDone ? `Mark ${h.name} incomplete` : `Toggle ${h.name} complete`}
                        className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 border transition-all cursor-pointer ${
                          isDone
                            ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                            : 'border-white/15 hover:border-emerald-400/50'
                        }`}
                        style={!isDone ? { backgroundColor: `${h.color}20`, color: h.color } : undefined}
                      >
                        {isDone ? <Check className="h-5 w-5" /> : <Target className="h-5 w-5" />}
                      </motion.button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`font-semibold text-sm truncate ${isDone ? 'line-through text-zinc-400' : ''}`}>
                            {h.name}
                          </span>
                          {h.isPriority && <Badge tone="emerald">Priority</Badge>}
                          {isMin && <Badge tone="purple">Minimum</Badge>}
                          {xpBurstHabitId === h.id && (
                            <motion.span
                              initial={{ opacity: 0, y: 4, scale: 0.9 }}
                              animate={{ opacity: 1, y: -2, scale: 1 }}
                              className="text-[11px] font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full"
                            >
                              +{xpReward} XP!
                            </motion.span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-2 mt-0.5">
                          {h.targetTime && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {h.targetTime}
                            </span>
                          )}
                          <span>
                            {profile.easyModeActive && h.minimumVersion
                              ? `Easy: ${h.minimumVersion}`
                              : `${h.targetValue} ${h.targetUnit}`}
                          </span>
                          <span className="text-emerald-400 font-medium">+{xpReward} XP</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isDone ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void undoHabit(h.id)}
                          aria-label={`Undo ${h.name}`}
                        >
                          <Undo2 className="h-4 w-4" /> Undo
                        </Button>
                      ) : (
                        <>
                          {profile.easyModeActive ? (
                            <Button
                              size="sm"
                              variant="purple"
                              onClick={() => void completeHabit(h.id, 'minimum_completed', 1)}
                            >
                              Done (Easy)
                            </Button>
                          ) : (
                            <>
                              {h.minimumVersion && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  title={`Minimum version: ${h.minimumVersion}`}
                                  onClick={() => void completeHabit(h.id, 'minimum_completed', 1)}
                                >
                                  Min
                                </Button>
                              )}
                              <Button
                                size="sm"
                                onClick={() => void handleToggleHabit(h.id, h.targetValue, false)}
                              >
                                Complete
                              </Button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. PROGRESS, NEXT HABIT, WEEKLY OVERVIEW & VISION PREVIEW */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Progress Ring & Streak */}
        <Card className="flex items-center justify-between gap-4">
          <ProgressRing percent={todaySummary.completionPercent} label={`${todaySummary.completionPercent}%`} sublabel="Today" />
          <div className="flex-1 space-y-1.5">
            <div className="text-xs text-zinc-400">Current Streak</div>
            <div className="text-2xl font-bold font-display text-white">{streaks.currentStreak} days</div>
            <div className="text-[11px] text-emerald-400">
              Best: {streaks.longestStreak}d • Comebacks: {streaks.totalComebacks}
            </div>
          </div>
        </Card>

        {/* Next Upcoming Habit + Quick Focus */}
        <Card className="flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs text-zinc-400">Next Upcoming Mission</div>
            <div className="font-display font-bold text-base mt-0.5 truncate">
              {nextUpcomingHabit ? nextUpcomingHabit.name : 'All missions complete!'}
            </div>
            <div className="text-xs text-zinc-400 mt-0.5">
              {nextUpcomingHabit
                ? `${nextUpcomingHabit.targetTime || 'Anytime'} • ${nextUpcomingHabit.targetValue} ${nextUpcomingHabit.targetUnit}`
                : 'Incredible discipline today.'}
            </div>
          </div>
          <Button size="sm" variant="secondary" className="w-full" onClick={() => setActiveTab('missions')}>
            <Timer className="h-4 w-4 text-emerald-400" /> Open Focus Timer
          </Button>
        </Card>

        {/* Weekly Consistency Mini Chart */}
        <Card className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-400">7-Day Consistency</span>
            <span className="text-sm font-bold text-emerald-400">{weekly.consistencyPercent}%</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5 items-end h-14 pt-2">
            {weekly.dailySeries.map((d) => (
              <div key={d.date} className="flex flex-col items-center gap-1 h-full justify-end">
                <div className="w-full bg-zinc-800 rounded-md h-10 flex items-end overflow-hidden">
                  <div
                    className="w-full bg-gradient-to-t from-emerald-500 to-teal-300 rounded-md transition-all"
                    style={{ height: `${Math.max(8, d.completionPercent)}%` }}
                  />
                </div>
                <span className="text-[9px] text-zinc-500">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Smart Rule-Based Difficulty Suggestions */}
      {difficultySuggestions.length > 0 && (
        <Card className="space-y-3 border-emerald-500/25">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm">Smart Schedule & Difficulty Insights</h3>
            <Badge tone="default">Rule-Based • Your Approval Required</Badge>
          </div>
          <div className="space-y-2">
            {difficultySuggestions.map((s) => (
              <div
                key={s.id}
                className="rounded-xl bg-zinc-900/70 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-zinc-100">{s.title}</div>
                  <p className="text-[11px] text-zinc-400">{s.explanation}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    onClick={async () => {
                      if (s.proposedChange?.enableEasyMode) {
                        await updateProfile({ easyModeActive: true });
                      } else if (s.habitId && s.proposedChange?.targetValue) {
                        await updateHabit(s.habitId, { targetValue: s.proposedChange.targetValue });
                      } else if (s.habitId && s.proposedChange?.routineSlot) {
                        await updateHabit(s.habitId, { routineSlot: s.proposedChange.routineSlot });
                      } else {
                        setActiveTab('missions');
                      }
                      setDismissedRules((prev) => [...prev, s.id]);
                      pushToast('Adjustment applied', s.title);
                    }}
                  >
                    {s.actionLabel}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDismissedRules((prev) => [...prev, s.id])}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Personal Challenge & Vision Board Preview */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm">Active Personal Challenge</h3>
            <button
              type="button"
              onClick={() => setActiveTab('missions')}
              className="text-xs text-emerald-400 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          {activeChallenge ? (
            <div className="space-y-2">
              <div className="flex justify-between text-sm font-semibold">
                <span>{activeChallenge.name}</span>
                <span className="text-emerald-400">
                  {Math.min(100, Math.round((activeChallenge.completedDates.length / activeChallenge.durationDays) * 100))}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-purple-500 to-emerald-500"
                  style={{
                    width: `${Math.min(100, Math.round((activeChallenge.completedDates.length / activeChallenge.durationDays) * 100))}%`,
                  }}
                />
              </div>
              <div className="text-xs text-zinc-400">
                {activeChallenge.completedDates.length} / {activeChallenge.durationDays} days logged
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              Ready for a 7-day wake-up or 21-day consistency challenge? Launch one from Missions!
            </p>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm">Personal Vision Board</h3>
            <button
              type="button"
              onClick={() => setActiveTab('motivation')}
              className="text-xs text-purple-400 hover:underline cursor-pointer"
            >
              Open Board
            </button>
          </div>
          {visionPreview.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {visionPreview.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-white/10 bg-zinc-900/70 p-2 text-[11px] truncate"
                >
                  {v.mediaDataUrl ? (
                    <img src={v.mediaDataUrl} alt={v.title} className="h-14 w-full object-cover rounded-lg mb-1" />
                  ) : null}
                  <div className="font-medium truncate">{v.title}</div>
                  <div className="text-emerald-400 text-[10px]">{v.progressPercent}%</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              Pin your dream career, health, or lifestyle goals privately on your Vision Board.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
