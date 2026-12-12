export type NavTab = 'home' | 'missions' | 'ai' | 'progress' | 'motivation' | 'profile';

export type CharacterStyle =
  | 'robot_warrior'
  | 'samurai'
  | 'ninja'
  | 'futuristic_soldier'
  | 'cyberpunk_hero'
  | 'space_explorer'
  | 'anime_adventurer';

export type EvolutionStage =
  | 'Beginner'
  | 'Rising Explorer'
  | 'Warrior'
  | 'Discipline Master'
  | 'Elite Warrior'
  | 'Legendary Hero'
  | 'Ascended Champion';

export type CharacterAnimationState =
  | 'idle'
  | 'waking_up'
  | 'studying'
  | 'exercising'
  | 'meditating'
  | 'resting'
  | 'celebrating'
  | 'level_up'
  | 'comeback';

export interface CharacterCustomization {
  primaryColor: string;
  accentColor: string;
  hairstyle: 'spiky' | 'sleek' | 'hooded' | 'topknot' | 'visor' | 'flowing';
  outfit: string;
  armor: string;
  helmet: string;
  accessory: string;
  background: string;
  energyEffect: string;
  pose: 'confident' | 'ready' | 'meditate' | 'victory';
}

export interface CharacterProfile {
  userId: string;
  characterName: string;
  style: CharacterStyle;
  level: number;
  totalXp: number;
  coins: number;
  evolutionStage: EvolutionStage;
  customization: CharacterCustomization;
}

// Scoped partner view — strictly NO habits, logs, wake-up times, timestamps, or online status.
export interface DuoPartnerSummary {
  roomId: string;
  roomName: string;
  characterName: string;
  characterStyle: CharacterStyle;
  customization: CharacterCustomization;
  level: number | null; // null unless partner explicitly enabled shareCharacterLevel
  evolutionStage: EvolutionStage | null;
  overallChallengePercent: number | null; // null unless partner explicitly enabled shareChallengeProgress
}

export interface SharingPreferences {
  shareCharacterLevel: boolean;
  shareChallengeProgress: boolean;
}

export interface DuoRoomInfo {
  id: string;
  name: string;
  role: 'owner' | 'member';
  inviteCode?: string;
  inviteExpiresAt?: string;
  memberCount: number;
  partner: DuoPartnerSummary | null;
}

export interface UserProfile {
  id: string;
  username: string;
  recoveryEmail?: string;
  recoveryEmailVerified?: boolean;
  displayName: string;
  timezone: string; // default 'Asia/Kolkata'
  disciplineWhy: string;
  biggestGoal: string;
  struggleHabits: string[];
  currentWakeTime: string; // HH:mm
  targetWakeTime: string; // HH:mm
  distractions: string[];
  dreamLife: string;
  posterInterests: string[];
  onboardingCompleted: boolean;
  easyModeActive: boolean;
  createdAt: string;
}

export interface UserSettings {
  theme: 'dark' | 'light';
  reducedMotion: boolean;
  disableExternalEmbeds: boolean;
  storageBudgetMb: number;
  gracePeriodMinutes: number;
  bedtimeTarget: string; // HH:mm
  activeShopTheme: string;
}

export type HabitType = 'boolean' | 'quantity' | 'duration' | 'time';
export type HabitDifficulty = 'normal' | 'important' | 'hard';
export type HabitFrequency = 'daily' | 'weekdays' | 'weekly_target' | 'once';
export type RoutineSlot = 'morning' | 'afternoon' | 'evening' | 'anytime';
export type HabitLogStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'minimum_completed'
  | 'missed'
  | 'planned_rest';

export interface HabitScheduleVersion {
  versionNumber: number;
  validFrom: string; // YYYY-MM-DD
  validUntil?: string;
  frequencyType: HabitFrequency;
  weekdays: number[]; // 0=Sun..6=Sat
  plannedRestDays: number[];
  targetTime?: string;
}

export interface Habit {
  id: string;
  userId: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  habitType: HabitType;
  targetValue: number;
  targetUnit: string;
  difficulty: HabitDifficulty;
  xpReward: number;
  personalReason: string;
  posterCategory: string;
  minimumVersion: string;
  isPriority: boolean;
  sortOrder: number;
  frequencyType: HabitFrequency;
  weekdays: number[];
  weeklyTargetCount: number;
  targetTime?: string; // HH:mm
  reminderTime?: string; // HH:mm
  routineSlot: RoutineSlot;
  plannedRestDays: number[];
  scheduleVersions: HabitScheduleVersion[];
  archivedAt?: string | null;
  createdAt: string;
}

