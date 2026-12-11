import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import type {
  AchievementDef,
  AppNotification,
  ChallengeItem,
  CharacterAnimationState,
  CharacterCustomization,
  CharacterStyle,
  DailyPlan,
  DailyReflection,
  DuoRoomInfo,
  FocusSession,
  FutureSelfMessage,
  Habit,
  HabitLogStatus,
  MotivationVaultItem,
  NavTab,
  NotificationPreferences,
  PersonalCommitment,
  PersonalReward,
  PinterestBoardItem,
  PinterestPinItem,
  SharingPreferences,
  UserProfile,
  UserSettings,
  UserWorkspaceData,
  VisionBoardItem,
  WakeupLog,
} from '@/types/domain';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  clearOfflineQueueItem,
  createLocalDuoRoom,
  deleteLocalAccount,
  enqueueOfflineAction,
  getLocalDuoRoomForUser,
  getOfflineQueue,
  hashSecret,
  joinLocalDuoRoomByCode,
  leaveLocalDuoRoom,
  listLocalAccounts,
  loadUserWorkspace,
  purgeSessionCachesOnLogout,
  regenerateLocalInviteCode,
  saveLocalAccount,
  saveUserWorkspace,
} from '@/lib/offlineDb';
import { DEFAULT_TIMEZONE, getLocalDateString, getLocalTimeParts, timeToMinutes } from '@/lib/timezone';
import { COIN_REWARDS, computeLevelProgress, XP_REWARDS } from '@/lib/xp';
import { computeDaySummary, computeStreaksAndComeback } from '@/lib/streaks';
import { findNewlyUnlockableAchievements } from '@/data/achievementsCatalog';
import { INITIAL_PINTEREST_BOARDS } from '@/data/posterCategories';
import { SHOP_CATALOG } from '@/data/shopCatalog';
import { generateId } from '@/lib/utils';

const ACTIVE_LOCAL_USER_KEY = 'duo_active_local_user_id';

export function createInitialWorkspace(userId: string, email: string, displayName: string): UserWorkspaceData {
  const now = new Date().toISOString();
  return {
    profile: {
      id: userId,
      email,
      displayName: displayName || 'Warrior',
      timezone: DEFAULT_TIMEZONE,
      disciplineWhy: '',
      biggestGoal: '',
      struggleHabits: [],
      currentWakeTime: '08:00',
      targetWakeTime: '06:00',
      distractions: [],
      dreamLife: '',
      posterInterests: ['discipline', 'consistency', 'wake-up-early'],
      onboardingCompleted: false,
      easyModeActive: false,
      createdAt: now,
    },
    settings: {
      theme: 'dark',
      reducedMotion: false,
      disableExternalEmbeds: false,
      storageBudgetMb: 500,
      gracePeriodMinutes: 15,
      bedtimeTarget: '22:30',
      activeShopTheme: 'obsidian-emerald',
    },
    sharingPreferences: {
      shareCharacterLevel: false,
      shareChallengeProgress: false,
    },
    character: {
      userId,
      characterName: displayName || 'Kairo',
      style: 'cyberpunk_hero',
      level: 1,
      totalXp: 0,
      coins: 0,
      evolutionStage: 'Beginner',
      customization: {
        primaryColor: '#10b981',
        accentColor: '#a855f7',
        hairstyle: 'spiky',
        outfit: 'starter-cloak',
        armor: 'none',
        helmet: 'none',
        accessory: 'none',
        background: 'cyber-grid',
        energyEffect: 'none',
        pose: 'confident',
      },
    },
    inventory: [],
    habits: [],
    habitLogs: [],
    wakeupLogs: [],
    xpTransactions: [],
    coinTransactions: [],
    unlockedAchievements: [],
    personalRewards: [],
    pinterestPins: [],
    pinterestBoards: [...INITIAL_PINTEREST_BOARDS],
    favoritePosters: [],
    posterHistory: [],
    motivationVault: [],
    visionBoardItems: [],
    futureSelfMessages: [],
    commitments: [],
    focusSessions: [],
    challenges: [],
    dailyPlans: [],
    dailyReflections: [],
    comebackLogs: [],
    notificationPrefs: {
      enabled: true,
      morningMotivationTime: '06:30',
      eveningReflectionTime: '21:30',
      bedtimeReminderTime: '22:15',
      quietHoursStart: '23:00',
      quietHoursEnd: '05:30',
      categories: {
        morning_motivation: true,
        wakeup_checkin: true,
        habit_reminders: true,
        comeback_reminders: true,
        bedtime_reminders: true,
        evening_reflection: true,
        future_self: true,
        challenge_milestones: true,
        weekly_summary: true,
      },
    },
    notifications: [],
  };
}

export interface ToastNotice {
  id: string;
  title: string;
  description?: string;
  tone?: 'emerald' | 'purple' | 'amber' | 'rose';
}

interface AppContextValue {
  authMode: 'supabase' | 'local';
  authCallbackError: string | null;
  clearAuthCallbackError: () => void;
  isOnline: boolean;
  isLoading: boolean;
  userId: string | null;
  workspace: UserWorkspaceData | null;
  duoRoom: DuoRoomInfo | null;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  todayDate: string;
  characterAnim: CharacterAnimationState;
  triggerCharacterAnim: (anim: CharacterAnimationState, durationMs?: number) => void;
  toasts: ToastNotice[];
  dismissToast: (id: string) => void;
  pushToast: (title: string, description?: string, tone?: ToastNotice['tone']) => void;
  celebrationModal: { type: 'level_up' | 'achievement' | 'comeback'; title: string; subtitle: string; rewardText?: string } | null;
  closeCelebrationModal: () => void;
  pendingSyncCount: number;

