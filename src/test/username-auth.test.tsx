import 'fake-indexeddb/auto';
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  checkLocalLoginRateLimit,
  recordLocalLoginAttempt,
  resetLocalLoginRateLimits,
  validateOptionalRecoveryEmail,
  validateUsername,
} from '@/lib/usernameAuth';

type AuthCallback = (
  event: string,
  session: { user: { id: string; user_metadata: Record<string, string> } } | null
) => void;

const serverUsers = new Map<
  string,
  { id: string; username: string; password: string; displayName: string; recoveryEmail?: string }
>();

const mockState = {
  callback: null as AuthCallback | null,
  currentUser: null as { id: string; user_metadata: Record<string, string> } | null,
  updateUser: vi.fn<(...args: unknown[]) => Promise<{ data: { user: null }; error: null }>>().mockResolvedValue({
    data: { user: null },
    error: null,
  }),
  invoke: vi.fn<(fn: string, opts?: { body?: Record<string, unknown> }) => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>>(
    async (fn, opts) => {
      if (fn !== 'username-auth') return { data: null, error: { message: 'Unknown function' } };
      const body = opts?.body ?? {};
      const action = String(body.action || '');
      const rawUsername = String(body.username || '').trim();
      const norm = rawUsername.toLowerCase();

      if (action === 'register') {
        if (serverUsers.has(norm)) {
          return {
            data: { error: 'That username is already taken. Choose a different username.' },
            error: null,
          };
        }
        const id = `sb-user-${norm}`;
        const displayName = String(body.displayName || rawUsername);
        serverUsers.set(norm, {
          id,
          username: rawUsername,
          password: String(body.password || ''),
          displayName,
        });
        return {
          data: {
            ok: true,
            session: { access_token: `at-${id}`, refresh_token: `rt-${id}` },
            user: { id, username: rawUsername, displayName },
          },
          error: null,
        };
      }

      if (action === 'login') {
        const record = serverUsers.get(norm);
        if (!record || record.password !== String(body.password || '')) {
          return { data: { error: 'Invalid username or password.' }, error: null };
        }
        return {
          data: {
            ok: true,
            session: { access_token: `at-${record.id}`, refresh_token: `rt-${record.id}` },
            user: { id: record.id, username: record.username, recoveryEmailVerified: Boolean(record.recoveryEmail) },
          },
          error: null,
        };
      }

      if (action === 'request_recovery') {
        return {
          data: {
            ok: true,
            message: 'If this username has a verified recovery email on file, a password reset link has been sent.',
          },
          error: null,
        };
      }

      return { data: null, error: { message: 'Unsupported action' } };
    }
  ),
  setSession: vi.fn<(...args: unknown[]) => Promise<{ data: { session: null }; error: null }>>().mockResolvedValue({
    data: { session: null },
    error: null,
  }),
  signOut: vi.fn<() => Promise<{ error: null }>>().mockImplementation(async () => {
    mockState.currentUser = null;
    mockState.callback?.('SIGNED_OUT', null);
    return { error: null };
  }),
};

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  checkSupabaseHealth: vi.fn().mockResolvedValue({ ok: true, message: 'OK' }),
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn((cb: AuthCallback) => {
        mockState.callback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      setSession: (...args: unknown[]) => mockState.setSession(...args),
      updateUser: (...args: unknown[]) => mockState.updateUser(...args),
      signOut: () => mockState.signOut(),
    },
    functions: {
      invoke: (fn: string, opts?: { body?: Record<string, unknown> }) => mockState.invoke(fn, opts),
    },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn((_col: string, val: string) => {
          if (table === 'profiles') {
            return {
              maybeSingle: vi.fn().mockResolvedValue({
                data:
                  val === 'sb-user-aarav_01'
                    ? {
                        id: val,
                        username: 'Aarav_01',
                        display_name: 'Aarav',
                        onboarding_completed: true,
                        timezone: 'Asia/Kolkata',
                      }
                    : null,
                error: null,
              }),
            };
          }
          if (table === 'habits') {
            return {
              order: vi.fn().mockResolvedValue({
                data:
                  val === 'sb-user-aarav_01'
                    ? [
                        {
                          id: 'h-priv-a',
                          user_id: val,
                          name: 'Aarav Strictly Private Meditation',
                          icon: 'target',
                          color: '#10b981',
                          description: 'Private',
                          habit_type: 'boolean',
                          target_value: 1,
                          target_unit: 'session',
                          difficulty: 'important',
                          xp_reward: 20,
                          personal_reason: 'Calm mind',
                          poster_category: 'discipline',
                          minimum_version: '2 mins',
                          is_priority: true,
                          sort_order: 0,
                          created_at: '2026-01-01T00:00:00Z',
                        },
                      ]
                    : [],
                error: null,
              }),
            };
          }
          return {
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            order: vi.fn(() => ({
              limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              then: (resolve: (v: { data: unknown[]; error: null }) => void) =>
                resolve({ data: [], error: null }),
            })),
            then: (resolve: (v: { data: unknown[]; error: null }) => void) =>
              resolve({ data: [], error: null }),
          };
        }),
      })),
    })),
  },
}));

import App from '@/App';
import { saveUserWorkspace } from '@/lib/offlineDb';
import { createInitialWorkspace } from '@/store/AppContext';

