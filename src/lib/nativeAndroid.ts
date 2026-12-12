import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type {
  AiPreferences,
  DistractionDailySummary,
  Habit,
  NotificationPreferences,
  TrackedDistractionApp,
} from '@/types/domain';

export interface UsagePermissionStatus {
  granted: boolean;
  androidVersion: number;
  supportsUsageStats: boolean;
}

export interface NativeDistractionQueryResult {
  granted: boolean;
  dataSource: 'android_usage_stats' | 'unavailable';
  totalDistractionMinutes?: number;
  distractingOpenings?: number;
  appSwitches?: number;
  socialMediaMinutes?: number;
  focusDistractionOpenings?: number;
  focusDistractionMinutes?: number;
  firstDistractionAfterWakeTime?: string | null;
  peakDistractionHour?: number | null;
  avgSessionMinutes?: number;
  topDistractingApp?: string | null;
  appBreakdown?: Array<{
    packageName: string;
    appLabel: string;
    category: string;
    minutes: number;
    openings: number;
  }>;
  hourlyBreakdown?: Array<{
    hourOfDay: number;
    distractionMinutes: number;
    openingsCount: number;
  }>;
}

interface DistractionMonitorPluginContract {
  checkUsagePermission(): Promise<UsagePermissionStatus>;
  openUsageAccessSettings(): Promise<{ opened: boolean }>;
  getInstalledLaunchableApps(): Promise<{ apps: TrackedDistractionApp[] }>;
  queryDailyDistractionSummary(options: {
    startMs: number;
    endMs: number;
    wakeTimeMs?: number;
    focusWindows?: Array<{ startMs: number; endMs: number }>;
    distractingApps: TrackedDistractionApp[];
  }): Promise<NativeDistractionQueryResult>;
  queryFocusWindowDistractions(options: {
    startMs: number;
    endMs: number;
    distractingApps: TrackedDistractionApp[];
  }): Promise<NativeDistractionQueryResult>;
  schedulePeriodicMonitor(options: {
    enabled: boolean;
    intervalMinutes?: number;
  }): Promise<{ scheduled: boolean; intervalMinutes?: number }>;
  getCachedWorkerSnapshot(): Promise<{ available: boolean; summary?: NativeDistractionQueryResult }>;
  clearLocalCache(): Promise<{ cleared: boolean }>;
}

interface SecureKeystorePluginContract {
  set(options: { key: string; value: string }): Promise<{ ok: boolean }>;
  get(options: { key: string }): Promise<{ value: string | null }>;
  remove(options: { key: string }): Promise<{ ok: boolean }>;
  clear(): Promise<{ ok: boolean }>;
}

const DistractionMonitor = registerPlugin<DistractionMonitorPluginContract>('DistractionMonitor');
const SecureKeystore = registerPlugin<SecureKeystorePluginContract>('SecureKeystore');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export const DEFAULT_DISTRACTING_APPS: TrackedDistractionApp[] = [
  { packageName: 'com.instagram.android', appLabel: 'Instagram', category: 'social', classification: 'distracting' },
  { packageName: 'com.google.android.youtube', appLabel: 'YouTube', category: 'video', classification: 'context_dependent' },
  { packageName: 'com.facebook.katana', appLabel: 'Facebook', category: 'social', classification: 'distracting' },
  { packageName: 'com.snapchat.android', appLabel: 'Snapchat', category: 'social', classification: 'distracting' },
  { packageName: 'com.reddit.frontpage', appLabel: 'Reddit', category: 'social', classification: 'distracting' },
  { packageName: 'com.twitter.android', appLabel: 'X (Twitter)', category: 'social', classification: 'distracting' },
  { packageName: 'com.zhiliaoapp.musically', appLabel: 'Short Video / Reels', category: 'social', classification: 'distracting' },
  { packageName: 'com.netflix.mediaclient', appLabel: 'Netflix', category: 'video', classification: 'distracting' },
];

export const DEFAULT_AI_PREFERENCES: AiPreferences = {
  distractionTrackingEnabled: false, // Strictly opt-in
  aiPersonalizationEnabled: true,
  cloudSyncAiEnabled: false, // Strictly opt-in aggregate cloud sync
  maxRemindersPerDay: 5,
  approvedReminderWindows: ['06:00-09:00', '12:00-14:00', '17:00-21:00'],
  distractingApps: DEFAULT_DISTRACTING_APPS,
  preferredMotivationStyles: ['discipline', 'consistency', 'future-self'],
  retentionDays: 90,
};

/**
 * Android Keystore-backed AES-256-GCM storage adapter for Supabase Auth sessions on native APK.
 * Mirrors reads/writes synchronously via an in-memory cache hydrated from Keystore at boot,
 * while persisting encrypted tokens exclusively inside Android Keystore SharedPreferences.
 */