export interface HabitLog {
  id: string;
  habitId: string;
  userId: string;
  logDate: string; // YYYY-MM-DD in user's timezone
  status: HabitLogStatus;
  actualValue: number;
  xpAwarded: number;
  completedAt?: string;
  notes?: string;
}

export interface WakeupLog {
  id: string;
  userId: string;
  wakeDate: string; // YYYY-MM-DD
  targetWakeTime: string; // HH:mm
  actualCheckinAt: string; // ISO UTC
  selfReportedWakeTime?: string; // HH:mm
  onTime: boolean;
  withinGrace: boolean;
  sleepDurationMinutes?: number;
  bedtimeAt?: string;
  photoDataUrl?: string;
  photoStoragePath?: string;
  xpAwarded: number;
  notes?: string;
}

export interface XpTransaction {
  id: string;
  userId: string;
  amount: number;
  sourceType: string;
  sourceId?: string;
  idempotencyKey: string;
  description: string;
  createdAt: string;
}

export interface CoinTransaction {
  id: string;
  userId: string;
  amount: number;
  sourceType: string;
  sourceId?: string;
  idempotencyKey: string;
  description: string;
  createdAt: string;
}

export interface AchievementDef {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  conditionType:
    | 'total_completions'
    | 'ontime_wakeups'
    | 'streak_days'
    | 'comebacks'
    | 'focus_sessions'
    | 'perfect_days'
    | 'consistent_days'
    | 'character_level'
    | 'active_days';
  conditionValue: number;
  xpReward: number;
  coinReward: number;
}

export interface UserAchievement {
  achievementId: string;
  unlockedAt: string;
}

export interface ShopItem {
  id: string;
  name: string;
  category: 'outfit' | 'armor' | 'helmet' | 'accessory' | 'background' | 'energyEffect' | 'theme' | 'pose';
  description: string;
  costCoins: number;
  minLevel?: number;
  previewColor?: string;
  value: string;
}

export interface PersonalReward {
  id: string;
  title: string;
  description: string;
  costCoins: number;
  milestoneDescription: string;
  redeemedCount: number;
  lastRedeemedAt?: string;
}

export interface PosterCategory {
  id: string;
  slug: string;
  name: string;
  pinterestSearchQuery: string;
  gradient: string;
}

export interface OfflinePosterCard {
  id: string;
  categorySlug: string;
  headline: string;
  subline: string;
  author?: string;
  styleTag:
    | 'strong-discipline'
    | 'calm-encouragement'
    | 'career-ambition'
    | 'fitness-transformation'
    | 'stoic-philosophy'
    | 'financial-success'
    | 'personal-growth';
  gradient: string;
  accent: string;
}

export interface PinterestPinItem {
  id: string;
  pinUrl: string;
  pinId: string;
  title: string;
  categorySlug: string;
  collectionName: string;
  creatorAttribution?: string;
  sourceBoardUrl?: string;
  linkedHabitId?: string;
  isAvailable: boolean;
  createdAt: string;
}

export interface PinterestBoardItem {
  id: string;
  boardUrl: string;
  title: string;
  categorySlug: string;
  createdAt: string;
}

export interface PosterHistoryEntry {
  posterType: 'pin' | 'offline_card';
  posterRefId: string;
  categorySlug: string;
  contextReason: string;
  displayedOn: string;
  displayedAt: string;
}

export interface MotivationVaultItem {
  id: string;
  itemType: 'pinterest_pin' | 'pinterest_board' | 'photo' | 'video_link' | 'youtube' | 'voice' | 'quote';
  title: string;
  contentText: string;
  externalUrl?: string;
  mediaDataUrl?: string;
  storagePath?: string;
  categorySlug: string;
  collectionName: string;
  linkedHabitId?: string;
  isFavorite: boolean;
  fileSizeBytes: number;
  createdAt: string;
}

export interface VisionBoardMilestone {
  id: string;
  label: string;
  done: boolean;
}

export interface VisionBoardItem {
  id: string;
  category: string;
  itemType: 'pinterest_pin' | 'upload' | 'quote';
  title: string;
  caption: string;
  externalUrl?: string;
  mediaDataUrl?: string;
  storagePath?: string;
  targetDate?: string;
  milestones: VisionBoardMilestone[];
  progressPercent: number;
  sortOrder: number;
  showInMorning: boolean;
  createdAt: string;
}