describe('Username + Password Auth, Rate Limiting, Recovery & Dual-Account Isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    serverUsers.clear();
    resetLocalLoginRateLimits();
    vi.clearAllMocks();
  });

  it('validates usernames case-insensitively, blocks reserved names, and enforces brute-force rate limits', () => {
    expect(validateUsername('Aarav_01')).toEqual({
      valid: true,
      displayUsername: 'Aarav_01',
      normalized: 'aarav_01',
    });
    expect(validateUsername('@Priya_99').normalized).toBe('priya_99');
    expect(validateUsername('ab').valid).toBe(false);
    expect(validateUsername('bad user!').valid).toBe(false);
    expect(validateUsername('admin').valid).toBe(false);
    expect(validateOptionalRecoveryEmail('').valid).toBe(true);
    expect(validateOptionalRecoveryEmail('fake@users.duo.internal').valid).toBe(false);
    expect(validateOptionalRecoveryEmail('aarav@example.com')).toEqual({
      valid: true,
      normalized: 'aarav@example.com',
    });

    // Brute-force login rate limiter blocks on 6th attempt after 5 failures
    for (let i = 0; i < 5; i++) {
      expect(checkLocalLoginRateLimit('aarav_01').allowed).toBe(true);
      recordLocalLoginAttempt('aarav_01', false);
    }
    expect(checkLocalLoginRateLimit('aarav_01').allowed).toBe(false);

    // Successful login resets limiter
    recordLocalLoginAttempt('aarav_01', true);
    expect(checkLocalLoginRateLimit('aarav_01').allowed).toBe(true);
  });

  it('removes Google OAuth completely, enforces case-insensitive uniqueness, supports optional recovery email & dual-account isolation', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Confirm Google OAuth button is completely absent
    await screen.findByLabelText(/Username/i);
    expect(screen.queryByRole('button', { name: /Google/i })).not.toBeInTheDocument();

    // 2. Register Account A (Aarav_01) with optional recovery email
    await user.type(screen.getByLabelText(/Your Name/i), 'Aarav');
    await user.type(screen.getByLabelText(/Username/i), 'Aarav_01');
    await user.type(screen.getByLabelText(/^Password$/i), 'StrongPass!123');
    await user.type(screen.getByLabelText(/Recovery Email/i), 'aarav.recover@example.com');
    await user.click(screen.getByRole('button', { name: /Start My Journey/i }));

    await waitFor(() => {
      expect(mockState.invoke).toHaveBeenCalledWith(
        'username-auth',
        expect.objectContaining({
          body: expect.objectContaining({
            action: 'register',
            username: 'Aarav_01',
            displayName: 'Aarav',
            recoveryEmail: 'aarav.recover@example.com',
          }),
        })
      );
      expect(mockState.setSession).toHaveBeenCalled();
      expect(mockState.updateUser).toHaveBeenCalledWith(
        { email: 'aarav.recover@example.com' },
        expect.objectContaining({ emailRedirectTo: expect.stringContaining('/auth/recovery') })
      );
    });

    // Seed Account A's private habit and verify onboarding completes
    const wsA = createInitialWorkspace('sb-user-aarav_01', 'Aarav_01', 'Aarav', 'aarav.recover@example.com');
    wsA.profile.onboardingCompleted = true;
    wsA.habits.push({
      id: 'h-priv-a',
      userId: 'sb-user-aarav_01',
      name: 'Aarav Strictly Private Meditation',
      icon: 'target',
      color: '#10b981',
      description: 'Private',
      habitType: 'boolean',
      targetValue: 1,
      targetUnit: 'session',
      difficulty: 'important',
      xpReward: 20,
      personalReason: 'Calm mind',
      posterCategory: 'discipline',
      minimumVersion: '2 mins',
      isPriority: true,
      sortOrder: 0,
      frequencyType: 'daily',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTargetCount: 7,
      routineSlot: 'morning',
      plannedRestDays: [],
      scheduleVersions: [],
      createdAt: '2026-01-01T00:00:00Z',
    });
    await saveUserWorkspace('sb-user-aarav_01', wsA);

    await act(async () => {
      mockState.callback?.('SIGNED_IN', {
        user: { id: 'sb-user-aarav_01', user_metadata: { username: 'Aarav_01', full_name: 'Aarav' } },
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText(/Aarav Strictly Private Meditation/i).length).toBeGreaterThan(0);
    });

    // 3. Logout Account A
    await user.click(screen.getAllByRole('button', { name: /^Profile$/i })[0]);
    const logoutBtn = await screen.findByRole('button', { name: /Secure Logout/i }, { timeout: 5000 });
    await user.click(logoutBtn);

    // 4. Attempting to register duplicate case-insensitive username ("aarav_01") is rejected
    await screen.findByLabelText(/Username/i);
    await user.type(screen.getByLabelText(/Your Name/i), 'Duplicate');
    await user.type(screen.getByLabelText(/Username/i), 'aarav_01');
    await user.type(screen.getByLabelText(/^Password$/i), 'AnotherPass!999');
    await user.click(screen.getByRole('button', { name: /Start My Journey/i }));

    await waitFor(() => {
      expect(screen.getByText(/already taken/i)).toBeInTheDocument();
    });

    // 5. Register separate Account B (Priya_02) and verify ZERO leakage of Account A's habit
    await user.clear(screen.getByLabelText(/Your Name/i));
    await user.clear(screen.getByLabelText(/Username/i));
    await user.type(screen.getByLabelText(/Your Name/i), 'Priya');
    await user.type(screen.getByLabelText(/Username/i), 'Priya_02');
    await user.click(screen.getByRole('button', { name: /Start My Journey/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Skip optional questions/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Aarav Strictly Private Meditation/i)).not.toBeInTheDocument();

    // 6. Verify PASSWORD_RECOVERY auth event shows Set New Password screen
    await act(async () => {
      mockState.callback?.('PASSWORD_RECOVERY', {
        user: { id: 'sb-user-priya_02', user_metadata: { username: 'Priya_02', full_name: 'Priya' } },
      });
    });
    expect(await screen.findByText(/Set a New Password/i)).toBeInTheDocument();
  });
});