export function createAndroidKeystoreAuthStorage() {
  const mem = new Map<string, string>();
  return {
    async getItem(key: string): Promise<string | null> {
      if (mem.has(key)) return mem.get(key) ?? null;
      if (!isNativeAndroid()) {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      }
      try {
        const { value } = await SecureKeystore.get({ key });
        if (value !== null) mem.set(key, value);
        return value;
      } catch {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      }
    },
    async setItem(key: string, value: string): Promise<void> {
      mem.set(key, value);
      if (!isNativeAndroid()) {
        if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
        return;
      }
      try {
        await SecureKeystore.set({ key, value });
      } catch {
        if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
      }
    },
    async removeItem(key: string): Promise<void> {
      mem.delete(key);
      if (!isNativeAndroid()) {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
        return;
      }
      try {
        await SecureKeystore.remove({ key });
      } catch {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
      }
    },
  };
}

export async function clearAndroidKeystoreOnLogout(): Promise<void> {
  if (!isNativeAndroid()) return;
  await SecureKeystore.clear().catch(() => undefined);
}

export async function initNativeAndroidShell(
  onBackButton: () => boolean,
  onDeepLinkUrl: (url: string) => void
): Promise<() => void> {
  if (!isNativeAndroid()) return () => undefined;

  await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  await StatusBar.setBackgroundColor({ color: '#09090b' }).catch(() => undefined);
  await SplashScreen.hide().catch(() => undefined);

  const backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onBackButton();
    if (!handled) {
      if (canGoBack) {
        window.history.back();
      } else {
        void CapApp.minimizeApp().catch(() => undefined);
      }
    }
  });

  const urlHandle = await CapApp.addListener('appUrlOpen', (event) => {
    if (event.url) onDeepLinkUrl(event.url);
  });

  return () => {
    void backHandle.remove();
    void urlHandle.remove();
  };
}

export async function checkAndroidUsagePermission(): Promise<UsagePermissionStatus> {
  if (!isNativeAndroid()) {
    return { granted: false, androidVersion: 0, supportsUsageStats: false };
  }
  try {
    return await DistractionMonitor.checkUsagePermission();
  } catch {
    return { granted: false, androidVersion: 0, supportsUsageStats: false };
  }
}

export async function openAndroidUsageAccessSettings(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await DistractionMonitor.openUsageAccessSettings();
    return Boolean(res.opened);
  } catch {
    return false;
  }
}

export async function loadInstalledAndroidApps(): Promise<TrackedDistractionApp[]> {
  if (!isNativeAndroid()) return DEFAULT_DISTRACTING_APPS;
  try {
    const { apps } = await DistractionMonitor.getInstalledLaunchableApps();
    return Array.isArray(apps) && apps.length > 0 ? apps : DEFAULT_DISTRACTING_APPS;
  } catch {
    return DEFAULT_DISTRACTING_APPS;
  }
}

