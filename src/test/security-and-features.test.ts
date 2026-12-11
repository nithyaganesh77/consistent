import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { validatePrivateMediaFile } from '@/lib/storage';
import { isWithinQuietHours } from '@/lib/pushNotifications';
import {
  clearOfflineQueueItem,
  deleteLocalAccount,
  enqueueOfflineAction,
  getOfflineQueue,
  loadUserWorkspace,
  saveLocalAccount,
  saveUserWorkspace,
} from '@/lib/offlineDb';
import { createInitialWorkspace } from '@/store/AppContext';
import { findNewlyUnlockableAchievements } from '@/data/achievementsCatalog';

describe('Private Media Upload Security Validation (Photos & Videos)', () => {
  it('allows valid compressed images and short MP4/WebM videos within 25 MB limit', () => {
    const img = new File([new Uint8Array(1024)], 'morning.webp', { type: 'image/webp' });
    const vid = new File([new Uint8Array(2048)], 'clip.mp4', { type: 'video/mp4' });
    expect(validatePrivateMediaFile(img).valid).toBe(true);
    expect(validatePrivateMediaFile(vid).valid).toBe(true);
  });

  it('rejects HTML/SVG/executable uploads and oversized files (>25 MB)', () => {
    const xssSvg = new File(['<svg onload=alert(1)>'], 'evil.svg', { type: 'image/svg+xml' });
    const htmlFile = new File(['<script>alert(1)</script>'], 'evil.html', { type: 'text/html' });
    expect(validatePrivateMediaFile(xssSvg).valid).toBe(false);
    expect(validatePrivateMediaFile(htmlFile).valid).toBe(false);

    const hugeFile = { type: 'video/mp4', size: 30 * 1024 * 1024 } as File;
    expect(validatePrivateMediaFile(hugeFile).valid).toBe(false);
  });
});

describe('Smart Notification Quiet Hours', () => {
  it('handles overnight quiet hours (23:00 -> 05:30) and daytime windows accurately', () => {
    expect(isWithinQuietHours('23:30', '23:00', '05:30')).toBe(true);
    expect(isWithinQuietHours('02:15', '23:00', '05:30')).toBe(true);
    expect(isWithinQuietHours('06:00', '23:00', '05:30')).toBe(false);
    expect(isWithinQuietHours('14:00', '23:00', '05:30')).toBe(false);
  });
});

describe('Offline Queue Deduplication, Achievements & Account Deletion', () => {
  it('deduplicates offline completion actions by idempotency key and clears cleanly', async () => {
    await enqueueOfflineAction({
      action: 'complete_habit',
      payload: { habitId: 'h1', logDate: '2026-06-10', status: 'completed' },
      idempotencyKey: 'habit:h1:2026-06-10:completed',
    });
    // Re-queueing same idempotency key must NOT create a duplicate entry
    await enqueueOfflineAction({
      action: 'complete_habit',
      payload: { habitId: 'h1', logDate: '2026-06-10', status: 'completed' },
      idempotencyKey: 'habit:h1:2026-06-10:completed',
    });

    const queue = await getOfflineQueue();
    const matching = queue.filter((q) => q.idempotencyKey === 'habit:h1:2026-06-10:completed');
    expect(matching.length).toBe(1);
    await clearOfflineQueueItem(matching[0].id);
  });

  it('evaluates First Step and Early Bird achievements accurately without duplicates', () => {
    const ws = createInitialWorkspace('u-ach', 'ach@duo.test', 'Hero');
    ws.habitLogs.push({
      id: 'l1',
      habitId: 'h1',
      userId: 'u-ach',
      logDate: '2026-06-10',
      status: 'completed',
      actualValue: 1,
      xpAwarded: 20,
    });
    ws.wakeupLogs.push({
      id: 'w1',
      userId: 'u-ach',
      wakeDate: '2026-06-10',
      targetWakeTime: '06:00',
      actualCheckinAt: '2026-06-10T00:25:00Z',
      onTime: true,
      withinGrace: false,
      xpAwarded: 20,
    });

    const unlocked = findNewlyUnlockableAchievements(ws, '2026-06-10');
    expect(unlocked.some((a) => a.id === 'first-step')).toBe(true);
    expect(unlocked.some((a) => a.id === 'early-bird')).toBe(true);
  });

  it('permanently deletes account and wipes private IndexedDB workspace', async () => {
    const uid = 'u-delete-me';
    await saveLocalAccount({
      id: uid,
      username: 'temp_del',
      usernameNormalized: 'temp_del',
      passwordSalt: '0011223344556677',
      passwordHash: 'hash',
      displayName: 'Temp',
      recoveryEmailVerified: false,
      createdAt: '2026-01-01T00:00:00Z',
    });
    await saveUserWorkspace(uid, createInitialWorkspace(uid, 'temp_del', 'Temp'));
    expect(await loadUserWorkspace(uid)).not.toBeNull();

    await deleteLocalAccount(uid);
    expect(await loadUserWorkspace(uid)).toBeNull();
  });
});