export interface FutureSelfMessage {
  id: string;
  promptKey: string;
  title: string;
  bodyText: string;
  mediaType: 'letter' | 'voice' | 'video_link' | 'photo';
  mediaDataUrl?: string;
  storagePath?: string;
  externalUrl?: string;
  revisitAfterDays: 7 | 30 | 90 | 180 | 365;
  revisitDate: string; // YYYY-MM-DD
  revisitedAt?: string;
  createdAt: string;
}

export interface PersonalCommitment {
  id: string;
  statement: string;
  priorityHabits: string[];
  personalReasons: string[];
  startDate: string;
  durationDays: number;
  completionReward: string;
  showInMorning: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface FocusSession {
  id: string;
  habitId?: string;
  mode: 'pomodoro_25' | 'deep_50' | 'custom' | 'rescue_2' | 'rescue_5';
  plannedMinutes: number;
  actualMinutes: number;
  startedAt: string;
  endedAt?: string;
  completed: boolean;
  xpAwarded: number;
  intendedTask?: string;
  observedDistractionMinutes?: number;
  observedDistractionOpenings?: number;
  manualDistractionsCount?: number;
  manualDistractionsNote?: string;
  consistencyScore?: number;
  distractionDataSource?: 'android_usage_stats' | 'manual_report' | 'unavailable';
}

export interface ChallengeItem {
  id: string;
  name: string;
  description: string;
  durationDays: number;
  startDate: string;
  endDate: string;
  personalGoals: string[];
  dailyMissionIds: string[];
  sharedWithDuoRoom: boolean;
  completedDates: string[];
  status: 'active' | 'completed' | 'abandoned';
  certificateIssuedAt?: string;
}

export interface DailyPlan {
  planDate: string;
  topThreeGoals: string[];
  morningRoutineCompletedAt?: string;
  notes?: string;
}

export interface DailyReflection {
  reflectionDate: string;
  accomplished: string;
  obstacles: string;
  proudOf: string;
  improveTomorrow: string;
  tomorrowTopTask: string;
  energyRating: number;
  focusRating: number;
  moodRating: number;
  satisfactionRating: number;
  createdAt: string;
}

export interface ComebackLog {
  id: string;
  missedDate: string;
  comebackDate: string;
  recoveryDays: number;
  comebackHabitId?: string;
  xpAwarded: number;
}

export interface NotificationPreferences {
  enabled: boolean;
  morningMotivationTime: string;
  eveningReflectionTime: string;
  bedtimeReminderTime: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  categories: {
    morning_motivation: boolean;
    wakeup_checkin: boolean;
    habit_reminders: boolean;
    comeback_reminders: boolean;
    bedtime_reminders: boolean;
    evening_reflection: boolean;
    future_self: boolean;
    challenge_milestones: boolean;
    weekly_summary: boolean;
  };
}

export interface AppNotification {
  id: string;
  category: string;
  title: string;
  body: string;
  targetTab: NavTab;
  createdAt: string;
  readAt?: string;
  snoozedUntil?: string;
}

export interface OfflineQueueItem {
  id: string;
  action: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  retryCount?: number;
  createdAt: string;
}

export type AppClassification = 'distracting' | 'productive' | 'context_dependent';

export interface TrackedDistractionApp {
  packageName: string;
  appLabel: string;
  category: 'social' | 'video' | 'games' | 'browser' | 'messaging' | 'other';
  classification: AppClassification;
}

export interface AiPreferences {
  distractionTrackingEnabled: boolean;
  aiPersonalizationEnabled: boolean;
  cloudSyncAiEnabled: boolean;
  maxRemindersPerDay: number;
  approvedReminderWindows: string[];
  distractingApps: TrackedDistractionApp[];
  preferredMotivationStyles: string[];
  retentionDays: number;
}

export interface AppUsageBreakdownEntry {
  packageName: string;
  appLabel: string;
  category: string;
  minutes: number;
  openings: number;
}

export interface DistractionHourlyEntry {
  hourOfDay: number;
  distractionMinutes: number;
  openingsCount: number;
  focusMinutes?: number;
}

export interface DistractionDailySummary {
  summaryDate: string; // YYYY-MM-DD
  totalDistractionMinutes: number;
  distractingOpenings: number;
  appSwitches: number;
  socialMediaMinutes: number;
  focusDistractionOpenings: number;
  focusDistractionMinutes: number;
  firstDistractionAfterWakeTime?: string | null;
  peakDistractionHour?: number | null;
  avgSessionMinutes: number;
  topDistractingApp?: string | null;
  appBreakdown: AppUsageBreakdownEntry[];
  hourlyBreakdown: DistractionHourlyEntry[];
  dataSource: 'android_usage_stats' | 'manual_report' | 'unavailable';
  updatedAt: string;
}

export type BanditActionId =
  | 'show_pinterest_poster'
  | 'show_future_self_message'
  | 'suggest_two_min_task'
  | 'suggest_five_min_task'
  | 'recommend_focus_session'
  | 'recommend_short_break'
  | 'offer_easy_mode'
  | 'send_approved_reminder'
  | 'suggest_reschedule'
  | 'display_personal_goal'
  | 'display_commitment'
  | 'take_no_action';

export interface AiInterventionEvent {
  decisionId: string;
  actionId: BanditActionId;
  selectionProbability: number;
  algorithm: string;
  modelVersion: number;
  contextFeatures: number[];
  contextSummary: string;
  observationWindowMinutes: number;
  wasExploration: boolean;
  createdAt: string;
}

export interface AiInterventionOutcome {
  decisionId: string;
  habitCompleted: boolean;
  focusCompleted: boolean;
  minimumStarted: boolean;
  comebackCompleted: boolean;
  userFeedback: 'helpful' | 'unhelpful' | 'dismissed' | 'none';
  rawReward: number;
  normalizedReward: number;
  observedAt: string;
}

export interface LinUcbArmState {
  A: number[][]; // d x d matrix
  b: number[]; // d vector
  pulls: number;
  sumReward: number;
  helpfulCount: number;
  unhelpfulCount: number;
  dismissedCount: number;
}

export interface AiLearningState {
  algorithm: 'linucb_thompson_hybrid';
  modelVersion: number;
  alpha: number;
  featureDim: number;
  totalObservations: number;
  arms: Record<BanditActionId, LinUcbArmState>;
  processedDecisionIds: string[];
  lastTrainedAt?: string;
  updatedAt: string;
}

export interface AiModelVersionSnapshot {
  versionNumber: number;
  algorithm: string;
  totalObservations: number;
  parametersSnapshot: AiLearningState;
  notes: string;
  createdAt: string;
}

export type PlanTier = 'free' | 'pro';
export type BillingCycle = 'none' | 'monthly' | 'annual' | 'lifetime';
export type EntitlementStatus = 'free' | 'active' | 'grace_period' | 'on_hold' | 'expired' | 'revoked' | 'refunded';

export interface PlanLimits {
  maxActiveHabits: number;
  storageBudgetMb: number;
}

export interface UserEntitlement {
  planTier: PlanTier;
  billingCycle: BillingCycle;
  status: EntitlementStatus;
  isLifetime: boolean;
  productId: string | null;
  basePlanId: string | null;
  orderId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  autoRenewing: boolean;
  verifiedAt: string | null;
  limits: PlanLimits;
}

export interface UserWorkspaceData {
  profile: UserProfile;
  settings: UserSettings;
  sharingPreferences: SharingPreferences;
  character: CharacterProfile;
  inventory: string[]; // owned shop item IDs
  habits: Habit[];
  habitLogs: HabitLog[];
  wakeupLogs: WakeupLog[];
  xpTransactions: XpTransaction[];
  coinTransactions: CoinTransaction[];
  unlockedAchievements: UserAchievement[];
  personalRewards: PersonalReward[];
  pinterestPins: PinterestPinItem[];
  pinterestBoards: PinterestBoardItem[];
  favoritePosters: string[]; // `${type}:${id}`
  posterHistory: PosterHistoryEntry[];
  motivationVault: MotivationVaultItem[];
  visionBoardItems: VisionBoardItem[];
  futureSelfMessages: FutureSelfMessage[];
  commitments: PersonalCommitment[];
  focusSessions: FocusSession[];
  challenges: ChallengeItem[];
  dailyPlans: DailyPlan[];
  dailyReflections: DailyReflection[];
  comebackLogs: ComebackLog[];
  notificationPrefs: NotificationPreferences;
  notifications: AppNotification[];
  aiPreferences?: AiPreferences;
  distractionSummaries?: DistractionDailySummary[];
  aiInterventionEvents?: AiInterventionEvent[];
  aiInterventionOutcomes?: AiInterventionOutcome[];
  aiLearningState?: AiLearningState;
  aiModelVersions?: AiModelVersionSnapshot[];
}
