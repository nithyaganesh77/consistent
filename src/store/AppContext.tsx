import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import type {
  AchievementDef,
  AiInterventionOutcome,
  AiLearningState,
  AiModelVersionSnapshot,
  AiPreferences,
  AppNotification,
  ChallengeItem,
  CharacterAnimationState,
  CharacterCustomization,
  CharacterStyle,
  DailyPlan,
  DailyReflection,
  DistractionDailySummary,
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
  UserEntitlement,
  UserProfile,
  UserSettings,
  UserWorkspaceData,
  VisionBoardItem,
  WakeupLog,
} from '@/types/domain';
import {
  DEFAULT_FREE_ENTITLEMENT,
  fetchServerEntitlement,
  purchasePlanOnGooglePlay,
  restorePurchasesFromGooglePlay,
  type DuoproPlanOption,
} from '@/lib/billing';
import {
  clearAndroidKeystoreOnLogout,
  clearNativeDistractionCache,
  DEFAULT_AI_PREFERENCES,
  fetchNativeDailyDistractionSummary,
  isNativeAndroid,
  setNativePeriodicMonitor,
  syncNativeAndroidReminders,
} from '@/lib/nativeAndroid';
import {
  createInitialBanditState,
  rollbackBanditModel,
  selectInterventionAction,
  updateBanditModel,
  type BanditSelectionResult,
} from '@/lib/banditRl';
import { isWithinQuietHours } from '@/lib/pushNotifications';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  clearOfflineQueueByKey,
  createLocalDuoRoom,
  deleteLocalAccount,
  enqueueOfflineAction,
  generateSaltHex,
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
import {
  checkLocalLoginRateLimit,
  recordLocalLoginAttempt,
  validateOptionalRecoveryEmail,
  validatePasswordStrength,
  validateUsername,
} from '@/lib/usernameAuth';
import {
  flushOfflineMutationQueue,
  hydrateWorkspaceFromSupabase,
  syncOrQueueCloudMutation,
} from '@/lib/cloudSync';
import { DEFAULT_TIMEZONE, getLocalDateString, getLocalTimeParts, timeToMinutes } from '@/lib/timezone';
import { COIN_REWARDS, computeLevelProgress, XP_REWARDS } from '@/lib/xp';
import { computeDaySummary, computeStreaksAndComeback } from '@/lib/streaks';
import { findNewlyUnlockableAchievements } from '@/data/achievementsCatalog';
import { INITIAL_PINTEREST_BOARDS } from '@/data/posterCategories';
import { SHOP_CATALOG } from '@/data/shopCatalog';
import { generateId } from '@/lib/utils';

const ACTIVE_LOCAL_USER_KEY = 'duo_active_local_user_id';