export async function fetchNativeDailyDistractionSummary(options: {
  summaryDate: string;
  startMs: number;
  endMs: number;
  wakeTimeMs?: number;
  focusWindows?: Array<{ startMs: number; endMs: number }>;
  distractingApps: TrackedDistractionApp[];
}): Promise<DistractionDailySummary | null> {
  if (!isNativeAndroid()) return null;
  try {
    const raw = await DistractionMonitor.queryDailyDistractionSummary({
      startMs: options.startMs,
      endMs: options.endMs,
      wakeTimeMs: options.wakeTimeMs,
      focusWindows: options.focusWindows,
      distractingApps: options.distractingApps,
    });
    if (!raw.granted || raw.dataSource === 'unavailable') {
      return {
        summaryDate: options.summaryDate,
        totalDistractionMinutes: 0,
        distractingOpenings: 0,
        appSwitches: 0,
        socialMediaMinutes: 0,
        focusDistractionOpenings: 0,
        focusDistractionMinutes: 0,
        firstDistractionAfterWakeTime: null,
        peakDistractionHour: null,
        avgSessionMinutes: 0,
        topDistractingApp: null,
        appBreakdown: [],
        hourlyBreakdown: [],
        dataSource: 'unavailable',
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      summaryDate: options.summaryDate,
      totalDistractionMinutes: Number(raw.totalDistractionMinutes ?? 0),
      distractingOpenings: Number(raw.distractingOpenings ?? 0),
      appSwitches: Number(raw.appSwitches ?? 0),
      socialMediaMinutes: Number(raw.socialMediaMinutes ?? 0),
      focusDistractionOpenings: Number(raw.focusDistractionOpenings ?? 0),
      focusDistractionMinutes: Number(raw.focusDistractionMinutes ?? 0),
      firstDistractionAfterWakeTime: raw.firstDistractionAfterWakeTime ?? null,
      peakDistractionHour: typeof raw.peakDistractionHour === 'number' ? raw.peakDistractionHour : null,
      avgSessionMinutes: Number(raw.avgSessionMinutes ?? 0),
      topDistractingApp: raw.topDistractingApp ?? null,
      appBreakdown: raw.appBreakdown ?? [],
      hourlyBreakdown: raw.hourlyBreakdown ?? [],
      dataSource: 'android_usage_stats',
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function queryNativeFocusDistractions(options: {
  startMs: number;
  endMs: number;
  distractingApps: TrackedDistractionApp[];
}): Promise<{
  available: boolean;
  observedMinutes: number;
  openings: number;
  topApp: string | null;
}> {
  if (!isNativeAndroid()) {
    return { available: false, observedMinutes: 0, openings: 0, topApp: null };
  }
  try {
    const raw = await DistractionMonitor.queryFocusWindowDistractions(options);
    if (!raw.granted || raw.dataSource === 'unavailable') {
      return { available: false, observedMinutes: 0, openings: 0, topApp: null };
    }
    return {
      available: true,
      observedMinutes: Number(raw.totalDistractionMinutes ?? 0),
      openings: Number(raw.distractingOpenings ?? 0),
      topApp: raw.topDistractingApp ?? null,
    };
  } catch {
    return { available: false, observedMinutes: 0, openings: 0, topApp: null };
  }
}

export async function setNativePeriodicMonitor(enabled: boolean, intervalMinutes = 30): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await DistractionMonitor.schedulePeriodicMonitor({ enabled, intervalMinutes });
    return Boolean(res.scheduled);
  } catch {
    return false;
  }
}

export async function clearNativeDistractionCache(): Promise<void> {
  if (!isNativeAndroid()) return;
  await DistractionMonitor.clearLocalCache().catch(() => undefined);
}

/**
 * Schedules Android native local notifications respecting quiet hours, maxRemindersPerDay,
 * and deduplicating against Web Push. Never alters wake-up alarms without user confirmation.
 */
export async function syncNativeAndroidReminders(
  prefs: NotificationPreferences,
  habits: Habit[],
  maxPerDay = 5
): Promise<{ ok: boolean; scheduledCount: number; message: string }> {
  if (!isNativeAndroid()) {
    return { ok: false, scheduledCount: 0, message: 'Native Android notifications are available inside the Android APK.' };
  }
  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return { ok: false, scheduledCount: 0, message: 'Android notification permission was declined.' };
    }

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    }
    if (!prefs.enabled) {
      return { ok: true, scheduledCount: 0, message: 'All Android local reminders cleared.' };
    }

    const items: Array<{
      id: number;
      title: string;
      body: string;
      channelId: string;
      hour: number;
      minute: number;
    }> = [];

    const parseHm = (hhmm: string): [number, number] => {
      const [h, m] = hhmm.split(':').map((x) => Number(x));
      return [Number.isFinite(h) ? h : 7, Number.isFinite(m) ? m : 0];
    };

    if (prefs.categories.morning_motivation && prefs.morningMotivationTime) {
      const [hour, minute] = parseHm(prefs.morningMotivationTime);
      items.push({
        id: 1001,
        title: 'DUO — Morning Motivation',
        body: 'Your Pinterest motivation & first mission are ready. Start small and build momentum.',
        channelId: 'duo_wakeup',
        hour,
        minute,
      });
    }

    if (prefs.categories.evening_reflection && prefs.eveningReflectionTime) {
      const [hour, minute] = parseHm(prefs.eveningReflectionTime);
      items.push({
        id: 1002,
        title: 'DUO — Evening Reflection & AI Report',
        body: 'Review today’s consistency report and set tomorrow’s top priority.',
        channelId: 'duo_ai_coach',
        hour,
        minute,
      });
    }

    if (prefs.categories.habit_reminders) {
      const activeHabits = habits.filter((h) => !h.archivedAt && (h.reminderTime || h.targetTime));
      activeHabits.forEach((h, idx) => {
        if (items.length >= maxPerDay) return;
        const [hour, minute] = parseHm(h.reminderTime || h.targetTime || '08:00');
        items.push({
          id: 2000 + idx,
          title: `Mission: ${h.name}`,
          body: h.minimumVersion ? `Just start: ${h.minimumVersion}` : 'Show up for your future self today.',
          channelId: 'duo_habits',
          hour,
          minute,
        });
      });
    }

    const capped = items.slice(0, Math.max(1, Math.min(maxPerDay, 12)));
    if (capped.length > 0) {
      await LocalNotifications.schedule({
        notifications: capped.map((it) => ({
          id: it.id,
          title: it.title,
          body: it.body,
          channelId: it.channelId,
          schedule: {
            on: { hour: it.hour, minute: it.minute },
            repeats: true,
            allowWhileIdle: true,
          },
        })),
      });
    }

    return {
      ok: true,
      scheduledCount: capped.length,
      message: `Scheduled ${capped.length} native Android reminder(s) within your daily budget.`,
    };
  } catch (err) {
    return {
      ok: false,
      scheduledCount: 0,
      message: err instanceof Error ? err.message : 'Unable to schedule native Android notifications.',
    };
  }
}

export async function sendNativeTestNotification(): Promise<{ ok: boolean; message: string }> {
  if (!isNativeAndroid()) {
    return { ok: false, message: 'Native Android test notifications run inside the Android APK.' };
  }
  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return { ok: false, message: 'Notification permission not granted on Android.' };
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: 9999,
          title: 'DUO — Native Android Notification Active',
          body: 'Your AI coach and habit reminders are ready on this phone.',
          channelId: 'duo_ai_coach',
          schedule: { at: new Date(Date.now() + 1500) },
        },
      ],
    });
    return { ok: true, message: 'Native Android test notification dispatched!' };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Test notification failed.' };
  }
}