  // Auth actions
  signUp: (email: string, password: string, displayName: string) => Promise<{ ok: boolean; message: string }>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  signInWithGoogle: () => Promise<{ ok: boolean; message: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  exportUserData: () => void;

  // Profile, Onboarding & Settings
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  updateSharingPreferences: (patch: Partial<SharingPreferences>) => Promise<void>;
  updateNotificationPrefs: (patch: Partial<NotificationPreferences>) => Promise<void>;
  completeOnboarding: (payload: {
    profilePatch: Partial<UserProfile>;
    characterName: string;
    characterStyle: CharacterStyle;
    initialHabits: Array<Omit<Habit, 'id' | 'userId' | 'createdAt' | 'scheduleVersions' | 'sortOrder'>>;
  }) => Promise<void>;

  // DUO Room actions
  createDuoRoom: (roomName: string) => Promise<DuoRoomInfo>;
  joinDuoRoom: (code: string) => Promise<DuoRoomInfo>;
  leaveDuoRoom: () => Promise<void>;
  regenerateInviteCode: () => Promise<{ code: string; expiresAt: string }>;
  refreshDuoRoom: () => Promise<void>;

  // Habit & Wake-Up actions
  addHabit: (habit: Omit<Habit, 'id' | 'userId' | 'createdAt' | 'scheduleVersions' | 'sortOrder'>) => Promise<void>;
  updateHabit: (habitId: string, patch: Partial<Habit>) => Promise<void>;
  archiveHabit: (habitId: string) => Promise<void>;
  deleteHabit: (habitId: string) => Promise<void>;
  reorderHabits: (orderedIds: string[]) => Promise<void>;
  completeHabit: (habitId: string, status?: 'completed' | 'minimum_completed' | 'planned_rest', actualValue?: number, logDate?: string) => Promise<void>;
  undoHabit: (habitId: string, logDate?: string) => Promise<void>;
  recordWakeupCheckin: (payload: {
    selfReportedWakeTime?: string;
    sleepDurationMinutes?: number;
    bedtimeAt?: string;
    photoDataUrl?: string;
    notes?: string;
  }) => Promise<WakeupLog>;

  // Character & Shop actions
  updateCharacter: (patch: { characterName?: string; style?: CharacterStyle; customization?: Partial<CharacterCustomization> }) => Promise<void>;
  purchaseShopItem: (itemId: string) => Promise<{ ok: boolean; message: string }>;
  equipShopItem: (itemId: string) => Promise<void>;
  addPersonalReward: (reward: Omit<PersonalReward, 'id' | 'redeemedCount'>) => Promise<void>;
  redeemPersonalReward: (rewardId: string) => Promise<{ ok: boolean; message: string }>;
  deletePersonalReward: (rewardId: string) => Promise<void>;

  // Pinterest & Motivation actions
  addPinterestPin: (pin: Omit<PinterestPinItem, 'id' | 'createdAt' | 'isAvailable'>) => Promise<void>;
  removePinterestPin: (pinId: string) => Promise<void>;
  markPinUnavailable: (pinId: string) => Promise<void>;
  addPinterestBoard: (board: Omit<PinterestBoardItem, 'id' | 'createdAt'>) => Promise<void>;
  removePinterestBoard: (boardId: string) => Promise<void>;
  toggleFavoritePoster: (posterType: 'pin' | 'board' | 'offline_card', refId: string) => Promise<void>;
  recordPosterDisplay: (posterType: 'pin' | 'offline_card', refId: string, categorySlug: string, contextReason: string) => Promise<void>;
  addVaultItem: (item: Omit<MotivationVaultItem, 'id' | 'createdAt'>) => Promise<void>;
  toggleVaultFavorite: (id: string) => Promise<void>;
  removeVaultItem: (id: string) => Promise<void>;

  // Growth: Vision Board, Future Me, Commitments, Focus, Challenges, Plans, Reflections
  addVisionItem: (item: Omit<VisionBoardItem, 'id' | 'createdAt' | 'sortOrder'>) => Promise<void>;
  updateVisionItem: (id: string, patch: Partial<VisionBoardItem>) => Promise<void>;
  reorderVisionItems: (orderedIds: string[]) => Promise<void>;
  removeVisionItem: (id: string) => Promise<void>;
  addFutureMessage: (msg: Omit<FutureSelfMessage, 'id' | 'createdAt'>) => Promise<void>;
  markFutureMessageRevisited: (id: string) => Promise<void>;
  deleteFutureMessage: (id: string) => Promise<void>;
  saveCommitment: (c: Omit<PersonalCommitment, 'id' | 'updatedAt'>) => Promise<void>;
  recordFocusSession: (session: Omit<FocusSession, 'id' | 'xpAwarded'>) => Promise<void>;
  createChallenge: (c: Omit<ChallengeItem, 'id' | 'completedDates' | 'status'>) => Promise<void>;
  logChallengeDay: (challengeId: string, dateStr?: string) => Promise<void>;
  saveDailyPlan: (plan: DailyPlan) => Promise<void>;
  saveDailyReflection: (refl: Omit<DailyReflection, 'createdAt'>) => Promise<void>;
  dismissNotification: (id: string) => Promise<void>;
  snoozeNotification: (id: string, minutes?: number) => Promise<void>;
  addInAppNotification: (n: Omit<AppNotification, 'id' | 'createdAt'>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const authMode: 'supabase' | 'local' = isSupabaseConfigured ? 'supabase' : 'local';
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [isLoading, setIsLoading] = useState(true);
  const [authCallbackError, setAuthCallbackError] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const errDesc =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error');
    if (errDesc) {
      window.history.replaceState({}, document.title, '/');
      return decodeURIComponent(errDesc.replace(/\+/g, ' '));
    }
    return null;
  });
  const [userId, setUserId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<UserWorkspaceData | null>(null);
  const [duoRoom, setDuoRoom] = useState<DuoRoomInfo | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [characterAnim, setCharacterAnim] = useState<CharacterAnimationState>('idle');
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [celebrationModal, setCelebrationModal] = useState<AppContextValue['celebrationModal']>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const pushToast = useCallback((title: string, description?: string, tone: ToastNotice['tone'] = 'emerald') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const triggerCharacterAnim = useCallback((anim: CharacterAnimationState, durationMs = 2600) => {
    setCharacterAnim(anim);
    if (anim !== 'idle' && durationMs > 0) {
      setTimeout(() => {
        setCharacterAnim((curr) => (curr === anim ? 'idle' : curr));
      }, durationMs);
    }
  }, []);

  const todayDate = useMemo(
    () => getLocalDateString(new Date(), workspace?.profile.timezone || DEFAULT_TIMEZONE),
    [workspace?.profile.timezone]
  );

  // Sync theme, reduced motion & shop theme attributes on <html>
  useEffect(() => {
    const root = document.documentElement;
    const theme = workspace?.settings.theme ?? 'dark';
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('reduced-motion', Boolean(workspace?.settings.reducedMotion));
    root.setAttribute('data-shop-theme', workspace?.settings.activeShopTheme ?? 'obsidian-emerald');
  }, [workspace?.settings.theme, workspace?.settings.reducedMotion, workspace?.settings.activeShopTheme]);

  // Listen to browser online/offline + SW navigation messages
  useEffect(() => {
    const onOnline = async () => {
      setIsOnline(true);
      const q = await getOfflineQueue();
      setPendingSyncCount(q.length);
      if (q.length > 0 && supabase) {
        for (const item of q) {
          try {
            if (item.action === 'complete_habit') {
              await supabase.rpc('complete_habit_tx', {
                p_habit_id: item.payload.habitId,
                p_log_date: item.payload.logDate,
                p_status: item.payload.status,
                p_actual_value: item.payload.actualValue ?? 1,
              });
            } else if (item.action === 'undo_habit') {
              await supabase.rpc('undo_habit_tx', {
                p_habit_id: item.payload.habitId,
                p_log_date: item.payload.logDate,
              });
            }
            await clearOfflineQueueItem(item.id);
          } catch {
            // keep queued for next sync attempt
          }
        }
        const rem = await getOfflineQueue();
        setPendingSyncCount(rem.length);
        if (rem.length === 0) pushToast('Synced offline progress', 'All queued habit logs saved safely.');
      }
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onSwMsg = (e: MessageEvent) => {
      if (e.data?.type === 'NAVIGATE' && typeof e.data.url === 'string') {
        const seg = e.data.url.replace(/^\//, '') as NavTab;
        if (['home', 'missions', 'progress', 'motivation', 'profile'].includes(seg)) {
          setActiveTab(seg);
        }
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMsg);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      navigator.serviceWorker?.removeEventListener('message', onSwMsg);
    };
  }, [pushToast]);

  const refreshDuoRoomForUser = useCallback(async (uid: string) => {
    if (supabase) {
      const { data: partnerRows } = await supabase.rpc('get_duo_partner_summary');
      const { data: membership } = await supabase
        .from('room_members')
        .select('room_id, role, duo_rooms(id, name)')
        .eq('user_id', uid)
        .maybeSingle();

      if (!membership) {
        setDuoRoom(null);
        return;
      }
      const partner = Array.isArray(partnerRows) && partnerRows[0] ? partnerRows[0] : null;
      const roomMeta = (membership as unknown as { duo_rooms?: { id: string; name: string } }).duo_rooms;
      setDuoRoom({
        id: membership.room_id,
        name: roomMeta?.name || 'Our DUO Sanctuary',
        role: membership.role === 'owner' ? 'owner' : 'member',
        memberCount: partner ? 2 : 1,
        partner: partner
          ? {
              roomId: partner.room_id,
              roomName: partner.room_name,
              characterName: partner.character_name,
              characterStyle: partner.character_style,
              customization: partner.customization,
              level: partner.level,
              evolutionStage: partner.evolution_stage,
              overallChallengePercent: partner.overall_challenge_percent,
            }
          : null,
      });
      return;
    }

    const localRoom = await getLocalDuoRoomForUser(uid);
    setDuoRoom(localRoom);
  }, []);

  // Load persisted session on startup & subscribe to Supabase OAuth/Auth state changes
  useEffect(() => {
    let mounted = true;

    async function hydrateSupabaseUser(u: { id: string; email?: string; user_metadata?: Record<string, unknown> }) {
      if (!mounted) return;
      setUserId(u.id);
      let ws = await loadUserWorkspace(u.id);
      if (!ws) {
        const metaName =
          (typeof u.user_metadata?.full_name === 'string' && u.user_metadata.full_name) ||
          (typeof u.user_metadata?.name === 'string' && u.user_metadata.name) ||
          (u.email ? u.email.split('@')[0] : 'Warrior');
        ws = createInitialWorkspace(u.id, u.email || '', metaName);
        await saveUserWorkspace(u.id, ws);
      }
      if (!mounted) return;
      setWorkspace(ws);
      await refreshDuoRoomForUser(u.id);
    }

    async function boot() {
      try {
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          const u = data.session?.user;
          if (u && mounted) {
            await hydrateSupabaseUser(u);
          }
          // Clean up /auth/callback?code=... after PKCE session hydration
          if (
            typeof window !== 'undefined' &&
            (window.location.pathname === '/auth/callback' || window.location.search.includes('code='))
          ) {
            window.history.replaceState({}, document.title, '/');
          }
        } else {
          const savedUid = localStorage.getItem(ACTIVE_LOCAL_USER_KEY);
          if (savedUid && mounted) {
            const ws = await loadUserWorkspace(savedUid);
            if (ws) {
              setUserId(savedUid);
              setWorkspace(ws);
              await refreshDuoRoomForUser(savedUid);
            }
          }
        }
        const q = await getOfflineQueue();
        if (mounted) setPendingSyncCount(q.length);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    void boot();

    // Subscribe to live auth events (Google OAuth PKCE callback, token refresh, sign out)
    const subscription = supabase
      ? supabase.auth.onAuthStateChange((event, session) => {
          if (!mounted) return;
          if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && session?.user) {
            setAuthCallbackError(null);
            void hydrateSupabaseUser(session.user);
            if (
              typeof window !== 'undefined' &&
              (window.location.pathname === '/auth/callback' || window.location.search.includes('code='))
            ) {
              window.history.replaceState({}, document.title, '/');
            }
          } else if (event === 'SIGNED_OUT') {
            setUserId(null);
            setWorkspace(null);
            setDuoRoom(null);
            setActiveTab('home');
          }
        }).data.subscription
      : null;

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [refreshDuoRoomForUser]);

  // Persist workspace mutations and evaluate achievements atomically
  const commitWorkspace = useCallback(
    async (updater: (prev: UserWorkspaceData) => UserWorkspaceData, checkAchievements = false) => {
      let nextWs: UserWorkspaceData | null = null;
      let newlyUnlocked: AchievementDef[] = [];
      let leveledUpTo: { level: number; stage: string } | null = null;

      setWorkspace((prev) => {
        if (!prev) return prev;
        const oldLevel = prev.character.level;
        let updated = updater(prev);

        // Recompute XP & coins authoritatively from idempotent ledgers
        const totalXp = Math.max(0, updated.xpTransactions.reduce((s, t) => s + t.amount, 0));
        const coins = Math.max(0, updated.coinTransactions.reduce((s, t) => s + t.amount, 0));
        const prog = computeLevelProgress(totalXp);

        updated = {
          ...updated,
          character: {
            ...updated.character,
            totalXp,
            coins,
            level: prog.level,
            evolutionStage: prog.evolutionStage,
          },
        };

        if (checkAchievements) {
          const dateStr = getLocalDateString(new Date(), updated.profile.timezone || DEFAULT_TIMEZONE);
          newlyUnlocked = findNewlyUnlockableAchievements(updated, dateStr);
          if (newlyUnlocked.length > 0) {
            const nowIso = new Date().toISOString();
            const newAchEntries = newlyUnlocked.map((a) => ({ achievementId: a.id, unlockedAt: nowIso }));
            const newXpTx = newlyUnlocked
              .filter((a) => !updated.xpTransactions.some((tx) => tx.idempotencyKey === `ach:${a.id}`))
              .map((a) => ({
                id: generateId('xp'),
                userId: updated.profile.id,
                amount: a.xpReward,
                sourceType: 'achievement',
                sourceId: a.id,
                idempotencyKey: `ach:${a.id}`,
                description: `Achievement: ${a.name}`,
                createdAt: nowIso,
              }));
            const newCoinTx = newlyUnlocked
              .filter((a) => !updated.coinTransactions.some((tx) => tx.idempotencyKey === `ach:${a.id}`))
              .map((a) => ({
                id: generateId('coin'),
                userId: updated.profile.id,
                amount: a.coinReward,
                sourceType: 'achievement',
                sourceId: a.id,
                idempotencyKey: `ach:${a.id}`,
                description: `Achievement: ${a.name}`,
                createdAt: nowIso,
              }));

            const xpAfterAch = Math.max(
              0,
              [...updated.xpTransactions, ...newXpTx].reduce((s, t) => s + t.amount, 0)
            );
            const coinsAfterAch = Math.max(
              0,
              [...updated.coinTransactions, ...newCoinTx].reduce((s, t) => s + t.amount, 0)
            );
            const progAfter = computeLevelProgress(xpAfterAch);

            updated = {
              ...updated,
              unlockedAchievements: [...updated.unlockedAchievements, ...newAchEntries],
              xpTransactions: [...updated.xpTransactions, ...newXpTx],
              coinTransactions: [...updated.coinTransactions, ...newCoinTx],
              character: {
                ...updated.character,
                totalXp: xpAfterAch,
                coins: coinsAfterAch,
                level: progAfter.level,
                evolutionStage: progAfter.evolutionStage,
              },
            };
          }
        }

        if (updated.character.level > oldLevel) {
          leveledUpTo = { level: updated.character.level, stage: updated.character.evolutionStage };
        }

        nextWs = updated;
        return updated;
      });

      if (nextWs) {
        const finalWs = nextWs as UserWorkspaceData;
        await saveUserWorkspace(finalWs.profile.id, finalWs);
      }

      if (leveledUpTo) {
        const lvl = leveledUpTo as { level: number; stage: string };
        triggerCharacterAnim('level_up', 3500);
        setCelebrationModal({
          type: 'level_up',
          title: `Level ${lvl.level} Reached!`,
          subtitle: `Rank: ${lvl.stage}. Your discipline is forging a stronger character.`,
          rewardText: 'New cosmetics & evolution milestones unlocked!',
        });
      } else if (newlyUnlocked.length > 0) {
        const first = newlyUnlocked[0];
        triggerCharacterAnim('celebrating', 3000);
        setCelebrationModal({
          type: 'achievement',
          title: `Achievement Unlocked: ${first.name}`,
          subtitle: first.description,
          rewardText: `+${first.xpReward} XP • +${first.coinReward} Coins`,
        });
      }
    },
    [triggerCharacterAnim]
  );

  // ---------------- AUTH ----------------
  const signUp = useCallback(
    async (email: string, password: string, displayName: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || password.length < 8) {
        return { ok: false, message: 'Provide a valid email and a password of at least 8 characters.' };
      }

      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: displayName.trim() || 'Warrior' } },
        });
        if (error) return { ok: false, message: error.message };
        if (data.user && data.session) {
          const ws = createInitialWorkspace(data.user.id, cleanEmail, displayName.trim() || 'Warrior');
          await saveUserWorkspace(data.user.id, ws);
          setUserId(data.user.id);
          setWorkspace(ws);
          return { ok: true, message: 'Welcome to DUO! Let’s personalize your discipline system.' };
        }
        return { ok: true, message: 'Verification email sent! Confirm your email to sign in.' };
      }

      const accounts = await listLocalAccounts();
      if (accounts.some((a) => a.email === cleanEmail)) {
        return { ok: false, message: 'An account with this email already exists on this device.' };
      }
      const uid = generateId('user');
      const passwordHash = await hashSecret(password);
      await saveLocalAccount({
        id: uid,
        email: cleanEmail,
        passwordHash,
        displayName: displayName.trim() || 'Warrior',
        emailVerified: true,
        createdAt: new Date().toISOString(),
      });
      const ws = createInitialWorkspace(uid, cleanEmail, displayName.trim() || 'Warrior');
      await saveUserWorkspace(uid, ws);
      localStorage.setItem(ACTIVE_LOCAL_USER_KEY, uid);
      setUserId(uid);
      setWorkspace(ws);
      setDuoRoom(null);
      return { ok: true, message: 'Account created! Let’s set up your habits.' };
    },
    []
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) return { ok: false, message: error.message };
        if (data.user) {
          let ws = await loadUserWorkspace(data.user.id);
          if (!ws) {
            ws = createInitialWorkspace(data.user.id, cleanEmail, data.user.user_metadata?.full_name || 'Warrior');
            await saveUserWorkspace(data.user.id, ws);
          }
          setUserId(data.user.id);
          setWorkspace(ws);
          await refreshDuoRoomForUser(data.user.id);
          return { ok: true, message: 'Signed in successfully.' };
        }
        return { ok: false, message: 'Unable to sign in.' };
      }

      const accounts = await listLocalAccounts();
      const acc = accounts.find((a) => a.email === cleanEmail);
      if (!acc) return { ok: false, message: 'Invalid email or password.' };
      const hash = await hashSecret(password);
      if (hash !== acc.passwordHash) return { ok: false, message: 'Invalid email or password.' };

      let ws = await loadUserWorkspace(acc.id);
      if (!ws) {
        ws = createInitialWorkspace(acc.id, acc.email, acc.displayName);
        await saveUserWorkspace(acc.id, ws);
      }
      localStorage.setItem(ACTIVE_LOCAL_USER_KEY, acc.id);
      setUserId(acc.id);
      setWorkspace(ws);
      await refreshDuoRoomForUser(acc.id);
      return { ok: true, message: 'Welcome back!' };
    },
    [refreshDuoRoomForUser]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) {
      return {
        ok: false,
        message: 'Google Sign-In requires Supabase Auth configuration (see .env.example & README). Use Email & Password in Local Mode.',
      };
    }
    setAuthCallbackError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: {
          prompt: 'select_account',
          access_type: 'online',
        },
      },
    });
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Redirecting to Google...' };
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!email.trim()) return { ok: false, message: 'Enter your email address first.' };
    if (supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) return { ok: false, message: error.message };
      return { ok: true, message: 'Password reset link sent to your email.' };
    }
    return {
      ok: true,
      message: 'Local Offline Mode stores accounts only on this device. Connect Supabase Auth for email-based password recovery.',
    };
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    localStorage.removeItem(ACTIVE_LOCAL_USER_KEY);
    await purgeSessionCachesOnLogout();
    setUserId(null);
    setWorkspace(null);
    setDuoRoom(null);
    setActiveTab('home');
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!userId) return;
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-user-account`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => undefined);
      }
      await supabase.auth.signOut();
    } else {
      await deleteLocalAccount(userId);
    }
    localStorage.removeItem(ACTIVE_LOCAL_USER_KEY);
    await purgeSessionCachesOnLogout();
    setUserId(null);
    setWorkspace(null);
    setDuoRoom(null);
    pushToast('Account deleted', 'Your personal data has been permanently removed.', 'rose');
  }, [userId, pushToast]);

  const exportUserData = useCallback(() => {
    if (!workspace) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            app: 'DUO — Rise Together',
            data: workspace,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `duo-personal-export-${todayDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Personal data exported', 'Your private JSON backup has been downloaded.');
  }, [workspace, todayDate, pushToast]);

  // ---------------- PROFILE / SETTINGS / ONBOARDING ----------------
  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
    },
    [commitWorkspace]
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    [commitWorkspace]
  );

  const updateSharingPreferences = useCallback(
    async (patch: Partial<SharingPreferences>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        sharingPreferences: { ...prev.sharingPreferences, ...patch },
      }));
      if (supabase && userId) {
        await supabase.from('sharing_preferences').upsert({
          user_id: userId,
          share_character_level: patch.shareCharacterLevel ?? workspace?.sharingPreferences.shareCharacterLevel ?? false,
          share_challenge_progress: patch.shareChallengeProgress ?? workspace?.sharingPreferences.shareChallengeProgress ?? false,
        });
      }
      pushToast('Privacy preferences saved', 'Your DUO sharing settings were updated.', 'purple');
    },
    [commitWorkspace, userId, workspace?.sharingPreferences, pushToast]
  );

  const updateNotificationPrefs = useCallback(
    async (patch: Partial<NotificationPreferences>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        notificationPrefs: {
          ...prev.notificationPrefs,
          ...patch,
          categories: patch.categories
            ? { ...prev.notificationPrefs.categories, ...patch.categories }
            : prev.notificationPrefs.categories,
        },
      }));
    },
    [commitWorkspace]
  );

  const completeOnboarding = useCallback(
    async (payload: {
      profilePatch: Partial<UserProfile>;
      characterName: string;
      characterStyle: CharacterStyle;
      initialHabits: Array<Omit<Habit, 'id' | 'userId' | 'createdAt' | 'scheduleVersions' | 'sortOrder'>>;
    }) => {
      const nowIso = new Date().toISOString();
      const tz = payload.profilePatch.timezone || DEFAULT_TIMEZONE;
      const startDate = getLocalDateString(new Date(), tz);

      await commitWorkspace((prev) => {
        const createdHabits: Habit[] = payload.initialHabits.map((h, idx) => ({
          ...h,
          id: generateId('hab'),
          userId: prev.profile.id,
          sortOrder: idx,
          createdAt: nowIso,
          scheduleVersions: [
            {
              versionNumber: 1,
              validFrom: startDate,
              frequencyType: h.frequencyType,
              weekdays: h.weekdays,
              plannedRestDays: h.plannedRestDays,
              targetTime: h.targetTime,
            },
          ],
        }));

        return {
          ...prev,
          profile: {
            ...prev.profile,
            ...payload.profilePatch,
            onboardingCompleted: true,
          },
          character: {
            ...prev.character,
            characterName: payload.characterName.trim() || payload.profilePatch.displayName || prev.character.characterName,
            style: payload.characterStyle,
          },
          habits: prev.habits.length > 0 ? prev.habits : createdHabits,
        };
      });
      pushToast('Your DUO Journey Begins!', 'Focus on your top 3 missions today.');
    },
    [commitWorkspace, pushToast]
  );

  // ---------------- DUO ROOMS ----------------
  const createDuoRoom = useCallback(
    async (roomName: string) => {
      if (!userId) throw new Error('Not signed in');
      if (supabase) {
        const { data, error } = await supabase.rpc('create_duo_room_tx', { p_name: roomName });
        if (error) throw new Error(error.message);
        const row = Array.isArray(data) ? data[0] : data;
        const info: DuoRoomInfo = {
          id: row.room_id,
          name: roomName || 'Our DUO Sanctuary',
          role: 'owner',
          inviteCode: row.invite_code,
          inviteExpiresAt: row.expires_at,
          memberCount: 1,
          partner: null,
        };
        setDuoRoom(info);
        return info;
      }
      const room = await createLocalDuoRoom(userId, roomName);
      setDuoRoom(room);
      return room;
    },
    [userId]
  );

  const joinDuoRoom = useCallback(
    async (code: string) => {
      if (!userId) throw new Error('Not signed in');
      if (supabase) {
        const { error } = await supabase.rpc('join_duo_room_by_code_tx', { p_code: code });
        if (error) throw new Error(error.message);
        await refreshDuoRoomForUser(userId);
        return duoRoom!;
      }
      const room = await joinLocalDuoRoomByCode(userId, code);
      setDuoRoom(room);
      return room;
    },
    [userId, refreshDuoRoomForUser, duoRoom]
  );

  const leaveDuoRoom = useCallback(async () => {
    if (!userId) return;
    if (supabase) {
      await supabase.from('room_members').delete().eq('user_id', userId);
    } else {
      await leaveLocalDuoRoom(userId);
    }
    setDuoRoom(null);
    pushToast('Left DUO Room', 'You are now in Solo Mode. All personal progress is preserved.', 'purple');
  }, [userId, pushToast]);

  const regenerateInviteCode = useCallback(async () => {
    if (!userId) throw new Error('Not signed in');
    const res = await regenerateLocalInviteCode(userId);
    await refreshDuoRoomForUser(userId);
    return res;
  }, [userId, refreshDuoRoomForUser]);

  const refreshDuoRoom = useCallback(async () => {
    if (userId) await refreshDuoRoomForUser(userId);
  }, [userId, refreshDuoRoomForUser]);

  // ---------------- HABITS & WAKE-UP ----------------
  const addHabit = useCallback(
    async (habit: Omit<Habit, 'id' | 'userId' | 'createdAt' | 'scheduleVersions' | 'sortOrder'>) => {
      const nowIso = new Date().toISOString();
      await commitWorkspace((prev) => {
        const dateStr = getLocalDateString(new Date(), prev.profile.timezone || DEFAULT_TIMEZONE);
        const created: Habit = {
          ...habit,
          id: generateId('hab'),
          userId: prev.profile.id,
          sortOrder: prev.habits.length,
          createdAt: nowIso,
          scheduleVersions: [
            {
              versionNumber: 1,
              validFrom: dateStr,
              frequencyType: habit.frequencyType,
              weekdays: habit.weekdays,
              plannedRestDays: habit.plannedRestDays,
              targetTime: habit.targetTime,
            },
          ],
        };
        return { ...prev, habits: [...prev.habits, created] };
      });
      pushToast('Habit added', `"${habit.name}" is ready for today.`);
    },
    [commitWorkspace, pushToast]
  );

  const updateHabit = useCallback(
    async (habitId: string, patch: Partial<Habit>) => {
      await commitWorkspace((prev) => {
        const dateStr = getLocalDateString(new Date(), prev.profile.timezone || DEFAULT_TIMEZONE);
        return {
          ...prev,
          habits: prev.habits.map((h) => {
            if (h.id !== habitId) return h;
            const scheduleChanged =
              (patch.frequencyType && patch.frequencyType !== h.frequencyType) ||
              (patch.weekdays && JSON.stringify(patch.weekdays) !== JSON.stringify(h.weekdays)) ||
              (patch.plannedRestDays && JSON.stringify(patch.plannedRestDays) !== JSON.stringify(h.plannedRestDays));

            let nextVersions = h.scheduleVersions || [];
            if (scheduleChanged) {
              nextVersions = nextVersions.map((v, i) =>
                i === nextVersions.length - 1 ? { ...v, validUntil: dateStr } : v
              );
              nextVersions.push({
                versionNumber: nextVersions.length + 1,
                validFrom: dateStr,
                frequencyType: patch.frequencyType ?? h.frequencyType,
                weekdays: patch.weekdays ?? h.weekdays,
                plannedRestDays: patch.plannedRestDays ?? h.plannedRestDays,
                targetTime: patch.targetTime ?? h.targetTime,
              });
            }
            return { ...h, ...patch, scheduleVersions: nextVersions };
          }),
        };
      });
    },
    [commitWorkspace]
  );

  const archiveHabit = useCallback(
    async (habitId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => (h.id === habitId ? { ...h, archivedAt: new Date().toISOString() } : h)),
      }));
      pushToast('Habit archived', 'Historical logs remain intact in your analytics.', 'purple');
    },
    [commitWorkspace, pushToast]
  );

  const deleteHabit = useCallback(
    async (habitId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        habits: prev.habits.filter((h) => h.id !== habitId),
        habitLogs: prev.habitLogs.filter((l) => l.habitId !== habitId),
      }));
      pushToast('Habit deleted', 'The habit was removed from your list.', 'rose');
    },
    [commitWorkspace, pushToast]
  );

  const reorderHabits = useCallback(
    async (orderedIds: string[]) => {
      await commitWorkspace((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          const idx = orderedIds.indexOf(h.id);
          return idx >= 0 ? { ...h, sortOrder: idx } : h;
        }),
      }));
    },
    [commitWorkspace]
  );

  const completeHabit = useCallback(
    async (
      habitId: string,
      status: 'completed' | 'minimum_completed' | 'planned_rest' = 'completed',
      actualValue = 1,
      logDate?: string
    ) => {
      if (!workspace) return;
      const targetDate = logDate || todayDate;
      const habit = workspace.habits.find((h) => h.id === habitId);
      if (!habit) return;

      let triggeredComeback = false;
      const statsBefore = computeStreaksAndComeback(workspace.habits, workspace.habitLogs, targetDate, workspace.comebackLogs);

      await commitWorkspace((prev) => {
        const nowIso = new Date().toISOString();
        const xpReward =
          status === 'planned_rest'
            ? 0
            : status === 'minimum_completed'
              ? XP_REWARDS.MINIMUM_HABIT
              : habit.isPriority || habit.difficulty !== 'normal'
                ? XP_REWARDS.IMPORTANT_HABIT
                : XP_REWARDS.NORMAL_HABIT;
        const coinReward =
          status === 'planned_rest'
            ? 0
            : status === 'minimum_completed'
              ? COIN_REWARDS.MINIMUM_HABIT
              : xpReward >= 20
                ? COIN_REWARDS.IMPORTANT_HABIT
                : COIN_REWARDS.NORMAL_HABIT;

        const existingLogIdx = prev.habitLogs.findIndex((l) => l.habitId === habitId && l.logDate === targetDate);
        const updatedLog = {
          id: existingLogIdx >= 0 ? prev.habitLogs[existingLogIdx].id : generateId('log'),
          habitId,
          userId: prev.profile.id,
          logDate: targetDate,
          status: status as HabitLogStatus,
          actualValue,
          xpAwarded: xpReward,
          completedAt: nowIso,
        };
        const nextLogs =
          existingLogIdx >= 0
            ? prev.habitLogs.map((l, i) => (i === existingLogIdx ? updatedLog : l))
            : [...prev.habitLogs, updatedLog];

        // Idempotent XP & Coin transactions (replaces same-day habit award cleanly without duplicates)
        const baseKey = `habit:${habitId}:${targetDate}`;
        const filteredXp = prev.xpTransactions.filter((t) => !t.idempotencyKey.startsWith(baseKey));
        const filteredCoins = prev.coinTransactions.filter((t) => !t.idempotencyKey.startsWith(baseKey));

        const nextXpTx = [...filteredXp];
        const nextCoinTx = [...filteredCoins];

        if (xpReward > 0) {
          nextXpTx.push({
            id: generateId('xp'),
            userId: prev.profile.id,
            amount: xpReward,
            sourceType: 'habit_completion',
            sourceId: habitId,
            idempotencyKey: `${baseKey}:${status}`,
            description: `${habit.name}${status === 'minimum_completed' ? ' (Minimum)' : ''}`,
            createdAt: nowIso,
          });
          nextCoinTx.push({
            id: generateId('coin'),
            userId: prev.profile.id,
            amount: coinReward,
            sourceType: 'habit_completion',
            sourceId: habitId,
            idempotencyKey: `${baseKey}:${status}`,
            description: habit.name,
            createdAt: nowIso,
          });
        }

        // Check All Daily Habits Completed bonus (+30 XP)
        const daySum = computeDaySummary(prev.habits, nextLogs, targetDate);
        const allKey = `all_daily:${targetDate}`;
        if (daySum.isPerfectDay && !nextXpTx.some((t) => t.idempotencyKey === allKey)) {
          nextXpTx.push({
            id: generateId('xp'),
            userId: prev.profile.id,
            amount: XP_REWARDS.ALL_DAILY_COMPLETED,
            sourceType: 'all_daily_bonus',
            idempotencyKey: allKey,
            description: 'All daily missions completed!',
            createdAt: nowIso,
          });
          nextCoinTx.push({
            id: generateId('coin'),
            userId: prev.profile.id,
            amount: COIN_REWARDS.ALL_DAILY_COMPLETED,
            sourceType: 'all_daily_bonus',
            idempotencyKey: allKey,
            description: 'All daily missions bonus',
            createdAt: nowIso,
          });
        }

        // Check Never Miss Twice Comeback Bonus (+20 XP)
        const nextComebacks = [...prev.comebackLogs];
        const comebackKey = `comeback:${targetDate}`;
        if (
          status !== 'planned_rest' &&
          statsBefore.needsComebackToday &&
          statsBefore.lastMissedDate &&
          !nextComebacks.some((c) => c.comebackDate === targetDate)
        ) {
          triggeredComeback = true;
          nextComebacks.push({
            id: generateId('cb'),
            missedDate: statsBefore.lastMissedDate,
            comebackDate: targetDate,
            recoveryDays: statsBefore.missedConsecutiveDays,
            comebackHabitId: habitId,
            xpAwarded: XP_REWARDS.COMEBACK,
          });
          if (!nextXpTx.some((t) => t.idempotencyKey === comebackKey)) {
            nextXpTx.push({
              id: generateId('xp'),
              userId: prev.profile.id,
              amount: XP_REWARDS.COMEBACK,
              sourceType: 'comeback',
              idempotencyKey: comebackKey,
              description: 'Never Miss Twice Comeback Bonus!',
              createdAt: nowIso,
            });
            nextCoinTx.push({
              id: generateId('coin'),
              userId: prev.profile.id,
              amount: COIN_REWARDS.COMEBACK,
              sourceType: 'comeback',
              idempotencyKey: comebackKey,
              description: 'Comeback Bonus',
              createdAt: nowIso,
            });
          }
        }

        return {
          ...prev,
          habitLogs: nextLogs,
          xpTransactions: nextXpTx,
          coinTransactions: nextCoinTx,
          comebackLogs: nextComebacks,
        };
      }, true);

      // Character private animation reaction
      if (triggeredComeback) {
        triggerCharacterAnim('comeback', 3200);
        setCelebrationModal({
          type: 'comeback',
          title: 'Comeback Locked In!',
          subtitle: 'Yesterday is finished. You showed up today and kept your identity alive.',
          rewardText: '+20 Comeback XP • +15 Coins',
        });
      } else if (status !== 'planned_rest') {
        const lower = habit.name.toLowerCase();
        if (lower.includes('study') || lower.includes('code') || lower.includes('read')) {
          triggerCharacterAnim('studying', 2400);
        } else if (lower.includes('exercise') || lower.includes('gym') || lower.includes('workout')) {
          triggerCharacterAnim('exercising', 2400);
        } else if (lower.includes('medit')) {
          triggerCharacterAnim('meditating', 2400);
        } else {
          triggerCharacterAnim('celebrating', 2200);
        }
        pushToast(
          status === 'minimum_completed' ? 'Minimum Mission Completed!' : 'Mission Completed!',
          status === 'minimum_completed' ? `${habit.name} (+5 XP)` : `${habit.name} (+${habit.isPriority || habit.difficulty !== 'normal' ? 20 : 10} XP)`
        );
      }

      // Queue offline sync if Supabase is enabled
      if (supabase) {
        if (isOnline) {
          try {
            const { error } = await supabase.rpc('complete_habit_tx', {
              p_habit_id: habitId,
              p_log_date: targetDate,
              p_status: status,
              p_actual_value: actualValue,
            });
            if (error) throw error;
          } catch {
            await enqueueOfflineAction({
              action: 'complete_habit',
              payload: { habitId, logDate: targetDate, status, actualValue },
              idempotencyKey: `habit:${habitId}:${targetDate}:${status}`,
            });
            setPendingSyncCount((await getOfflineQueue()).length);
          }
        } else {
          await enqueueOfflineAction({
            action: 'complete_habit',
            payload: { habitId, logDate: targetDate, status, actualValue },
            idempotencyKey: `habit:${habitId}:${targetDate}:${status}`,
          });
          setPendingSyncCount((await getOfflineQueue()).length);
        }
      }
    },
    [workspace, todayDate, commitWorkspace, triggerCharacterAnim, pushToast, isOnline]
  );

  const undoHabit = useCallback(
    async (habitId: string, logDate?: string) => {
      const targetDate = logDate || todayDate;
      const baseKey = `habit:${habitId}:${targetDate}`;
      const allKey = `all_daily:${targetDate}`;

      await commitWorkspace((prev) => ({
        ...prev,
        habitLogs: prev.habitLogs.map((l) =>
          l.habitId === habitId && l.logDate === targetDate
            ? { ...l, status: 'pending', xpAwarded: 0, completedAt: undefined }
            : l
        ),
        xpTransactions: prev.xpTransactions.filter(
          (t) => !t.idempotencyKey.startsWith(baseKey) && t.idempotencyKey !== allKey
        ),
        coinTransactions: prev.coinTransactions.filter(
          (t) => !t.idempotencyKey.startsWith(baseKey) && t.idempotencyKey !== allKey
        ),
      }));

      pushToast('Completion undone', 'XP and coins were cleanly adjusted.', 'amber');
      if (supabase && isOnline) {
        try {
          await supabase.rpc('undo_habit_tx', { p_habit_id: habitId, p_log_date: targetDate });
        } catch {
          // ignore network failure
        }
      }
    },
    [todayDate, commitWorkspace, pushToast, isOnline]
  );

  const recordWakeupCheckin = useCallback(
    async (payload: {
      selfReportedWakeTime?: string;
      sleepDurationMinutes?: number;
      bedtimeAt?: string;
      photoDataUrl?: string;
      notes?: string;
    }) => {
      if (!workspace) throw new Error('Not signed in');
      const now = new Date();
      const tz = workspace.profile.timezone || DEFAULT_TIMEZONE;
      const wakeDate = getLocalDateString(now, tz);
      const localParts = getLocalTimeParts(now, tz);
      const targetWake = workspace.profile.targetWakeTime || '06:00';
      const grace = workspace.settings.gracePeriodMinutes ?? 15;

      const actualMins = timeToMinutes(localParts.hhmm);
      const targetMins = timeToMinutes(targetWake);
      // Avoid rewarding extreme sleep deprivation (e.g. checking in at 2:00 AM unless target is close)
      const diffFromTarget = actualMins - targetMins;
      const onTime = diffFromTarget <= 0 && diffFromTarget >= -90;
      const withinGrace = diffFromTarget > 0 && diffFromTarget <= grace;
      const xpAwarded = onTime || withinGrace ? XP_REWARDS.ONTIME_WAKEUP : 5;
      const coinAwarded = onTime || withinGrace ? COIN_REWARDS.ONTIME_WAKEUP : 3;

      const log: WakeupLog = {
        id: generateId('wake'),
        userId: workspace.profile.id,
        wakeDate,
        targetWakeTime: targetWake,
        actualCheckinAt: now.toISOString(),
        selfReportedWakeTime: payload.selfReportedWakeTime,
        onTime,
        withinGrace,
        sleepDurationMinutes: payload.sleepDurationMinutes,
        bedtimeAt: payload.bedtimeAt,
        photoDataUrl: payload.photoDataUrl,
        xpAwarded,
        notes: payload.notes,
      };

      await commitWorkspace((prev) => {
        const key = `wakeup:${wakeDate}`;
        const existingIdx = prev.wakeupLogs.findIndex((w) => w.wakeDate === wakeDate);
        const nextWakeups =
          existingIdx >= 0
            ? prev.wakeupLogs.map((w, i) => (i === existingIdx ? log : w))
            : [...prev.wakeupLogs, log];

        const nextXp = prev.xpTransactions.some((t) => t.idempotencyKey === key)
          ? prev.xpTransactions
          : [
              ...prev.xpTransactions,
              {
                id: generateId('xp'),
                userId: prev.profile.id,
                amount: xpAwarded,
                sourceType: 'wakeup_checkin',
                idempotencyKey: key,
                description: onTime || withinGrace ? 'On-time Morning Check-In' : 'Morning Check-In (Keep winning today!)',
                createdAt: now.toISOString(),
              },
            ];

        const nextCoins = prev.coinTransactions.some((t) => t.idempotencyKey === key)
          ? prev.coinTransactions
          : [
              ...prev.coinTransactions,
              {
                id: generateId('coin'),
                userId: prev.profile.id,
                amount: coinAwarded,
                sourceType: 'wakeup_checkin',
                idempotencyKey: key,
                description: 'Morning Check-In',
                createdAt: now.toISOString(),
              },
            ];

        return { ...prev, wakeupLogs: nextWakeups, xpTransactions: nextXp, coinTransactions: nextCoins };
      }, true);

      triggerCharacterAnim('waking_up', 2600);
      pushToast(
        onTime || withinGrace ? 'On-Time Morning Warrior!' : 'Morning Logged — Win the Rest of Today!',
        onTime || withinGrace
          ? `Checked in at ${localParts.hhmm} (+${xpAwarded} XP)`
          : `Checked in at ${localParts.hhmm}. One late morning never ruins the whole day (+${xpAwarded} XP).`,
        onTime || withinGrace ? 'emerald' : 'amber'
      );
      return log;
    },
    [workspace, commitWorkspace, triggerCharacterAnim, pushToast]
  );

  // ---------------- CHARACTER & SHOP ----------------
  const updateCharacter = useCallback(
    async (patch: { characterName?: string; style?: CharacterStyle; customization?: Partial<CharacterCustomization> }) => {
      await commitWorkspace((prev) => ({
        ...prev,
        character: {
          ...prev.character,
          characterName: patch.characterName ?? prev.character.characterName,
          style: patch.style ?? prev.character.style,
          customization: {
            ...prev.character.customization,
            ...(patch.customization ?? {}),
          },
        },
      }));
    },
    [commitWorkspace]
  );

  const purchaseShopItem = useCallback(
    async (itemId: string) => {
      if (!workspace) return { ok: false, message: 'Sign in required' };
      const item = SHOP_CATALOG.find((s) => s.id === itemId);
      if (!item) return { ok: false, message: 'Item not found.' };
      if (workspace.inventory.includes(itemId)) return { ok: false, message: 'You already own this item.' };
      if (item.minLevel && workspace.character.level < item.minLevel) {
        return { ok: false, message: `Requires Character Level ${item.minLevel}.` };
      }
      if (workspace.character.coins < item.costCoins) {
        return { ok: false, message: `Need ${item.costCoins - workspace.character.coins} more coins.` };
      }

      await commitWorkspace((prev) => ({
        ...prev,
        inventory: [...prev.inventory, item.id],
        coinTransactions: [
          ...prev.coinTransactions,
          {
            id: generateId('coin'),
            userId: prev.profile.id,
            amount: -item.costCoins,
            sourceType: 'shop_purchase',
            sourceId: item.id,
            idempotencyKey: `shop:${item.id}`,
            description: `Unlocked ${item.name}`,
            createdAt: new Date().toISOString(),
          },
        ],
      }));

      triggerCharacterAnim('celebrating', 2400);
      pushToast('Item Unlocked!', `${item.name} added to your arsenal.`, 'purple');
      return { ok: true, message: `Unlocked ${item.name}!` };
    },
    [workspace, commitWorkspace, triggerCharacterAnim, pushToast]
  );

  const equipShopItem = useCallback(
    async (itemId: string) => {
      const item = SHOP_CATALOG.find((s) => s.id === itemId);
      if (!item) return;
      if (item.category === 'theme') {
        await updateSettings({ activeShopTheme: item.value });
        pushToast('Theme Equipped', `${item.name} is now active.`, 'purple');
        return;
      }
      await updateCharacter({
        customization: { [item.category]: item.value } as Partial<CharacterCustomization>,
      });
      pushToast('Cosmetic Equipped', `${item.name} equipped on your character.`);
    },
    [updateSettings, updateCharacter, pushToast]
  );

  const addPersonalReward = useCallback(
    async (reward: Omit<PersonalReward, 'id' | 'redeemedCount'>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        personalRewards: [...prev.personalRewards, { ...reward, id: generateId('rew'), redeemedCount: 0 }],
      }));
      pushToast('Real-life reward saved', `"${reward.title}" added.`);
    },
    [commitWorkspace, pushToast]
  );

  const redeemPersonalReward = useCallback(
    async (rewardId: string) => {
      if (!workspace) return { ok: false, message: 'Not signed in' };
      const reward = workspace.personalRewards.find((r) => r.id === rewardId);
      if (!reward) return { ok: false, message: 'Reward not found' };
      if (workspace.character.coins < reward.costCoins) {
        return { ok: false, message: `Need ${reward.costCoins - workspace.character.coins} more coins.` };
      }

      const nowIso = new Date().toISOString();
      await commitWorkspace((prev) => ({
        ...prev,
        personalRewards: prev.personalRewards.map((r) =>
          r.id === rewardId ? { ...r, redeemedCount: r.redeemedCount + 1, lastRedeemedAt: nowIso } : r
        ),
        coinTransactions: [
          ...prev.coinTransactions,
          {
            id: generateId('coin'),
            userId: prev.profile.id,
            amount: -reward.costCoins,
            sourceType: 'personal_reward',
            sourceId: reward.id,
            idempotencyKey: `prew:${reward.id}:${nowIso}`,
            description: `Redeemed: ${reward.title}`,
            createdAt: nowIso,
          },
        ],
      }));
      pushToast('Reward Claimed!', `Enjoy your earned reward: ${reward.title}`, 'amber');
      return { ok: true, message: 'Reward redeemed!' };
    },
    [workspace, commitWorkspace, pushToast]
  );

  const deletePersonalReward = useCallback(
    async (rewardId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        personalRewards: prev.personalRewards.filter((r) => r.id !== rewardId),
      }));
    },
    [commitWorkspace]
  );

  // ---------------- PINTEREST & MOTIVATION ----------------
  const addPinterestPin = useCallback(
    async (pin: Omit<PinterestPinItem, 'id' | 'createdAt' | 'isAvailable'>) => {
      await commitWorkspace((prev) => {
        if (prev.pinterestPins.some((p) => p.pinUrl === pin.pinUrl)) return prev;
        return {
          ...prev,
          pinterestPins: [
            { ...pin, id: generateId('pin'), isAvailable: true, createdAt: new Date().toISOString() },
            ...prev.pinterestPins,
          ],
        };
      });
      pushToast('Pinterest Poster Added', 'Your verified Pin is now part of your daily rotation.');
    },
    [commitWorkspace, pushToast]
  );

  const removePinterestPin = useCallback(
    async (pinId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        pinterestPins: prev.pinterestPins.filter((p) => p.id !== pinId),
      }));
    },
    [commitWorkspace]
  );

  const markPinUnavailable = useCallback(
    async (pinId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        pinterestPins: prev.pinterestPins.map((p) => (p.id === pinId ? { ...p, isAvailable: false } : p)),
      }));
    },
    [commitWorkspace]
  );

  const addPinterestBoard = useCallback(
    async (board: Omit<PinterestBoardItem, 'id' | 'createdAt'>) => {
      await commitWorkspace((prev) => {
        if (prev.pinterestBoards.some((b) => b.boardUrl === board.boardUrl)) return prev;
        return {
          ...prev,
          pinterestBoards: [{ ...board, id: generateId('brd'), createdAt: new Date().toISOString() }, ...prev.pinterestBoards],
        };
      });
      pushToast('Pinterest Board Embedded', `"${board.title}" added to your gallery.`);
    },
    [commitWorkspace, pushToast]
  );

  const removePinterestBoard = useCallback(
    async (boardId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        pinterestBoards: prev.pinterestBoards.filter((b) => b.id !== boardId),
      }));
    },
    [commitWorkspace]
  );

  const toggleFavoritePoster = useCallback(
    async (posterType: 'pin' | 'board' | 'offline_card', refId: string) => {
      const key = `${posterType}:${refId}`;
      await commitWorkspace((prev) => {
        const exists = prev.favoritePosters.includes(key);
        return {
          ...prev,
          favoritePosters: exists
            ? prev.favoritePosters.filter((k) => k !== key)
            : [...prev.favoritePosters, key],
        };
      });
    },
    [commitWorkspace]
  );

  const recordPosterDisplay = useCallback(
    async (posterType: 'pin' | 'offline_card', refId: string, categorySlug: string, contextReason: string) => {
      await commitWorkspace((prev) => {
        const dateStr = getLocalDateString(new Date(), prev.profile.timezone || DEFAULT_TIMEZONE);
        const alreadyToday = prev.posterHistory.some(
          (h) => h.posterType === posterType && h.posterRefId === refId && h.displayedOn === dateStr
        );
        if (alreadyToday) return prev;
        return {
          ...prev,
          posterHistory: [
            ...prev.posterHistory.slice(-49),
            {
              posterType,
              posterRefId: refId,
              categorySlug,
              contextReason,
              displayedOn: dateStr,
              displayedAt: new Date().toISOString(),
            },
          ],
        };
      });
    },
    [commitWorkspace]
  );

  const addVaultItem = useCallback(
    async (item: Omit<MotivationVaultItem, 'id' | 'createdAt'>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        motivationVault: [{ ...item, id: generateId('vault'), createdAt: new Date().toISOString() }, ...prev.motivationVault],
      }));
      pushToast('Saved to Motivation Vault', `"${item.title}" is securely stored in your private vault.`);
    },
    [commitWorkspace, pushToast]
  );

  const toggleVaultFavorite = useCallback(
    async (id: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        motivationVault: prev.motivationVault.map((v) => (v.id === id ? { ...v, isFavorite: !v.isFavorite } : v)),
      }));
    },
    [commitWorkspace]
  );

  const removeVaultItem = useCallback(
    async (id: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        motivationVault: prev.motivationVault.filter((v) => v.id !== id),
      }));
    },
    [commitWorkspace]
  );

  // ---------------- PERSONAL GROWTH ----------------
  const addVisionItem = useCallback(
    async (item: Omit<VisionBoardItem, 'id' | 'createdAt' | 'sortOrder'>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        visionBoardItems: [
          ...prev.visionBoardItems,
          { ...item, id: generateId('vis'), sortOrder: prev.visionBoardItems.length, createdAt: new Date().toISOString() },
        ],
      }));
      pushToast('Added to Vision Board', `"${item.title}" pinned to your future vision.`);
    },
    [commitWorkspace, pushToast]
  );

  const updateVisionItem = useCallback(
    async (id: string, patch: Partial<VisionBoardItem>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        visionBoardItems: prev.visionBoardItems.map((v) => (v.id === id ? { ...v, ...patch } : v)),
      }));
    },
    [commitWorkspace]
  );

  const reorderVisionItems = useCallback(
    async (orderedIds: string[]) => {
      await commitWorkspace((prev) => ({
        ...prev,
        visionBoardItems: prev.visionBoardItems.map((v) => ({
          ...v,
          sortOrder: orderedIds.indexOf(v.id) >= 0 ? orderedIds.indexOf(v.id) : v.sortOrder,
        })),
      }));
    },
    [commitWorkspace]
  );

  const removeVisionItem = useCallback(
    async (id: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        visionBoardItems: prev.visionBoardItems.filter((v) => v.id !== id),
      }));
    },
    [commitWorkspace]
  );

  const addFutureMessage = useCallback(
    async (msg: Omit<FutureSelfMessage, 'id' | 'createdAt'>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        futureSelfMessages: [{ ...msg, id: generateId('fut'), createdAt: new Date().toISOString() }, ...prev.futureSelfMessages],
      }));
      pushToast('Message Sealed for Future You', `Scheduled to resurface on ${msg.revisitDate}.`, 'purple');
    },
    [commitWorkspace, pushToast]
  );

  const markFutureMessageRevisited = useCallback(
    async (id: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        futureSelfMessages: prev.futureSelfMessages.map((m) =>
          m.id === id ? { ...m, revisitedAt: new Date().toISOString() } : m
        ),
      }));
    },
    [commitWorkspace]
  );

  const deleteFutureMessage = useCallback(
    async (id: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        futureSelfMessages: prev.futureSelfMessages.filter((m) => m.id !== id),
      }));
    },
    [commitWorkspace]
  );

  const saveCommitment = useCallback(
    async (c: Omit<PersonalCommitment, 'id' | 'updatedAt'>) => {
      const nowIso = new Date().toISOString();
      await commitWorkspace((prev) => ({
        ...prev,
        commitments: [
          { ...c, id: generateId('com'), updatedAt: nowIso },
          ...prev.commitments.map((old) => ({ ...old, isActive: false })),
        ],
      }));
      pushToast('Personal Commitment Signed', 'Your promise is saved privately.');
    },
    [commitWorkspace, pushToast]
  );

  const recordFocusSession = useCallback(
    async (session: Omit<FocusSession, 'id' | 'xpAwarded'>) => {
      const xpAwarded = session.completed
        ? session.mode === 'rescue_2' || session.mode === 'rescue_5'
          ? 8
          : XP_REWARDS.FOCUS_SESSION
        : 0;
      const coinAwarded = session.completed ? COIN_REWARDS.FOCUS_SESSION : 0;
      const sid = generateId('foc');

      await commitWorkspace((prev) => {
        const nextSessions = [{ ...session, id: sid, xpAwarded }, ...prev.focusSessions];
        const nextXp =
          xpAwarded > 0
            ? [
                ...prev.xpTransactions,
                {
                  id: generateId('xp'),
                  userId: prev.profile.id,
                  amount: xpAwarded,
                  sourceType: 'focus_session',
                  sourceId: sid,
                  idempotencyKey: `focus:${sid}`,
                  description: `${session.actualMinutes}-min Focus Session`,
                  createdAt: new Date().toISOString(),
                },
              ]
            : prev.xpTransactions;
        const nextCoins =
          coinAwarded > 0
            ? [
                ...prev.coinTransactions,
                {
                  id: generateId('coin'),
                  userId: prev.profile.id,
                  amount: coinAwarded,
                  sourceType: 'focus_session',
                  sourceId: sid,
                  idempotencyKey: `focus:${sid}`,
                  description: 'Focus Session Completed',
                  createdAt: new Date().toISOString(),
                },
              ]
            : prev.coinTransactions;
        return { ...prev, focusSessions: nextSessions, xpTransactions: nextXp, coinTransactions: nextCoins };
      }, true);

      if (session.completed) {
        triggerCharacterAnim('celebrating', 2600);
        pushToast('Focus Block Complete!', `Logged ${session.actualMinutes} focused mins (+${xpAwarded} XP).`);
      }
    },
    [commitWorkspace, triggerCharacterAnim, pushToast]
  );

  const createChallenge = useCallback(
    async (c: Omit<ChallengeItem, 'id' | 'completedDates' | 'status'>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        challenges: [{ ...c, id: generateId('chl'), completedDates: [], status: 'active' }, ...prev.challenges],
      }));
      pushToast('Challenge Started!', `${c.name} (${c.durationDays} days) is now active.`);
    },
    [commitWorkspace, pushToast]
  );

  const logChallengeDay = useCallback(
    async (challengeId: string, dateStr?: string) => {
      const target = dateStr || todayDate;
      await commitWorkspace((prev) => {
        const nowIso = new Date().toISOString();
        let bonusXp = 0;
        let completedName = '';
        const nextChallenges = prev.challenges.map((c) => {
          if (c.id !== challengeId) return c;
          if (c.completedDates.includes(target)) return c;
          const nextDates = [...c.completedDates, target];
          const isNowDone = nextDates.length >= c.durationDays;
          if (isNowDone) {
            bonusXp = c.durationDays >= 30 ? XP_REWARDS.MONTHLY_CHALLENGE : XP_REWARDS.WEEKLY_GOAL;
            completedName = c.name;
          }
          return {
            ...c,
            completedDates: nextDates,
            status: isNowDone ? ('completed' as const) : c.status,
            certificateIssuedAt: isNowDone ? nowIso : c.certificateIssuedAt,
          };
        });

        const nextXp =
          bonusXp > 0
            ? [
                ...prev.xpTransactions,
                {
                  id: generateId('xp'),
                  userId: prev.profile.id,
                  amount: bonusXp,
                  sourceType: 'challenge_complete',
                  sourceId: challengeId,
                  idempotencyKey: `challenge:${challengeId}`,
                  description: `Completed ${completedName}`,
                  createdAt: nowIso,
                },
              ]
            : prev.xpTransactions;
        return { ...prev, challenges: nextChallenges, xpTransactions: nextXp };
      }, true);
      pushToast('Challenge Day Logged!', 'One step closer to your milestone.');
    },
    [todayDate, commitWorkspace, pushToast]
  );

  const saveDailyPlan = useCallback(
    async (plan: DailyPlan) => {
      await commitWorkspace((prev) => {
        const exists = prev.dailyPlans.some((p) => p.planDate === plan.planDate);
        return {
          ...prev,
          dailyPlans: exists
            ? prev.dailyPlans.map((p) => (p.planDate === plan.planDate ? plan : p))
            : [...prev.dailyPlans, plan],
        };
      });
    },
    [commitWorkspace]
  );

  const saveDailyReflection = useCallback(
    async (refl: Omit<DailyReflection, 'createdAt'>) => {
      const nowIso = new Date().toISOString();
      await commitWorkspace((prev) => {
        const exists = prev.dailyReflections.some((r) => r.reflectionDate === refl.reflectionDate);
        const full: DailyReflection = { ...refl, createdAt: nowIso };
        return {
          ...prev,
          dailyReflections: exists
            ? prev.dailyReflections.map((r) => (r.reflectionDate === refl.reflectionDate ? full : r))
            : [full, ...prev.dailyReflections],
        };
      });
      pushToast('Evening Reflection Saved', 'Rest well — tomorrow’s plan is ready.', 'purple');
    },
    [commitWorkspace, pushToast]
  );

  const dismissNotification = useCallback(
    async (id: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
      }));
    },
    [commitWorkspace]
  );

  const snoozeNotification = useCallback(
    async (id: string, minutes = 15) => {
      const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      await commitWorkspace((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, snoozedUntil } : n)),
      }));
      pushToast(`Snoozed for ${minutes}m`, 'We’ll gently nudge you again shortly.', 'amber');
    },
    [commitWorkspace, pushToast]
  );

  const addInAppNotification = useCallback(
    async (n: Omit<AppNotification, 'id' | 'createdAt'>) => {
      await commitWorkspace((prev) => ({
        ...prev,
        notifications: [{ ...n, id: generateId('notif'), createdAt: new Date().toISOString() }, ...prev.notifications].slice(0, 30),
      }));
    },
    [commitWorkspace]
  );

  const value: AppContextValue = {
    authMode,
    authCallbackError,
    clearAuthCallbackError: () => setAuthCallbackError(null),
    isOnline,
    isLoading,
    userId,
    workspace,
    duoRoom,
    activeTab,
    setActiveTab,
    todayDate,
    characterAnim,
    triggerCharacterAnim,
    toasts,
    dismissToast,
    pushToast,
    celebrationModal,
    closeCelebrationModal: () => setCelebrationModal(null),
    pendingSyncCount,
    signUp,
    signIn,
    signInWithGoogle,
    requestPasswordReset,
    signOut,
    deleteAccount,
    exportUserData,
    updateProfile,
    updateSettings,
    updateSharingPreferences,
    updateNotificationPrefs,
    completeOnboarding,
    createDuoRoom,
    joinDuoRoom,
    leaveDuoRoom,
    regenerateInviteCode,
    refreshDuoRoom,
    addHabit,
    updateHabit,
    archiveHabit,
    deleteHabit,
    reorderHabits,
    completeHabit,
    undoHabit,
    recordWakeupCheckin,
    updateCharacter,
    purchaseShopItem,
    equipShopItem,
    addPersonalReward,
    redeemPersonalReward,
    deletePersonalReward,
    addPinterestPin,
    removePinterestPin,
    markPinUnavailable,
    addPinterestBoard,
    removePinterestBoard,
    toggleFavoritePoster,
    recordPosterDisplay,
    addVaultItem,
    toggleVaultFavorite,
    removeVaultItem,
    addVisionItem,
    updateVisionItem,
    reorderVisionItems,
    removeVisionItem,
    addFutureMessage,
    markFutureMessageRevisited,
    deleteFutureMessage,
    saveCommitment,
    recordFocusSession,
    createChallenge,
    logChallengeDay,
    saveDailyPlan,
    saveDailyReflection,
    dismissNotification,
    snoozeNotification,
    addInAppNotification,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
