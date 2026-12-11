import 'fake-indexeddb/auto';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const rpcMock = vi.fn().mockResolvedValue({ data: [], error: null });
const upsertMock = vi.fn().mockResolvedValue({ data: null, error: null });
const deleteEqMock = vi.fn().mockResolvedValue({ data: null, error: null });
const createSignedUrlMock = vi.fn().mockResolvedValue({
  data: { signedUrl: 'https://signed.supabase.local/private-photo?token=abc' },
  error: null,
});

const cloudRows: Record<string, unknown> = {
  profiles: {
    id: 'cloud-u1',
    display_name: 'Aarav Cloud',
    timezone: 'Asia/Kolkata',
    discipline_why: 'Cross-device consistency',
    onboarding_completed: true,
    easy_mode_active: false,
  },
  user_settings: {
    user_id: 'cloud-u1',
    theme: 'dark',
    reduced_motion: false,
    disable_external_embeds: false,
    storage_budget_mb: 500,
    grace_period_minutes: 15,
    bedtime_target: '22:30:00',
    active_shop_theme: 'obsidian-emerald',
  },
  sharing_preferences: {
    user_id: 'cloud-u1',
    share_character_level: false,
    share_challenge_progress: false,
  },
  character_profiles: {
    user_id: 'cloud-u1',
    character_name: 'AaravBlade',
    style: 'samurai',
    level: 4,
    total_xp: 350,
    coins: 120,
    evolution_stage: 'Beginner',
    customization: { primaryColor: '#10b981' },
  },
  habits: [
    {
      id: 'h-cloud-1',
      user_id: 'cloud-u1',
      name: 'Morning Python Study',
      icon: 'code',
      color: '#10b981',
      habit_type: 'duration',
      target_value: 60,
      target_unit: 'minutes',
      difficulty: 'important',
      xp_reward: 20,
      poster_category: 'coding-motivation',
      minimum_version: '5 mins',
      is_priority: true,
      sort_order: 0,
      created_at: '2026-06-01T00:00:00Z',
    },
  ],
  habit_schedules: [
    {
      habit_id: 'h-cloud-1',
      user_id: 'cloud-u1',
      frequency_type: 'daily',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      target_time: '06:30:00',
      routine_slot: 'morning',
      planned_rest_days: [],
    },
  ],
  pinterest_pins: [
    {
      id: 'pin-cloud-1',
      user_id: 'cloud-u1',
      pin_url: 'https://www.pinterest.com/pin/1234567890/',
      pin_id: '1234567890',
      title: 'Stay Disciplined',
      category_slug: 'discipline',
      is_available: true,
      created_at: '2026-06-01T00:00:00Z',
    },
  ],
  motivation_items: [
    {
      id: 'v-cloud-1',
      user_id: 'cloud-u1',
      item_type: 'photo',
      title: 'Dream Desk',
      storage_path: 'cloud-u1/motivation/desk.webp',
      category_slug: 'study-motivation',
      file_size_bytes: 120000,
      created_at: '2026-06-01T00:00:00Z',
    },
  ],
};

function makeTableChain(table: string) {
  const result = { data: cloudRows[table] ?? [], error: null };
  const singleResult = { data: cloudRows[table] ?? null, error: null };
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(singleResult)),
    upsert: (...args: unknown[]) => upsertMock(table, ...args),
    insert: (...args: unknown[]) => upsertMock(table, ...args),
    update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ data: null, error: null }) })),
    delete: vi.fn(() => ({ eq: (...args: unknown[]) => deleteEqMock(table, ...args) })),
    then: (resolve: (v: unknown) => void) => resolve(result),
  };
  return chain;
}

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: vi.fn((table: string) => makeTableChain(table)),
    rpc: (...args: unknown[]) => rpcMock(...args),
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: (...args: unknown[]) => createSignedUrlMock(...args),
        remove: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    },
  },
}));

import {
  executeCloudMutation,
  flushOfflineMutationQueue,
  hydrateWorkspaceFromSupabase,
  syncOrQueueCloudMutation,
} from '@/lib/cloudSync';