export function createInitialWorkspace(
  userId: string,
  username: string,
  displayName: string,
  recoveryEmail?: string
): UserWorkspaceData {
  const now = new Date().toISOString();
  return {
    profile: {
      id: userId,
      username,
      recoveryEmail,
      recoveryEmailVerified: false,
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
  passwordRecoveryMode: boolean;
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

  // Auth actions (Username + Password only; optional verified recovery email)
  signUp: (
    username: string,
    password: string,
    displayName: string,
    recoveryEmail?: string
  ) => Promise<{ ok: boolean; message: string }>;
  signIn: (username: string, password: string) => Promise<{ ok: boolean; message: string }>;
  requestPasswordReset: (username: string) => Promise<{ ok: boolean; message: string }>;
  setRecoveryEmail: (email: string) => Promise<{ ok: boolean; message: string }>;
  completePasswordRecovery: (newPassword: string) => Promise<{ ok: boolean; message: string }>;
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
    photoStoragePath?: string;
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
  pinterestApiStatus: { apiConfigured: boolean; connected: boolean; lastSyncedAt?: string | null };
  checkPinterestApiStatus: () => Promise<void>;
  startPinterestApiConnect: () => Promise<{ ok: boolean; message: string }>;
  syncPinterestBoardNow: (boardUrl?: string) => Promise<{ ok: boolean; message: string }>;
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

  // AI Coach, Distraction Intelligence & Contextual Bandit Reinforcement Learning
  updateAiPreferences: (patch: Partial<AiPreferences>) => Promise<void>;
  refreshDistractionSummary: () => Promise<DistractionDailySummary | null>;
  recordManualDistractionReport: (entry: {
    minutes: number;
    openings: number;
    appLabel: string;
    duringFocus?: boolean;
  }) => Promise<void>;
  requestBanditRecommendation: () => Promise<BanditSelectionResult | null>;
  recordBanditFeedback: (
    decisionId: string,
    outcome: {
      habitCompleted?: boolean;
      focusCompleted?: boolean;
      minimumStarted?: boolean;
      comebackCompleted?: boolean;
      userFeedback?: 'helpful' | 'unhelpful' | 'dismissed' | 'none';
    }
  ) => Promise<void>;
  rollbackAiModel: (versionNumber: number) => Promise<boolean>;
  resetAiLearningModel: () => Promise<void>;
  clearDistractionHistory: () => Promise<void>;
  syncNativeNotifications: () => Promise<{ ok: boolean; scheduledCount: number; message: string }>;

  // Commercial Plans & Server-Verified Play Entitlements
  entitlement: UserEntitlement;
  isPro: boolean;
  refreshEntitlement: () => Promise<UserEntitlement>;
  purchaseProPlan: (plan: DuoproPlanOption) => Promise<{ ok: boolean; entitlement?: UserEntitlement; message: string }>;
  restoreProPurchases: () => Promise<{ ok: boolean; entitlement?: UserEntitlement; message: string }>;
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
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.pathname === '/auth/recovery' &&
      (window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery'))
    );
  });
  const [workspace, setWorkspace] = useState<UserWorkspaceData | null>(null);
  const workspaceRef = useRef<UserWorkspaceData | null>(null);
  const applyWorkspace = useCallback((ws: UserWorkspaceData | null) => {
    workspaceRef.current = ws;
    setWorkspace(ws);
  }, []);
  const [duoRoom, setDuoRoom] = useState<DuoRoomInfo | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [characterAnim, setCharacterAnim] = useState<CharacterAnimationState>('idle');
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [celebrationModal, setCelebrationModal] = useState<AppContextValue['celebrationModal']>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [pinterestApiStatus, setPinterestApiStatus] = useState<{
    apiConfigured: boolean;
    connected: boolean;
    lastSyncedAt?: string | null;
  }>({ apiConfigured: false, connected: false, lastSyncedAt: null });
  const hydratedUserIdRef = useRef<string | null>(null);
  const authTransitionInProgressRef = useRef(false);
  const cloudChainRef = useRef<Promise<void>>(Promise.resolve());
  const [entitlement, setEntitlement] = useState<UserEntitlement>({ ...DEFAULT_FREE_ENTITLEMENT });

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

  const queueCloud = useCallback(
    (action: string, payload: Record<string, unknown>, idempotencyKey: string): Promise<void> => {
      if (!supabase) return Promise.resolve();
      // Persist in durable IndexedDB outbox immediately before network chaining,
      // so fast tab close/reload mid-flight still replays cleanly on restart.
      const outboxReady = enqueueOfflineAction({ action, payload, idempotencyKey }).catch(() => undefined);
      const run = async () => {
        await outboxReady;
        const res = await syncOrQueueCloudMutation(action, payload, idempotencyKey, isOnline);
        if (res.synced) {
          await clearOfflineQueueByKey(idempotencyKey).catch(() => undefined);
          const remaining = await getOfflineQueue().catch(() => []);
          setPendingSyncCount(remaining.length);
        } else {
          setPendingSyncCount(res.pendingCount);
        }
      };
      // Serialize cloud mutations in strict causal order (e.g. upsert_habit before complete_habit_tx)
      const next = cloudChainRef.current.then(run, run);
      cloudChainRef.current = next;
      return next;
    },
    [isOnline]
  );

  // Listen to browser online/offline + SW navigation messages
  useEffect(() => {
    const onOnline = async () => {
      setIsOnline(true);
      if (supabase) {
        const { flushed, remaining } = await flushOfflineMutationQueue();
        setPendingSyncCount(remaining);
        if (flushed > 0 && remaining === 0) {
          pushToast('Synced offline progress', `${flushed} queued change(s) saved to cloud.`);
        }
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

  // Load persisted session on startup & subscribe to Supabase Auth state changes
  useEffect(() => {
    let mounted = true;

    async function hydrateSupabaseUser(u: { id: string; email?: string; user_metadata?: Record<string, unknown> }) {
      if (!mounted) return;
      hydratedUserIdRef.current = u.id;
      setUserId(u.id);
      const metaUsername =
        (typeof u.user_metadata?.username === 'string' && u.user_metadata.username) ||
        (typeof u.user_metadata?.username_normalized === 'string' && u.user_metadata.username_normalized) ||
        'warrior';
      const metaName =
        (typeof u.user_metadata?.full_name === 'string' && u.user_metadata.full_name) ||
        (typeof u.user_metadata?.name === 'string' && u.user_metadata.name) ||
        metaUsername;

      // 1. Flush any pending local offline queue items first so unsynced changes aren't lost
      if (navigator.onLine) {
        const { remaining } = await flushOfflineMutationQueue().catch(() => ({ flushed: 0, remaining: 0 }));
        if (mounted) setPendingSyncCount(remaining);
      }

      // 2. Authoritative cloud hydration from Supabase PostgreSQL + signed Storage URLs
      let ws: UserWorkspaceData | null = null;
      if (navigator.onLine) {
        try {
          ws = await hydrateWorkspaceFromSupabase(u.id, metaUsername, metaName);
        } catch {
          // Fall back to cached IndexedDB snapshot ONLY when cloud fetch fails transiently
        }
      }

      // 3. Fallback to IndexedDB cache if offline or fresh profile before first cloud sync
      if (!ws) {
        ws = await loadUserWorkspace(u.id);
      }
      if (!ws) {
        ws = createInitialWorkspace(u.id, metaUsername, metaName);
      }

      await saveUserWorkspace(u.id, ws);
      if (!mounted) return;
      applyWorkspace(ws);
      await refreshDuoRoomForUser(u.id);
      if (navigator.onLine) {
        const ent = await fetchServerEntitlement();
        if (mounted) setEntitlement(ent);
      }
    }

    async function boot() {
      try {
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          const u = data.session?.user;
          if (u && mounted) {
            await hydrateSupabaseUser(u);
          }
          // Handle official Pinterest API v5 OAuth callback if configured
          if (typeof window !== 'undefined' && window.location.pathname === '/pinterest/callback') {
            const pParams = new URLSearchParams(window.location.search);
            const pCode = pParams.get('code');
            const pState = pParams.get('state');
            if (pCode && pState && u) {
              await supabase.functions
                .invoke('pinterest-sync', {
                  body: { action: 'exchange_code', code: pCode, state: pState },
                })
                .then(async () => {
                  await supabase?.functions.invoke('pinterest-sync', {
                    body: { action: 'sync_board_pins' },
                  });
                  if (mounted) await hydrateSupabaseUser(u);
                })
                .catch(() => undefined);
            }
            window.history.replaceState({}, document.title, '/');
          }
          // Clean up /auth/callback?code=... after session hydration
          if (
            typeof window !== 'undefined' &&
            (window.location.pathname === '/auth/callback' || window.location.search.includes('code='))
          ) {
            window.history.replaceState({}, document.title, '/');
          }
        } else if (!import.meta.env.PROD) {
          const savedUid = localStorage.getItem(ACTIVE_LOCAL_USER_KEY);
          if (savedUid && mounted) {
            const ws = await loadUserWorkspace(savedUid);
            if (ws) {
              setUserId(savedUid);
              applyWorkspace(ws);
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

    // Subscribe to live auth events (token refresh, password recovery, verified email update, sign out)
    const subscription = supabase
      ? supabase.auth.onAuthStateChange((event, session) => {
          if (!mounted) return;
          if (event === 'PASSWORD_RECOVERY') {
            setPasswordRecoveryMode(true);
            setAuthCallbackError(null);
            if (session?.user) {
              void hydrateSupabaseUser(session.user);
            }
          } else if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && session?.user) {
            setAuthCallbackError(null);
            const skipDuplicateRefresh =
              event === 'TOKEN_REFRESHED' && hydratedUserIdRef.current === session.user.id;
            const skipDuringAuthCall =
              event === 'SIGNED_IN' && authTransitionInProgressRef.current;
            if (!skipDuplicateRefresh && !skipDuringAuthCall) {
              void hydrateSupabaseUser(session.user);
            }
            if (
              typeof window !== 'undefined' &&
              (window.location.pathname === '/auth/callback' || window.location.search.includes('code='))
            ) {
              window.history.replaceState({}, document.title, '/');
            }
          } else if (event === 'SIGNED_OUT') {
            hydratedUserIdRef.current = null;
            setPasswordRecoveryMode(false);
            setUserId(null);
            applyWorkspace(null);
            setDuoRoom(null);
            setEntitlement({ ...DEFAULT_FREE_ENTITLEMENT });
            setActiveTab('home');
          }
        }).data.subscription
      : null;

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [applyWorkspace, refreshDuoRoomForUser]);

  // Persist workspace mutations and evaluate achievements atomically
  // IMPORTANT: Compute synchronously against workspaceRef.current because React 19
  // batches setState updater functions asynchronously, which would leave outer captures
  // stale when async callers read them immediately after `await commitWorkspace(...)`.
  const commitWorkspace = useCallback(
    async (
      updater: (prev: UserWorkspaceData) => UserWorkspaceData,
      checkAchievements = false,
      onSync?: (finalWs: UserWorkspaceData) => void
    ) => {
      const prev = workspaceRef.current;
      if (!prev) return;

      const oldLevel = prev.character.level;
      let updated = updater(prev);
      let newlyUnlocked: AchievementDef[] = [];
      let leveledUpTo: { level: number; stage: string } | null = null;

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

      // Queue any synchronous cloud mutations BEFORE notifying React UI of state change
      onSync?.(updated);
      applyWorkspace(updated);
      await saveUserWorkspace(updated.profile.id, updated);

      if (leveledUpTo) {
        triggerCharacterAnim('level_up', 3500);
        setCelebrationModal({
          type: 'level_up',
          title: `Level ${leveledUpTo.level} Reached!`,
          subtitle: `Rank: ${leveledUpTo.stage}. Your discipline is forging a stronger character.`,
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
    [applyWorkspace, triggerCharacterAnim]
  );

  // ---------------- AUTH (USERNAME + PASSWORD ONLY) ----------------
  const signUp = useCallback(
    async (username: string, password: string, displayName: string, recoveryEmail?: string) => {
      const uCheck = validateUsername(username);
      if (!uCheck.valid) return { ok: false, message: uCheck.error || 'Invalid username.' };
      const pCheck = validatePasswordStrength(password);
      if (!pCheck.valid) return { ok: false, message: pCheck.error || 'Invalid password.' };
      const eCheck = validateOptionalRecoveryEmail(recoveryEmail || '');
      if (!eCheck.valid) return { ok: false, message: eCheck.error || 'Invalid recovery email.' };

      const cleanDisplay = displayName.trim() || uCheck.displayUsername;

      if (supabase) {
        const { data, error } = await supabase.functions.invoke('username-auth', {
          body: {
            action: 'register',
            username: uCheck.displayUsername,
            password,
            displayName: cleanDisplay,
            recoveryEmail: eCheck.normalized || undefined,
          },
        });
        if (error || !data?.ok || !data?.session) {
          const msg =
            (data && typeof data.error === 'string' && data.error) ||
            error?.message ||
            'Could not create account. Please try another username.';
          return { ok: false, message: msg };
        }

        const uid = String(data.user.id);
        hydratedUserIdRef.current = uid;
        authTransitionInProgressRef.current = true;
        try {
          const { error: sessErr } = await supabase.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
          });
          if (sessErr) {
            hydratedUserIdRef.current = null;
            return { ok: false, message: sessErr.message };
          }

          // Optional recovery email: trigger Supabase's official verification email link
          let recoveryNotice = '';
          if (eCheck.normalized) {
            const { error: recErr } = await supabase.auth.updateUser(
              { email: eCheck.normalized },
              { emailRedirectTo: `${window.location.origin}/auth/recovery` }
            );
            if (!recErr) {
              recoveryNotice = ' Check your inbox to verify your optional recovery email.';
            }
          }

          const ws = createInitialWorkspace(uid, uCheck.displayUsername, cleanDisplay, eCheck.normalized);
          await saveUserWorkspace(uid, ws);
          setUserId(uid);
          applyWorkspace(ws);
          setDuoRoom(null);
          return {
            ok: true,
            message: `Welcome @${uCheck.displayUsername}!${recoveryNotice}`,
          };
        } finally {
          authTransitionInProgressRef.current = false;
        }
      }

      if (import.meta.env.PROD) {
        return {
          ok: false,
          message: 'Cloud authentication service is unavailable. Production mode never falls back to local storage.',
        };
      }

      // Local offline-first dev mode ONLY (salted PBKDF2 hash, never plaintext)
      const accounts = await listLocalAccounts();
      if (accounts.some((a) => a.usernameNormalized === uCheck.normalized)) {
        return { ok: false, message: 'That username is already taken. Choose a different username.' };
      }
      const uid = generateId('user');
      const passwordSalt = generateSaltHex(16);
      const passwordHash = await hashSecret(password, passwordSalt);
      await saveLocalAccount({
        id: uid,
        username: uCheck.displayUsername,
        usernameNormalized: uCheck.normalized,
        passwordSalt,
        passwordHash,
        displayName: cleanDisplay,
        recoveryEmail: eCheck.normalized,
        recoveryEmailVerified: false,
        createdAt: new Date().toISOString(),
      });
      const ws = createInitialWorkspace(uid, uCheck.displayUsername, cleanDisplay, eCheck.normalized);
      await saveUserWorkspace(uid, ws);
      localStorage.setItem(ACTIVE_LOCAL_USER_KEY, uid);
      setUserId(uid);
      applyWorkspace(ws);
      setDuoRoom(null);
      return { ok: true, message: `Account @${uCheck.displayUsername} created! Let’s set up your habits.` };
    },
    [applyWorkspace]
  );

  const signIn = useCallback(
    async (username: string, password: string) => {
      const uCheck = validateUsername(username);
      if (!uCheck.valid || !password) {
        return { ok: false, message: 'Invalid username or password.' };
      }

      if (supabase) {
        const { data, error } = await supabase.functions.invoke('username-auth', {
          body: {
            action: 'login',
            username: uCheck.displayUsername,
            password,
          },
        });
        if (error || !data?.ok || !data?.session) {
          const msg =
            (data && typeof data.error === 'string' && data.error) ||
            'Invalid username or password.';
          return { ok: false, message: msg };
        }
        const uid = String(data.user.id);
        hydratedUserIdRef.current = uid;
        authTransitionInProgressRef.current = true;
        try {
          const { error: sessErr } = await supabase.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
          });
          if (sessErr) {
            hydratedUserIdRef.current = null;
            return { ok: false, message: sessErr.message };
          }

          let ws: UserWorkspaceData | null;
          try {
            ws = await hydrateWorkspaceFromSupabase(uid, uCheck.displayUsername, uCheck.displayUsername);
          } catch {
            ws = await loadUserWorkspace(uid);
          }
          if (!ws) {
            ws = createInitialWorkspace(uid, uCheck.displayUsername, uCheck.displayUsername);
          }
          await saveUserWorkspace(uid, ws);
          setUserId(uid);
          applyWorkspace(ws);
          await refreshDuoRoomForUser(uid);
          return { ok: true, message: 'Signed in successfully.' };
        } finally {
          authTransitionInProgressRef.current = false;
        }
      }

      if (import.meta.env.PROD) {
        return {
          ok: false,
          message: 'Cloud authentication service is unavailable. Production mode never falls back to local storage.',
        };
      }

      // Local offline-first dev mode ONLY with brute-force rate limiting (max 5 failed attempts / 15 min)
      const rate = checkLocalLoginRateLimit(uCheck.normalized);
      if (!rate.allowed) {
        return {
          ok: false,
          message: `Too many failed login attempts. Try again in ${rate.retryAfterMinutes} minute(s).`,
        };
      }

      const accounts = await listLocalAccounts();
      const acc = accounts.find((a) => a.usernameNormalized === uCheck.normalized);
      if (!acc) {
        recordLocalLoginAttempt(uCheck.normalized, false);
        return { ok: false, message: 'Invalid username or password.' };
      }
      const hash = await hashSecret(password, acc.passwordSalt);
      if (hash !== acc.passwordHash) {
        recordLocalLoginAttempt(uCheck.normalized, false);
        return { ok: false, message: 'Invalid username or password.' };
      }
      recordLocalLoginAttempt(uCheck.normalized, true);

      let ws = await loadUserWorkspace(acc.id);
      if (!ws) {
        ws = createInitialWorkspace(acc.id, acc.username, acc.displayName, acc.recoveryEmail);
        await saveUserWorkspace(acc.id, ws);
      }
      localStorage.setItem(ACTIVE_LOCAL_USER_KEY, acc.id);
      setUserId(acc.id);
      applyWorkspace(ws);
      await refreshDuoRoomForUser(acc.id);
      return { ok: true, message: 'Welcome back!' };
    },
    [applyWorkspace, refreshDuoRoomForUser]
  );

  const requestPasswordReset = useCallback(async (username: string) => {
    const uCheck = validateUsername(username);
    if (!uCheck.valid) return { ok: false, message: 'Enter your username first.' };

    if (supabase) {
      const { data, error } = await supabase.functions.invoke('username-auth', {
        body: {
          action: 'request_recovery',
          username: uCheck.displayUsername,
          redirectTo: `${window.location.origin}/auth/recovery`,
        },
      });
      if (error) return { ok: false, message: error.message };
      return {
        ok: true,
        message:
          (data && typeof data.message === 'string' && data.message) ||
          'If this username has a verified recovery email on file, a password reset link has been sent.',
      };
    }

    if (import.meta.env.PROD) {
      return {
        ok: false,
        message: 'Cloud authentication service is unavailable.',
      };
    }

    return {
      ok: true,
      message:
        'If this username has a verified recovery email on file, a password reset link has been sent. (Email delivery requires Supabase Auth.)',
    };
  }, []);

  const setRecoveryEmail = useCallback(
    async (email: string) => {
      const eCheck = validateOptionalRecoveryEmail(email);
      if (!eCheck.valid || !eCheck.normalized) {
        return { ok: false, message: eCheck.error || 'Enter a valid email address.' };
      }
      if (supabase) {
        const { error } = await supabase.auth.updateUser(
          { email: eCheck.normalized },
          { emailRedirectTo: `${window.location.origin}/auth/recovery` }
        );
        if (error) return { ok: false, message: error.message };
        await commitWorkspace((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            recoveryEmail: eCheck.normalized,
            recoveryEmailVerified: false,
          },
        }));
        return {
          ok: true,
          message: `Verification link sent to ${eCheck.normalized}. Click it to verify your recovery email.`,
        };
      }
      await commitWorkspace((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          recoveryEmail: eCheck.normalized,
          recoveryEmailVerified: false,
        },
      }));
      return {
        ok: true,
        message: `Recovery email ${eCheck.normalized} saved locally (email verification requires live Supabase Auth).`,
      };
    },
    [commitWorkspace]
  );

  const completePasswordRecovery = useCallback(async (newPassword: string) => {
    const pCheck = validatePasswordStrength(newPassword);
    if (!pCheck.valid) return { ok: false, message: pCheck.error || 'Invalid password.' };

    if (supabase) {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { ok: false, message: error.message };
      setPasswordRecoveryMode(false);
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, document.title, '/');
      }
      return { ok: true, message: 'Password updated! You are signed in securely.' };
    }
    setPasswordRecoveryMode(false);
    return { ok: true, message: 'Password recovery completed.' };
  }, []);

  const signOut = useCallback(async () => {
    hydratedUserIdRef.current = null;
    if (supabase) {
      await supabase.auth.signOut();
    }
    localStorage.removeItem(ACTIVE_LOCAL_USER_KEY);
    await purgeSessionCachesOnLogout();
    await clearAndroidKeystoreOnLogout();
    setPasswordRecoveryMode(false);
    setUserId(null);
    applyWorkspace(null);
    setDuoRoom(null);
    setEntitlement({ ...DEFAULT_FREE_ENTITLEMENT });
    setActiveTab('home');
  }, [applyWorkspace]);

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
    await clearAndroidKeystoreOnLogout();
    await clearNativeDistractionCache();
    setUserId(null);
    applyWorkspace(null);
    setDuoRoom(null);
    setEntitlement({ ...DEFAULT_FREE_ENTITLEMENT });
    pushToast('Account deleted', 'Your personal data has been permanently removed.', 'rose');
  }, [applyWorkspace, userId, pushToast]);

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
      let merged: UserProfile | null = null;
      await commitWorkspace((prev) => {
        merged = { ...prev.profile, ...patch };
        return { ...prev, profile: merged };
      });
      if (merged) {
        const p = merged as UserProfile;
        await queueCloud(
          'upsert_profile',
          {
            id: p.id,
            display_name: p.displayName,
            timezone: p.timezone,
            discipline_why: p.disciplineWhy,
            biggest_goal: p.biggestGoal,
            struggle_habits: p.struggleHabits,
            current_wake_time: p.currentWakeTime,
            target_wake_time: p.targetWakeTime,
            distractions: p.distractions,
            dream_life: p.dreamLife,
            poster_interests: p.posterInterests,
            onboarding_completed: p.onboardingCompleted,
            easy_mode_active: p.easyModeActive,
          },
          `profile:${p.id}:${Date.now()}`
        );
      }
    },
    [commitWorkspace, queueCloud]
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      let merged: UserSettings | null = null;
      let uid = userId;
      await commitWorkspace((prev) => {
        uid = prev.profile.id;
        merged = { ...prev.settings, ...patch };
        return { ...prev, settings: merged };
      });
      if (merged && uid) {
        const s = merged as UserSettings;
        await queueCloud(
          'upsert_settings',
          {
            user_id: uid,
            theme: s.theme,
            reduced_motion: s.reducedMotion,
            disable_external_embeds: s.disableExternalEmbeds,
            storage_budget_mb: s.storageBudgetMb,
            grace_period_minutes: s.gracePeriodMinutes,
            bedtime_target: s.bedtimeTarget,
            active_shop_theme: s.activeShopTheme,
          },
          `settings:${uid}:${Date.now()}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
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
      let merged: NotificationPreferences | null = null;
      let uid = userId;
      await commitWorkspace((prev) => {
        uid = prev.profile.id;
        merged = {
          ...prev.notificationPrefs,
          ...patch,
          categories: patch.categories
            ? { ...prev.notificationPrefs.categories, ...patch.categories }
            : prev.notificationPrefs.categories,
        };
        return { ...prev, notificationPrefs: merged };
      });
      if (merged && uid) {
        const np = merged as NotificationPreferences;
        await queueCloud(
          'upsert_notification_prefs',
          {
            user_id: uid,
            enabled: np.enabled,
            morning_motivation_time: np.morningMotivationTime,
            evening_reflection_time: np.eveningReflectionTime,
            bedtime_reminder_time: np.bedtimeReminderTime,
            quiet_hours_start: np.quietHoursStart,
            quiet_hours_end: np.quietHoursEnd,
            categories: np.categories,
          },
          `notif_prefs:${uid}:${Date.now()}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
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
      let finalProfile: UserProfile | null = null;
      let finalChar: UserWorkspaceData['character'] | null = null;
      let createdHabitsRef: Habit[] = [];

      const syncJobs: Promise<void>[] = [];

      await commitWorkspace(
        (prev) => {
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

          finalProfile = {
            ...prev.profile,
            ...payload.profilePatch,
            onboardingCompleted: true,
          };
          finalChar = {
            ...prev.character,
            characterName: payload.characterName.trim() || payload.profilePatch.displayName || prev.character.characterName,
            style: payload.characterStyle,
          };
          createdHabitsRef = prev.habits.length > 0 ? [] : createdHabits;

          return {
            ...prev,
            profile: finalProfile,
            character: finalChar,
            habits: prev.habits.length > 0 ? prev.habits : createdHabits,
          };
        },
        false,
        () => {
          if (finalProfile) {
            const p = finalProfile;
            syncJobs.push(
              queueCloud(
                'upsert_profile',
                {
                  id: p.id,
                  display_name: p.displayName,
                  timezone: p.timezone,
                  discipline_why: p.disciplineWhy,
                  biggest_goal: p.biggestGoal,
                  struggle_habits: p.struggleHabits,
                  current_wake_time: p.currentWakeTime,
                  target_wake_time: p.targetWakeTime,
                  distractions: p.distractions,
                  dream_life: p.dreamLife,
                  poster_interests: p.posterInterests,
                  onboarding_completed: true,
                  easy_mode_active: p.easyModeActive,
                },
                `onboard:profile:${p.id}`
              )
            );
          }
          if (finalChar) {
            const c = finalChar;
            syncJobs.push(
              queueCloud(
                'upsert_character',
                {
                  user_id: c.userId,
                  character_name: c.characterName,
                  style: c.style,
                  customization: c.customization,
                },
                `onboard:char:${c.userId}`
              )
            );
          }
          for (const h of createdHabitsRef) {
            syncJobs.push(queueCloud('upsert_habit', { habit: h }, `onboard:habit:${h.id}`));
          }
        }
      );

      await Promise.all(syncJobs);
      pushToast('Your DUO Journey Begins!', 'Focus on your top 3 missions today.');
    },
    [commitWorkspace, queueCloud, pushToast]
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
    if (supabase) {
      const { data, error } = await supabase.rpc('regenerate_duo_invite_code_tx');
      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      const res = { code: String(row.invite_code), expiresAt: String(row.expires_at) };
      setDuoRoom((prev) => (prev ? { ...prev, inviteCode: res.code, inviteExpiresAt: res.expiresAt } : prev));
      return res;
    }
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
      let createdRef: Habit | null = null;
      const syncJobs: Promise<void>[] = [];
      await commitWorkspace(
        (prev) => {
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
          createdRef = created;
          return { ...prev, habits: [...prev.habits, created] };
        },
        false,
        () => {
          if (createdRef) {
            const h = createdRef;
            syncJobs.push(queueCloud('upsert_habit', { habit: h }, `habit:upsert:${h.id}`));
          }
        }
      );
      await Promise.all(syncJobs);
      pushToast('Habit added', `"${habit.name}" is ready for today.`);
    },
    [commitWorkspace, queueCloud, pushToast]
  );

  const updateHabit = useCallback(
    async (habitId: string, patch: Partial<Habit>) => {
      let updatedRef: Habit | null = null;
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
            updatedRef = { ...h, ...patch, scheduleVersions: nextVersions };
            return updatedRef;
          }),
        };
      });
      if (updatedRef) {
        const h = updatedRef as Habit;
        await queueCloud('upsert_habit', { habit: h }, `habit:update:${h.id}:${Date.now()}`);
      }
    },
    [commitWorkspace, queueCloud]
  );

  const archiveHabit = useCallback(
    async (habitId: string) => {
      let archivedRef: Habit | null = null;
      await commitWorkspace((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          archivedRef = { ...h, archivedAt: new Date().toISOString() };
          return archivedRef;
        }),
      }));
      if (archivedRef) {
        await queueCloud('upsert_habit', { habit: archivedRef }, `habit:archive:${habitId}`);
      }
      pushToast('Habit archived', 'Historical logs remain intact in your analytics.', 'purple');
    },
    [commitWorkspace, queueCloud, pushToast]
  );

  const deleteHabit = useCallback(
    async (habitId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        habits: prev.habits.filter((h) => h.id !== habitId),
        habitLogs: prev.habitLogs.filter((l) => l.habitId !== habitId),
      }));
      await queueCloud('delete_habit', { habitId }, `habit:delete:${habitId}`);
      pushToast('Habit deleted', 'The habit was removed from your list.', 'rose');
    },
    [commitWorkspace, queueCloud, pushToast]
  );

  const reorderHabits = useCallback(
    async (orderedIds: string[]) => {
      let reordered: Habit[] = [];
      await commitWorkspace((prev) => {
        reordered = prev.habits.map((h) => {
          const idx = orderedIds.indexOf(h.id);
          return idx >= 0 ? { ...h, sortOrder: idx } : h;
        });
        return { ...prev, habits: reordered };
      });
      await Promise.all(
        reordered
          .filter((h) => orderedIds.includes(h.id))
          .map((h) => queueCloud('upsert_habit', { habit: h }, `habit:order:${h.id}:${h.sortOrder}`))
      );
    },
    [commitWorkspace, queueCloud]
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

      // Sync completion (and comeback log if triggered) via authoritative server RPC / offline queue
      await queueCloud(
        'complete_habit',
        { habitId, logDate: targetDate, status, actualValue },
        `habit:${habitId}:${targetDate}:${status}`
      );
      if (triggeredComeback && statsBefore.lastMissedDate) {
        await queueCloud(
          'upsert_comeback_log',
          {
            user_id: workspace.profile.id,
            missed_date: statsBefore.lastMissedDate,
            comeback_date: targetDate,
            recovery_days: statsBefore.missedConsecutiveDays,
            comeback_habit_id: habitId,
            xp_awarded: XP_REWARDS.COMEBACK,
          },
          `comeback:${targetDate}`
        );
      }
    },
    [workspace, todayDate, commitWorkspace, triggerCharacterAnim, pushToast, queueCloud]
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
      await queueCloud('undo_habit', { habitId, logDate: targetDate }, `undo:${habitId}:${targetDate}`);
    },
    [todayDate, commitWorkspace, pushToast, queueCloud]
  );

  const recordWakeupCheckin = useCallback(
    async (payload: {
      selfReportedWakeTime?: string;
      sleepDurationMinutes?: number;
      bedtimeAt?: string;
      photoDataUrl?: string;
      photoStoragePath?: string;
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
        photoStoragePath: payload.photoStoragePath,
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

      await queueCloud(
        'wakeup_checkin',
        {
          userId: workspace.profile.id,
          wakeDate,
          targetWakeTime: targetWake,
          selfReportedWakeTime: payload.selfReportedWakeTime ?? null,
          onTime,
          withinGrace,
          sleepDurationMinutes: payload.sleepDurationMinutes ?? null,
          photoStoragePath: payload.photoStoragePath ?? null,
          notes: payload.notes ?? '',
        },
        `wakeup:${wakeDate}`
      );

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
    [workspace, commitWorkspace, triggerCharacterAnim, pushToast, queueCloud]
  );

  // ---------------- CHARACTER & SHOP ----------------
  const updateCharacter = useCallback(
    async (patch: { characterName?: string; style?: CharacterStyle; customization?: Partial<CharacterCustomization> }) => {
      let updatedChar: UserWorkspaceData['character'] | null = null;
      await commitWorkspace((prev) => {
        updatedChar = {
          ...prev.character,
          characterName: patch.characterName ?? prev.character.characterName,
          style: patch.style ?? prev.character.style,
          customization: {
            ...prev.character.customization,
            ...(patch.customization ?? {}),
          },
        };
        return { ...prev, character: updatedChar };
      });
      if (updatedChar) {
        const c = updatedChar as UserWorkspaceData['character'];
        await queueCloud(
          'upsert_character',
          {
            user_id: c.userId,
            character_name: c.characterName,
            style: c.style,
            customization: c.customization,
          },
          `char:${c.userId}:${Date.now()}`
        );
      }
    },
    [commitWorkspace, queueCloud]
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

      await queueCloud(
        'purchase_shop_item',
        { itemId: item.id, category: item.category, costCoins: item.costCoins },
        `shop:${item.id}`
      );

      triggerCharacterAnim('celebrating', 2400);
      pushToast('Item Unlocked!', `${item.name} added to your arsenal.`, 'purple');
      return { ok: true, message: `Unlocked ${item.name}!` };
    },
    [workspace, commitWorkspace, triggerCharacterAnim, pushToast, queueCloud]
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
      const rid = generateId('rew');
      await commitWorkspace((prev) => ({
        ...prev,
        personalRewards: [...prev.personalRewards, { ...reward, id: rid, redeemedCount: 0 }],
      }));
      if (userId) {
        await queueCloud(
          'upsert_personal_reward',
          {
            id: rid,
            user_id: userId,
            title: reward.title,
            description: reward.description,
            cost_coins: reward.costCoins,
            milestone_description: reward.milestoneDescription,
            redeemed_count: 0,
          },
          `prew:${rid}`
        );
      }
      pushToast('Real-life reward saved', `"${reward.title}" added.`);
    },
    [commitWorkspace, userId, queueCloud, pushToast]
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
      await queueCloud(
        'upsert_personal_reward',
        {
          id: reward.id,
          user_id: workspace.profile.id,
          title: reward.title,
          description: reward.description,
          cost_coins: reward.costCoins,
          milestone_description: reward.milestoneDescription,
          redeemed_count: reward.redeemedCount + 1,
          last_redeemed_at: nowIso,
        },
        `prew:redeem:${reward.id}:${nowIso}`
      );
      pushToast('Reward Claimed!', `Enjoy your earned reward: ${reward.title}`, 'amber');
      return { ok: true, message: 'Reward redeemed!' };
    },
    [workspace, commitWorkspace, queueCloud, pushToast]
  );

  const deletePersonalReward = useCallback(
    async (rewardId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        personalRewards: prev.personalRewards.filter((r) => r.id !== rewardId),
      }));
      await queueCloud('delete_personal_reward', { id: rewardId }, `prew:del:${rewardId}`);
    },
    [commitWorkspace, queueCloud]
  );

  // ---------------- PINTEREST & MOTIVATION ----------------
  const checkPinterestApiStatus = useCallback(async () => {
    if (!supabase || !userId) {
      setPinterestApiStatus({ apiConfigured: false, connected: false, lastSyncedAt: null });
      return;
    }
    try {
      const { data, error } = await supabase.functions.invoke('pinterest-sync', {
        body: { action: 'status' },
      });
      if (!error && data) {
        setPinterestApiStatus({
          apiConfigured: Boolean(data.apiConfigured),
          connected: Boolean(data.connected),
          lastSyncedAt: data.lastSyncedAt ? String(data.lastSyncedAt) : null,
        });
      }
    } catch {
      setPinterestApiStatus({ apiConfigured: false, connected: false, lastSyncedAt: null });
    }
  }, [userId]);

  const startPinterestApiConnect = useCallback(async () => {
    if (!supabase) {
      return {
        ok: false,
        message: 'Live Board widget active — API v5 sync requires Supabase backend deployment.',
      };
    }
    const { data, error } = await supabase.functions.invoke('pinterest-sync', {
      body: {
        action: 'get_auth_url',
        redirectUri: `${window.location.origin}/pinterest/callback`,
      },
    });
    if (error || !data?.ok || !data?.authUrl) {
      return {
        ok: false,
        message:
          (data && typeof data.message === 'string' && data.message) ||
          'Pinterest API credentials are not configured; your Board widget still auto-updates live.',
      };
    }
    window.location.assign(String(data.authUrl));
    return { ok: true, message: 'Redirecting to Pinterest authorization...' };
  }, []);

  const syncPinterestBoardNow = useCallback(
    async (boardUrl?: string) => {
      if (!supabase || !userId) {
        return {
          ok: false,
          message: 'Live Board widget automatically reflects newly saved posters.',
        };
      }
      const { data, error } = await supabase.functions.invoke('pinterest-sync', {
        body: { action: 'sync_board_pins', boardUrl },
      });
      if (error || !data?.ok) {
        return {
          ok: false,
          message:
            (data && typeof data.message === 'string' && data.message) ||
            (data && typeof data.error === 'string' && data.error) ||
            'Could not sync via API right now.',
        };
      }
      const hydrated = await hydrateWorkspaceFromSupabase(
        userId,
        workspace?.profile.username || 'warrior',
        workspace?.profile.displayName || 'Warrior'
      ).catch(() => null);
      if (hydrated) {
        await saveUserWorkspace(userId, hydrated);
        applyWorkspace(hydrated);
      }
      await checkPinterestApiStatus();
      pushToast('Pinterest Board Synced', `Synced ${Number(data.syncedCount ?? 0)} poster(s) from your board.`);
      return { ok: true, message: `Synced ${Number(data.syncedCount ?? 0)} poster(s).` };
    },
    [applyWorkspace, userId, workspace?.profile.username, workspace?.profile.displayName, checkPinterestApiStatus, pushToast]
  );

  const addPinterestPin = useCallback(
    async (pin: Omit<PinterestPinItem, 'id' | 'createdAt' | 'isAvailable'>) => {
      const pid = generateId('pin');
      let added = false;
      await commitWorkspace((prev) => {
        if (prev.pinterestPins.some((p) => p.pinUrl === pin.pinUrl || p.pinId === pin.pinId)) return prev;
        added = true;
        return {
          ...prev,
          pinterestPins: [
            { ...pin, id: pid, isAvailable: true, createdAt: new Date().toISOString() },
            ...prev.pinterestPins,
          ],
        };
      });
      if (!added) {
        pushToast('Already Saved', 'This poster is already in your rotation (duplicates skipped).', 'amber');
        return;
      }
      if (userId) {
        await queueCloud(
          'upsert_pin',
          {
            id: pid,
            user_id: userId,
            pin_url: pin.pinUrl,
            pin_id: pin.pinId,
            title: pin.title,
            category_slug: pin.categorySlug,
            collection_name: pin.collectionName,
            creator_attribution: pin.creatorAttribution ?? '',
            source_board_url: pin.sourceBoardUrl ?? null,
            linked_habit_id: pin.linkedHabitId ?? null,
            is_available: true,
          },
          `pin:${pin.pinUrl}`
        );
      }
      pushToast('Pinterest Poster Added', 'Your verified Pin is now part of your daily rotation.');
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const removePinterestPin = useCallback(
    async (pinId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        pinterestPins: prev.pinterestPins.filter((p) => p.id !== pinId),
      }));
      await queueCloud('delete_pin', { id: pinId }, `pin:del:${pinId}`);
    },
    [commitWorkspace, queueCloud]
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
      const bid = generateId('brd');
      await commitWorkspace((prev) => {
        if (prev.pinterestBoards.some((b) => b.boardUrl === board.boardUrl)) return prev;
        return {
          ...prev,
          pinterestBoards: [{ ...board, id: bid, createdAt: new Date().toISOString() }, ...prev.pinterestBoards],
        };
      });
      if (userId) {
        await queueCloud(
          'upsert_board',
          {
            id: bid,
            user_id: userId,
            board_url: board.boardUrl,
            title: board.title,
            category_slug: board.categorySlug,
          },
          `board:${board.boardUrl}`
        );
      }
      pushToast('Pinterest Board Embedded', `"${board.title}" added to your gallery.`);
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const removePinterestBoard = useCallback(
    async (boardId: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        pinterestBoards: prev.pinterestBoards.filter((b) => b.id !== boardId),
      }));
      await queueCloud('delete_board', { id: boardId }, `board:del:${boardId}`);
    },
    [commitWorkspace, queueCloud]
  );

  const toggleFavoritePoster = useCallback(
    async (posterType: 'pin' | 'board' | 'offline_card', refId: string) => {
      const key = `${posterType}:${refId}`;
      let removed = false;
      await commitWorkspace((prev) => {
        const exists = prev.favoritePosters.includes(key);
        removed = exists;
        return {
          ...prev,
          favoritePosters: exists
            ? prev.favoritePosters.filter((k) => k !== key)
            : [...prev.favoritePosters, key],
        };
      });
      if (userId && posterType !== 'board') {
        await queueCloud(
          'toggle_favorite_poster',
          { userId, posterType, posterRefId: refId, remove: removed },
          `fav:${key}:${removed}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
  );

  const recordPosterDisplay = useCallback(
    async (posterType: 'pin' | 'offline_card', refId: string, categorySlug: string, contextReason: string) => {
      let insertedDate = '';
      await commitWorkspace((prev) => {
        const dateStr = getLocalDateString(new Date(), prev.profile.timezone || DEFAULT_TIMEZONE);
        const alreadyToday = prev.posterHistory.some(
          (h) => h.posterType === posterType && h.posterRefId === refId && h.displayedOn === dateStr
        );
        if (alreadyToday) return prev;
        insertedDate = dateStr;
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
      if (insertedDate && userId) {
        await queueCloud(
          'insert_poster_history',
          {
            user_id: userId,
            poster_type: posterType,
            poster_ref_id: refId,
            category_slug: categorySlug,
            context_reason: contextReason,
            displayed_on: insertedDate,
          },
          `hist:${posterType}:${refId}:${insertedDate}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
  );

  const addVaultItem = useCallback(
    async (item: Omit<MotivationVaultItem, 'id' | 'createdAt'>) => {
      const vid = generateId('vault');
      await commitWorkspace((prev) => ({
        ...prev,
        motivationVault: [{ ...item, id: vid, createdAt: new Date().toISOString() }, ...prev.motivationVault],
      }));
      if (userId) {
        await queueCloud(
          'upsert_vault_item',
          {
            id: vid,
            user_id: userId,
            item_type: item.itemType,
            title: item.title,
            content_text: item.contentText,
            external_url: item.externalUrl ?? null,
            storage_path: item.storagePath ?? null,
            category_slug: item.categorySlug,
            collection_name: item.collectionName,
            linked_habit_id: item.linkedHabitId ?? null,
            is_favorite: item.isFavorite,
            file_size_bytes: item.fileSizeBytes,
          },
          `vault:${vid}`
        );
      }
      pushToast('Saved to Motivation Vault', `"${item.title}" is securely stored in your private vault.`);
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const toggleVaultFavorite = useCallback(
    async (id: string) => {
      let nextItem: MotivationVaultItem | null = null;
      await commitWorkspace((prev) => ({
        ...prev,
        motivationVault: prev.motivationVault.map((v) => {
          if (v.id !== id) return v;
          nextItem = { ...v, isFavorite: !v.isFavorite };
          return nextItem;
        }),
      }));
      if (nextItem && userId) {
        const it = nextItem as MotivationVaultItem;
        await queueCloud(
          'upsert_vault_item',
          {
            id: it.id,
            user_id: userId,
            item_type: it.itemType,
            title: it.title,
            content_text: it.contentText,
            external_url: it.externalUrl ?? null,
            storage_path: it.storagePath ?? null,
            category_slug: it.categorySlug,
            collection_name: it.collectionName,
            is_favorite: it.isFavorite,
            file_size_bytes: it.fileSizeBytes,
          },
          `vault:fav:${it.id}:${it.isFavorite}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
  );

  const removeVaultItem = useCallback(
    async (id: string) => {
      const target = workspace?.motivationVault.find((v) => v.id === id);
      await commitWorkspace((prev) => ({
        ...prev,
        motivationVault: prev.motivationVault.filter((v) => v.id !== id),
      }));
      await queueCloud('delete_vault_item', { id, storagePath: target?.storagePath }, `vault:del:${id}`);
    },
    [workspace?.motivationVault, commitWorkspace, queueCloud]
  );

  // ---------------- PERSONAL GROWTH ----------------
  const addVisionItem = useCallback(
    async (item: Omit<VisionBoardItem, 'id' | 'createdAt' | 'sortOrder'>) => {
      const vid = generateId('vis');
      let order = 0;
      await commitWorkspace((prev) => {
        order = prev.visionBoardItems.length;
        return {
          ...prev,
          visionBoardItems: [
            ...prev.visionBoardItems,
            { ...item, id: vid, sortOrder: order, createdAt: new Date().toISOString() },
          ],
        };
      });
      if (userId) {
        await queueCloud(
          'upsert_vision_item',
          {
            id: vid,
            user_id: userId,
            category: item.category,
            item_type: item.itemType,
            title: item.title,
            caption: item.caption,
            external_url: item.externalUrl ?? null,
            storage_path: item.storagePath ?? null,
            target_date: item.targetDate ?? null,
            milestones: item.milestones,
            progress_percent: item.progressPercent,
            sort_order: order,
            show_in_morning: item.showInMorning,
          },
          `vis:${vid}`
        );
      }
      pushToast('Added to Vision Board', `"${item.title}" pinned to your future vision.`);
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const updateVisionItem = useCallback(
    async (id: string, patch: Partial<VisionBoardItem>) => {
      let updated: VisionBoardItem | null = null;
      await commitWorkspace((prev) => ({
        ...prev,
        visionBoardItems: prev.visionBoardItems.map((v) => {
          if (v.id !== id) return v;
          updated = { ...v, ...patch };
          return updated;
        }),
      }));
      if (updated && userId) {
        const it = updated as VisionBoardItem;
        await queueCloud(
          'upsert_vision_item',
          {
            id: it.id,
            user_id: userId,
            category: it.category,
            item_type: it.itemType,
            title: it.title,
            caption: it.caption,
            external_url: it.externalUrl ?? null,
            storage_path: it.storagePath ?? null,
            target_date: it.targetDate ?? null,
            milestones: it.milestones,
            progress_percent: it.progressPercent,
            sort_order: it.sortOrder,
            show_in_morning: it.showInMorning,
          },
          `vis:upd:${it.id}:${Date.now()}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
  );

  const reorderVisionItems = useCallback(
    async (orderedIds: string[]) => {
      let reordered: VisionBoardItem[] = [];
      await commitWorkspace((prev) => {
        reordered = prev.visionBoardItems.map((v) => ({
          ...v,
          sortOrder: orderedIds.indexOf(v.id) >= 0 ? orderedIds.indexOf(v.id) : v.sortOrder,
        }));
        return { ...prev, visionBoardItems: reordered };
      });
      if (userId) {
        for (const it of reordered) {
          await queueCloud(
            'upsert_vision_item',
            {
              id: it.id,
              user_id: userId,
              category: it.category,
              item_type: it.itemType,
              title: it.title,
              caption: it.caption,
              external_url: it.externalUrl ?? null,
              storage_path: it.storagePath ?? null,
              target_date: it.targetDate ?? null,
              milestones: it.milestones,
              progress_percent: it.progressPercent,
              sort_order: it.sortOrder,
              show_in_morning: it.showInMorning,
            },
            `vis:ord:${it.id}:${it.sortOrder}`
          );
        }
      }
    },
    [commitWorkspace, userId, queueCloud]
  );

  const removeVisionItem = useCallback(
    async (id: string) => {
      const target = workspace?.visionBoardItems.find((v) => v.id === id);
      await commitWorkspace((prev) => ({
        ...prev,
        visionBoardItems: prev.visionBoardItems.filter((v) => v.id !== id),
      }));
      await queueCloud('delete_vision_item', { id, storagePath: target?.storagePath }, `vis:del:${id}`);
    },
    [workspace?.visionBoardItems, commitWorkspace, queueCloud]
  );

  const addFutureMessage = useCallback(
    async (msg: Omit<FutureSelfMessage, 'id' | 'createdAt'>) => {
      const fid = generateId('fut');
      await commitWorkspace((prev) => ({
        ...prev,
        futureSelfMessages: [{ ...msg, id: fid, createdAt: new Date().toISOString() }, ...prev.futureSelfMessages],
      }));
      if (userId) {
        await queueCloud(
          'upsert_future_message',
          {
            id: fid,
            user_id: userId,
            prompt_key: msg.promptKey,
            title: msg.title,
            body_text: msg.bodyText,
            media_type: msg.mediaType,
            storage_path: msg.storagePath ?? null,
            external_url: msg.externalUrl ?? null,
            revisit_after_days: msg.revisitAfterDays,
            revisit_date: msg.revisitDate,
          },
          `fut:${fid}`
        );
      }
      pushToast('Message Sealed for Future You', `Scheduled to resurface on ${msg.revisitDate}.`, 'purple');
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const markFutureMessageRevisited = useCallback(
    async (id: string) => {
      const nowIso = new Date().toISOString();
      let updated: FutureSelfMessage | null = null;
      await commitWorkspace((prev) => ({
        ...prev,
        futureSelfMessages: prev.futureSelfMessages.map((m) => {
          if (m.id !== id) return m;
          updated = { ...m, revisitedAt: nowIso };
          return updated;
        }),
      }));
      if (updated && userId) {
        const m = updated as FutureSelfMessage;
        await queueCloud(
          'upsert_future_message',
          {
            id: m.id,
            user_id: userId,
            prompt_key: m.promptKey,
            title: m.title,
            body_text: m.bodyText,
            media_type: m.mediaType,
            storage_path: m.storagePath ?? null,
            revisit_after_days: m.revisitAfterDays,
            revisit_date: m.revisitDate,
            revisited_at: nowIso,
          },
          `fut:rev:${id}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
  );

  const deleteFutureMessage = useCallback(
    async (id: string) => {
      const target = workspace?.futureSelfMessages.find((m) => m.id === id);
      await commitWorkspace((prev) => ({
        ...prev,
        futureSelfMessages: prev.futureSelfMessages.filter((m) => m.id !== id),
      }));
      await queueCloud('delete_future_message', { id, storagePath: target?.storagePath }, `fut:del:${id}`);
    },
    [workspace?.futureSelfMessages, commitWorkspace, queueCloud]
  );

  const saveCommitment = useCallback(
    async (c: Omit<PersonalCommitment, 'id' | 'updatedAt'>) => {
      const nowIso = new Date().toISOString();
      const cid = generateId('com');
      await commitWorkspace((prev) => ({
        ...prev,
        commitments: [
          { ...c, id: cid, updatedAt: nowIso },
          ...prev.commitments.map((old) => ({ ...old, isActive: false })),
        ],
      }));
      if (userId) {
        await queueCloud(
          'upsert_commitment',
          {
            id: cid,
            user_id: userId,
            statement: c.statement,
            priority_habits: c.priorityHabits,
            personal_reasons: c.personalReasons,
            start_date: c.startDate,
            duration_days: c.durationDays,
            completion_reward: c.completionReward,
            show_in_morning: c.showInMorning,
            is_active: c.isActive,
          },
          `commit:${cid}`
        );
      }
      pushToast('Personal Commitment Signed', 'Your promise is saved privately.');
    },
    [commitWorkspace, userId, queueCloud, pushToast]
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

      await queueCloud(
        'record_focus_session',
        {
          habitId: session.habitId ?? null,
          mode: session.mode,
          plannedMinutes: session.plannedMinutes,
          actualMinutes: session.actualMinutes,
          startedAt: session.startedAt,
          completed: session.completed,
        },
        `focus:${sid}`
      );

      if (session.completed) {
        triggerCharacterAnim('celebrating', 2600);
        pushToast('Focus Block Complete!', `Logged ${session.actualMinutes} focused mins (+${xpAwarded} XP).`);
      }
    },
    [commitWorkspace, triggerCharacterAnim, pushToast, queueCloud]
  );

  const createChallenge = useCallback(
    async (c: Omit<ChallengeItem, 'id' | 'completedDates' | 'status'>) => {
      const cid = generateId('chl');
      await commitWorkspace((prev) => ({
        ...prev,
        challenges: [{ ...c, id: cid, completedDates: [], status: 'active' }, ...prev.challenges],
      }));
      if (userId) {
        await queueCloud(
          'upsert_challenge',
          {
            id: cid,
            created_by: userId,
            duo_room_id: c.sharedWithDuoRoom && duoRoom ? duoRoom.id : null,
            name: c.name,
            description: c.description,
            duration_days: c.durationDays,
            start_date: c.startDate,
            end_date: c.endDate,
            personal_goals: c.personalGoals,
            daily_mission_ids: c.dailyMissionIds,
            status: 'active',
          },
          `chal:${cid}`
        );
        await queueCloud(
          'upsert_challenge_member',
          { challenge_id: cid, user_id: userId, completed_days: 0, progress_percent: 0 },
          `chal_mem:${cid}`
        );
      }
      pushToast('Challenge Started!', `${c.name} (${c.durationDays} days) is now active.`);
    },
    [commitWorkspace, userId, duoRoom, queueCloud, pushToast]
  );

  const logChallengeDay = useCallback(
    async (challengeId: string, dateStr?: string) => {
      const target = dateStr || todayDate;
      let updatedCh: ChallengeItem | null = null;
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
          updatedCh = {
            ...c,
            completedDates: nextDates,
            status: isNowDone ? ('completed' as const) : c.status,
            certificateIssuedAt: isNowDone ? nowIso : c.certificateIssuedAt,
          };
          return updatedCh;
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
      if (updatedCh && userId) {
        const ch = updatedCh as ChallengeItem;
        const pct = Math.min(100, Number(((ch.completedDates.length / Math.max(1, ch.durationDays)) * 100).toFixed(2)));
        await queueCloud(
          'upsert_challenge_member',
          {
            challenge_id: ch.id,
            user_id: userId,
            completed_days: ch.completedDates.length,
            progress_percent: pct,
            certificate_issued_at: ch.certificateIssuedAt ?? null,
          },
          `chal:log:${ch.id}:${target}`
        );
      }
      pushToast('Challenge Day Logged!', 'One step closer to your milestone.');
    },
    [todayDate, commitWorkspace, userId, queueCloud, pushToast]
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
      if (userId) {
        await queueCloud(
          'upsert_daily_plan',
          {
            user_id: userId,
            plan_date: plan.planDate,
            top_three_goals: plan.topThreeGoals,
            morning_routine_completed_at: plan.morningRoutineCompletedAt ?? null,
            notes: plan.notes ?? '',
          },
          `plan:${plan.planDate}`
        );
      }
    },
    [commitWorkspace, userId, queueCloud]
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
      if (userId) {
        await queueCloud(
          'upsert_daily_reflection',
          {
            user_id: userId,
            reflection_date: refl.reflectionDate,
            accomplished: refl.accomplished,
            obstacles: refl.obstacles,
            proud_of: refl.proudOf,
            improve_tomorrow: refl.improveTomorrow,
            tomorrow_top_task: refl.tomorrowTopTask,
            energy_rating: refl.energyRating,
            focus_rating: refl.focusRating,
            mood_rating: refl.moodRating,
            satisfaction_rating: refl.satisfactionRating,
          },
          `refl:${refl.reflectionDate}`
        );
      }
      pushToast('Evening Reflection Saved', 'Rest well — tomorrow’s plan is ready.', 'purple');
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const dismissNotification = useCallback(
    async (id: string) => {
      await commitWorkspace((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
      }));
      await queueCloud('dismiss_notification', { id }, `notif:dismiss:${id}`);
    },
    [commitWorkspace, queueCloud]
  );

  const snoozeNotification = useCallback(
    async (id: string, minutes = 15) => {
      const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      await commitWorkspace((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, snoozedUntil } : n)),
      }));
      await queueCloud('snooze_notification', { id, snoozedUntil }, `notif:snooze:${id}:${snoozedUntil}`);
      pushToast(`Snoozed for ${minutes}m`, 'We’ll gently nudge you again shortly.', 'amber');
    },
    [commitWorkspace, queueCloud, pushToast]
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

  // ---------------- AI COACH, DISTRACTION INTELLIGENCE & RL ----------------
  const updateAiPreferences = useCallback(
    async (patch: Partial<AiPreferences>) => {
      let merged: AiPreferences | null = null;
      let uid = userId;
      await commitWorkspace((prev) => {
        uid = prev.profile.id;
        merged = { ...(prev.aiPreferences ?? DEFAULT_AI_PREFERENCES), ...patch };
        return { ...prev, aiPreferences: merged };
      });
      if (merged) {
        const p = merged as AiPreferences;
        if (isNativeAndroid()) {
          void setNativePeriodicMonitor(p.distractionTrackingEnabled, 30);
        }
        if (uid) {
          await queueCloud(
            'upsert_ai_preferences',
            {
              user_id: uid,
              distraction_tracking_enabled: p.distractionTrackingEnabled,
              ai_personalization_enabled: p.aiPersonalizationEnabled,
              cloud_sync_ai_enabled: p.cloudSyncAiEnabled,
              max_reminders_per_day: p.maxRemindersPerDay,
              approved_reminder_windows: p.approvedReminderWindows,
              distracting_apps: p.distractingApps,
              preferred_motivation_styles: p.preferredMotivationStyles,
              retention_days: p.retentionDays,
            },
            `ai_prefs:${uid}:${Date.now()}`
          );
        }
      }
      pushToast('AI & Privacy Preferences Saved', 'Your personal coaching settings were updated.', 'purple');
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const refreshDistractionSummary = useCallback(async (): Promise<DistractionDailySummary | null> => {
    const ws = workspaceRef.current;
    if (!ws) return null;
    const prefs = ws.aiPreferences ?? DEFAULT_AI_PREFERENCES;
    if (!prefs.distractionTrackingEnabled || !isNativeAndroid()) return null;

    const now = Date.now();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const todayWake = ws.wakeupLogs.find((w) => w.wakeDate === todayDate);
    const wakeTimeMs = todayWake ? new Date(todayWake.actualCheckinAt).getTime() : undefined;
    const focusWindows = ws.focusSessions
      .filter((f) => getLocalDateString(new Date(f.startedAt), ws.profile.timezone || DEFAULT_TIMEZONE) === todayDate)
      .map((f) => ({
        startMs: new Date(f.startedAt).getTime(),
        endMs: f.endedAt ? new Date(f.endedAt).getTime() : new Date(f.startedAt).getTime() + f.actualMinutes * 60_000,
      }));

    const summary = await fetchNativeDailyDistractionSummary({
      summaryDate: todayDate,
      startMs: startOfDay.getTime(),
      endMs: now,
      wakeTimeMs,
      focusWindows,
      distractingApps: prefs.distractingApps,
    });
    if (!summary) return null;

    await commitWorkspace((prev) => {
      const existing = (prev.distractionSummaries ?? []).filter((s) => s.summaryDate !== summary.summaryDate);
      return { ...prev, distractionSummaries: [summary, ...existing].slice(0, prefs.retentionDays) };
    });

    if (prefs.cloudSyncAiEnabled && userId && summary.dataSource !== 'unavailable') {
      await queueCloud(
        'upsert_distraction_daily',
        {
          user_id: userId,
          summary_date: summary.summaryDate,
          total_distraction_minutes: summary.totalDistractionMinutes,
          distracting_openings: summary.distractingOpenings,
          app_switches: summary.appSwitches,
          social_media_minutes: summary.socialMediaMinutes,
          focus_distraction_openings: summary.focusDistractionOpenings,
          focus_distraction_minutes: summary.focusDistractionMinutes,
          first_distraction_after_wake_time: summary.firstDistractionAfterWakeTime ?? null,
          peak_distraction_hour: summary.peakDistractionHour ?? null,
          avg_session_minutes: summary.avgSessionMinutes,
          top_distracting_app: summary.topDistractingApp ?? null,
          app_breakdown: summary.appBreakdown,
          data_source: summary.dataSource,
        },
        `dist_daily:${summary.summaryDate}:${summary.totalDistractionMinutes}`
      );
      if (summary.hourlyBreakdown.length > 0) {
        await queueCloud(
          'upsert_distraction_hourly',
          {
            rows: summary.hourlyBreakdown.map((h) => ({
              user_id: userId,
              summary_date: summary.summaryDate,
              hour_of_day: h.hourOfDay,
              distraction_minutes: h.distractionMinutes,
              openings_count: h.openingsCount,
              focus_minutes: h.focusMinutes ?? 0,
            })),
          },
          `dist_hourly:${summary.summaryDate}:${summary.hourlyBreakdown.length}`
        );
      }
    }
    return summary;
  }, [todayDate, commitWorkspace, userId, queueCloud]);

  const recordManualDistractionReport = useCallback(
    async (entry: { minutes: number; openings: number; appLabel: string; duringFocus?: boolean }) => {
      const mins = Math.max(1, Math.min(360, Math.round(entry.minutes)));
      const opens = Math.max(1, Math.min(100, Math.round(entry.openings)));
      const label = entry.appLabel.trim() || 'Phone / Social Media';
      const hr = new Date().getHours();
      let savedSummary: DistractionDailySummary | null = null;
      let syncEnabled = false;

      await commitWorkspace((prev) => {
        const prefs = prev.aiPreferences ?? DEFAULT_AI_PREFERENCES;
        syncEnabled = prefs.cloudSyncAiEnabled;
        const existingToday = (prev.distractionSummaries ?? []).find((s) => s.summaryDate === todayDate);
        const prevApps = existingToday?.appBreakdown ?? [];
        const pkgKey = `manual.${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
        const existingApp = prevApps.find((a) => a.packageName === pkgKey);
        const nextApps = existingApp
          ? prevApps.map((a) =>
              a.packageName === pkgKey ? { ...a, minutes: a.minutes + mins, openings: a.openings + opens } : a
            )
          : [...prevApps, { packageName: pkgKey, appLabel: label, category: 'other', minutes: mins, openings: opens }];

        const prevHours = existingToday?.hourlyBreakdown ?? [];
        const existingHr = prevHours.find((h) => h.hourOfDay === hr);
        const nextHours = existingHr
          ? prevHours.map((h) =>
              h.hourOfDay === hr
                ? { ...h, distractionMinutes: h.distractionMinutes + mins, openingsCount: h.openingsCount + opens }
                : h
            )
          : [...prevHours, { hourOfDay: hr, distractionMinutes: mins, openingsCount: opens }];

        const totalMin = (existingToday?.totalDistractionMinutes ?? 0) + mins;
        const totalOpens = (existingToday?.distractingOpenings ?? 0) + opens;
        const topApp = nextApps.slice().sort((a, b) => b.minutes - a.minutes)[0]?.appLabel ?? label;

        savedSummary = {
          summaryDate: todayDate,
          totalDistractionMinutes: totalMin,
          distractingOpenings: totalOpens,
          appSwitches: existingToday?.appSwitches ?? 0,
          socialMediaMinutes: existingToday?.socialMediaMinutes ?? 0,
          focusDistractionOpenings: (existingToday?.focusDistractionOpenings ?? 0) + (entry.duringFocus ? opens : 0),
          focusDistractionMinutes: (existingToday?.focusDistractionMinutes ?? 0) + (entry.duringFocus ? mins : 0),
          firstDistractionAfterWakeTime: existingToday?.firstDistractionAfterWakeTime ?? null,
          peakDistractionHour: hr,
          avgSessionMinutes: Number((totalMin / Math.max(1, totalOpens)).toFixed(1)),
          topDistractingApp: topApp,
          appBreakdown: nextApps,
          hourlyBreakdown: nextHours,
          dataSource: existingToday?.dataSource === 'android_usage_stats' ? 'android_usage_stats' : 'manual_report',
          updatedAt: new Date().toISOString(),
        };

        const others = (prev.distractionSummaries ?? []).filter((s) => s.summaryDate !== todayDate);
        return { ...prev, distractionSummaries: [savedSummary, ...others].slice(0, prefs.retentionDays) };
      });

      if (savedSummary && syncEnabled && userId) {
        const s = savedSummary as DistractionDailySummary;
        await queueCloud(
          'upsert_distraction_daily',
          {
            user_id: userId,
            summary_date: s.summaryDate,
            total_distraction_minutes: s.totalDistractionMinutes,
            distracting_openings: s.distractingOpenings,
            app_switches: s.appSwitches,
            social_media_minutes: s.socialMediaMinutes,
            focus_distraction_openings: s.focusDistractionOpenings,
            focus_distraction_minutes: s.focusDistractionMinutes,
            peak_distraction_hour: s.peakDistractionHour ?? null,
            avg_session_minutes: s.avgSessionMinutes,
            top_distracting_app: s.topDistractingApp ?? null,
            app_breakdown: s.appBreakdown,
            data_source: s.dataSource,
          },
          `dist_manual:${s.summaryDate}:${Date.now()}`
        );
      }
      pushToast('Distraction Logged', `Recorded ${mins}m (${opens} opening${opens === 1 ? '' : 's'}) privately.`);
    },
    [todayDate, commitWorkspace, userId, queueCloud, pushToast]
  );

  const requestBanditRecommendation = useCallback(async (): Promise<BanditSelectionResult | null> => {
    const ws = workspaceRef.current;
    if (!ws) return null;
    const prefs = ws.aiPreferences ?? DEFAULT_AI_PREFERENCES;
    const tz = ws.profile.timezone || DEFAULT_TIMEZONE;
    const now = new Date();
    const hourOfDay = now.getHours();
    const dayOfWeek = now.getDay();
    const hhmmNow = `${String(hourOfDay).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const inQuietHours = isWithinQuietHours(
      hhmmNow,
      ws.notificationPrefs.quietHoursStart || '23:00',
      ws.notificationPrefs.quietHoursEnd || '05:30'
    );

    const activeHabits = ws.habits.filter((h) => !h.archivedAt);
    const recentLogs = ws.habitLogs.filter((l) => l.status === 'completed' || l.status === 'minimum_completed');
    const recent7dCompletionRate =
      activeHabits.length > 0 ? Math.min(1, recentLogs.length / Math.max(1, activeHabits.length * 7)) : 0.5;
    const todayDist = (ws.distractionSummaries ?? []).find((s) => s.summaryDate === todayDate);
    const todayFocusMinutes = ws.focusSessions
      .filter((f) => f.completed && getLocalDateString(new Date(f.startedAt), tz) === todayDate)
      .reduce((acc, f) => acc + f.actualMinutes, 0);
    const comebackStats = computeStreaksAndComeback(ws.habits, ws.habitLogs, todayDate, ws.comebackLogs);
    const latestEnergy = ws.dailyReflections[0]?.energyRating ?? null;
    const outcomes = ws.aiInterventionOutcomes ?? [];
    const helpfulCount = outcomes.filter((o) => o.userFeedback === 'helpful' || o.normalizedReward > 0.2).length;
    const priorHelpfulRate = outcomes.length > 0 ? helpfulCount / outcomes.length : 0.5;
    const remindersToday = ws.notifications.filter(
      (n) => getLocalDateString(new Date(n.createdAt), tz) === todayDate
    ).length;

    const selection = selectInterventionAction(ws.aiLearningState, {
      hourOfDay,
      dayOfWeek,
      recent7dCompletionRate,
      recentDistractionOpenings: todayDist?.distractingOpenings ?? 0,
      recentFocusMinutesToday: todayFocusMinutes,
      missedYesterday: comebackStats.missedConsecutiveDays > 0,
      energyLevel: latestEnergy,
      priorHelpfulRate,
      inQuietHours,
      remindersSentToday: remindersToday,
      maxRemindersPerDay: prefs.maxRemindersPerDay,
      easyModeAlreadyActive: ws.profile.easyModeActive,
      hasFutureSelfMessages: ws.futureSelfMessages.length > 0,
      hasCommitments: ws.commitments.length > 0,
    }, prefs);

    await commitWorkspace((prev) => ({
      ...prev,
      aiInterventionEvents: [selection.event, ...(prev.aiInterventionEvents ?? [])].slice(0, 120),
    }));

    if (prefs.cloudSyncAiEnabled && userId) {
      await queueCloud(
        'insert_ai_intervention_event',
        {
          user_id: userId,
          decision_id: selection.event.decisionId,
          action_id: selection.event.actionId,
          selection_probability: selection.event.selectionProbability,
          algorithm: selection.event.algorithm,
          model_version: selection.event.modelVersion,
          context_features: selection.event.contextFeatures,
          context_summary: selection.event.contextSummary,
          observation_window_minutes: selection.event.observationWindowMinutes,
          was_exploration: selection.event.wasExploration,
        },
        `rl_ev:${selection.event.decisionId}`
      );
    }

    return selection;
  }, [todayDate, commitWorkspace, userId, queueCloud]);

  const recordBanditFeedback = useCallback(
    async (
      decisionId: string,
      outcomeInput: {
        habitCompleted?: boolean;
        focusCompleted?: boolean;
        minimumStarted?: boolean;
        comebackCompleted?: boolean;
        userFeedback?: 'helpful' | 'unhelpful' | 'dismissed' | 'none';
      }
    ) => {
      let savedOutcome: AiInterventionOutcome | null = null;
      let savedState: AiLearningState | null = null;
      let savedSnapshot: AiModelVersionSnapshot | undefined;
      let syncEnabled = false;

      await commitWorkspace((prev) => {
        const prefs = prev.aiPreferences ?? DEFAULT_AI_PREFERENCES;
        syncEnabled = prefs.cloudSyncAiEnabled;
        const ev = (prev.aiInterventionEvents ?? []).find((e) => e.decisionId === decisionId);
        if (!ev) return prev;
        const { nextState, outcome, duplicateIgnored, newSnapshot } = updateBanditModel(
          prev.aiLearningState,
          ev,
          outcomeInput,
          prev.aiModelVersions ?? []
        );
        if (duplicateIgnored) return prev;
        savedOutcome = outcome;
        savedState = nextState;
        savedSnapshot = newSnapshot;
        return {
          ...prev,
          aiLearningState: nextState,
          aiInterventionOutcomes: [outcome, ...(prev.aiInterventionOutcomes ?? [])].slice(0, 120),
          aiModelVersions: newSnapshot
            ? [newSnapshot, ...(prev.aiModelVersions ?? [])].slice(0, 10)
            : prev.aiModelVersions ?? [],
        };
      });

      if (savedOutcome && savedState && syncEnabled && userId) {
        const out = savedOutcome as AiInterventionOutcome;
        const st = savedState as AiLearningState;
        await Promise.all([
          queueCloud(
            'insert_ai_intervention_outcome',
            {
              user_id: userId,
              decision_id: out.decisionId,
              habit_completed: out.habitCompleted,
              focus_completed: out.focusCompleted,
              minimum_started: out.minimumStarted,
              comeback_completed: out.comebackCompleted,
              user_feedback: out.userFeedback,
              raw_reward: out.rawReward,
              normalized_reward: out.normalizedReward,
            },
            `rl_out:${out.decisionId}`
          ),
          queueCloud(
            'upsert_ai_learning_state',
            {
              user_id: userId,
              algorithm: st.algorithm,
              model_version: st.modelVersion,
              total_observations: st.totalObservations,
              parameters: st,
              last_trained_at: st.lastTrainedAt ?? new Date().toISOString(),
            },
            `rl_state:${userId}:${st.totalObservations}`
          ),
          ...(savedSnapshot
            ? [
                queueCloud(
                  'upsert_ai_model_version',
                  {
                    user_id: userId,
                    version_number: savedSnapshot.versionNumber,
                    algorithm: savedSnapshot.algorithm,
                    total_observations: savedSnapshot.totalObservations,
                    parameters_snapshot: savedSnapshot.parametersSnapshot,
                    notes: savedSnapshot.notes,
                  },
                  `rl_ver:${userId}:${savedSnapshot.versionNumber}`
                ),
              ]
            : []),
        ]);
      }

      if (savedOutcome) {
        pushToast('AI Coach Updated', 'Thank you — your personal model learned from that outcome.', 'purple');
      }
    },
    [commitWorkspace, userId, queueCloud, pushToast]
  );

  const rollbackAiModel = useCallback(
    async (versionNumber: number): Promise<boolean> => {
      let restored: AiLearningState | null = null;
      await commitWorkspace((prev) => {
        const next = rollbackBanditModel(prev.aiModelVersions ?? [], versionNumber);
        if (!next) return prev;
        restored = next;
        return { ...prev, aiLearningState: next };
      });
      if (restored) {
        pushToast('Model Rolled Back', `Restored AI coach parameters to version v${versionNumber}.`, 'purple');
        return true;
      }
      return false;
    },
    [commitWorkspace, pushToast]
  );

  const resetAiLearningModel = useCallback(async () => {
    const fresh = createInitialBanditState();
    await commitWorkspace((prev) => ({
      ...prev,
      aiLearningState: fresh,
      aiInterventionEvents: [],
      aiInterventionOutcomes: [],
      aiModelVersions: [],
    }));
    if (userId) {
      await queueCloud(
        'clear_ai_and_distraction_data',
        { clearDistractions: false, resetModel: true },
        `ai_reset:${userId}:${Date.now()}`
      );
    }
    pushToast('AI Learning Reset', 'Your personal contextual bandit has returned to a fresh cold-start state.', 'amber');
  }, [commitWorkspace, userId, queueCloud, pushToast]);

  const clearDistractionHistory = useCallback(async () => {
    await clearNativeDistractionCache();
    await commitWorkspace((prev) => ({
      ...prev,
      distractionSummaries: [],
    }));
    if (userId) {
      await queueCloud(
        'clear_ai_and_distraction_data',
        { clearDistractions: true, resetModel: false },
        `dist_clear:${userId}:${Date.now()}`
      );
    }
    pushToast('Distraction History Cleared', 'All local and synced distraction summaries were deleted.', 'rose');
  }, [commitWorkspace, userId, queueCloud, pushToast]);

  const syncNativeNotifications = useCallback(async () => {
    const ws = workspaceRef.current;
    if (!ws) return { ok: false, scheduledCount: 0, message: 'Sign in first.' };
    const maxPerDay = ws.aiPreferences?.maxRemindersPerDay ?? 5;
    const res = await syncNativeAndroidReminders(ws.notificationPrefs, ws.habits, maxPerDay);
    if (res.ok && userId && isNativeAndroid()) {
      await queueCloud(
        'upsert_device_notif_reg',
        {
          user_id: userId,
          device_id: 'android_primary',
          platform: 'android_local',
          channel_enabled: ws.notificationPrefs.enabled,
          last_seen_at: new Date().toISOString(),
        },
        `dev_notif:${userId}:android_local`
      );
    }
    return res;
  }, [userId, queueCloud]);

  const refreshEntitlement = useCallback(async () => {
    const ent = await fetchServerEntitlement();
    setEntitlement(ent);
    return ent;
  }, []);

  const purchaseProPlan = useCallback(
    async (plan: DuoproPlanOption) => {
      if (!userId) return { ok: false, message: 'Please sign in first.' };
      const res = await purchasePlanOnGooglePlay(plan, userId);
      if (res.entitlement) setEntitlement(res.entitlement);
      return res;
    },
    [userId]
  );

  const restoreProPurchases = useCallback(async () => {
    const res = await restorePurchasesFromGooglePlay();
    if (res.entitlement) setEntitlement(res.entitlement);
    return res;
  }, []);

  const value: AppContextValue = {
    authMode,
    authCallbackError,
    clearAuthCallbackError: () => setAuthCallbackError(null),
    passwordRecoveryMode,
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
    requestPasswordReset,
    setRecoveryEmail,
    completePasswordRecovery,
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
    pinterestApiStatus,
    checkPinterestApiStatus,
    startPinterestApiConnect,
    syncPinterestBoardNow,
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
    updateAiPreferences,
    refreshDistractionSummary,
    recordManualDistractionReport,
    requestBanditRecommendation,
    recordBanditFeedback,
    rollbackAiModel,
    resetAiLearningModel,
    clearDistractionHistory,
    syncNativeNotifications,
    entitlement,
    isPro: entitlement.planTier === 'pro',
    refreshEntitlement,
    purchaseProPlan,
    restoreProPurchases,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