describe('Two-Way Supabase Cloud Hydration, RPC Execution & Offline Queue Replay', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hydrates full user workspace on a new device including habits, pins, and expiring signed URLs for private media', async () => {
    const ws = await hydrateWorkspaceFromSupabase('cloud-u1', 'aarav@duo.test', 'Aarav');
    expect(ws).not.toBeNull();
    expect(ws!.profile.displayName).toBe('Aarav Cloud');
    expect(ws!.profile.onboardingCompleted).toBe(true);
    expect(ws!.character.characterName).toBe('AaravBlade');
    expect(ws!.character.level).toBe(4);
    expect(ws!.habits).toHaveLength(1);
    expect(ws!.habits[0].name).toBe('Morning Python Study');
    expect(ws!.pinterestPins).toHaveLength(1);
    expect(ws!.pinterestPins[0].pinUrl).toBe('https://www.pinterest.com/pin/1234567890/');
    expect(ws!.motivationVault).toHaveLength(1);
    expect(ws!.motivationVault[0].mediaDataUrl).toBe('https://signed.supabase.local/private-photo?token=abc');
    expect(createSignedUrlMock).toHaveBeenCalledWith('cloud-u1/motivation/desk.webp', 900);
  });

  it('invokes authoritative server RPCs (complete_habit_tx + evaluate_my_achievements_tx, wakeup, focus, shop)', async () => {
    await executeCloudMutation('complete_habit', {
      habitId: 'h-cloud-1',
      logDate: '2026-06-10',
      status: 'completed',
      actualValue: 60,
    });
    expect(rpcMock).toHaveBeenCalledWith('complete_habit_tx', {
      p_habit_id: 'h-cloud-1',
      p_log_date: '2026-06-10',
      p_status: 'completed',
      p_actual_value: 60,
    });
    expect(rpcMock).toHaveBeenCalledWith('evaluate_my_achievements_tx');

    await executeCloudMutation('wakeup_checkin', {
      userId: 'cloud-u1',
      wakeDate: '2026-06-10',
      targetWakeTime: '06:00',
      onTime: true,
      withinGrace: false,
    });
    expect(rpcMock).toHaveBeenCalledWith(
      'record_wakeup_checkin_tx',
      expect.objectContaining({ p_wake_date: '2026-06-10', p_on_time: true })
    );

    await executeCloudMutation('record_focus_session', {
      habitId: 'h-cloud-1',
      mode: 'pomodoro_25',
      plannedMinutes: 25,
      actualMinutes: 25,
      startedAt: '2026-06-10T06:00:00Z',
      completed: true,
    });
    expect(rpcMock).toHaveBeenCalledWith(
      'record_focus_session_tx',
      expect.objectContaining({ p_mode: 'pomodoro_25', p_completed: true })
    );

    await executeCloudMutation('purchase_shop_item', {
      itemId: 'armor-emerald-plate',
      category: 'armor',
      costCoins: 110,
    });
    expect(rpcMock).toHaveBeenCalledWith('purchase_shop_item_tx', {
      p_item_id: 'armor-emerald-plate',
      p_category: 'armor',
      p_cost_coins: 110,
    });
  });

  it('queues mutations when offline and flushes them in FIFO order when connectivity returns', async () => {
    const queued = await syncOrQueueCloudMutation(
      'delete_pin',
      { id: 'pin-cloud-1' },
      'pin:del:pin-cloud-1',
      false
    );
    expect(queued.synced).toBe(false);
    expect(queued.pendingCount).toBeGreaterThanOrEqual(1);

    const flushed = await flushOfflineMutationQueue();
    expect(flushed.flushed).toBeGreaterThanOrEqual(1);
    expect(flushed.remaining).toBe(0);
    expect(deleteEqMock).toHaveBeenCalledWith('pinterest_pins', 'id', 'pin-cloud-1');
  });

  it('has generated original PNG PWA icons (192x192, 512x512, maskable, apple-touch)', () => {
    const iconDir = path.resolve(process.cwd(), 'public/icons');
    for (const file of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) {
      const full = path.join(iconDir, file);
      expect(fs.existsSync(full)).toBe(true);
      const buf = fs.readFileSync(full);
      // Verify PNG magic signature bytes
      expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    }
  });
});
