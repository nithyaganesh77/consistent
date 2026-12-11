import 'fake-indexeddb/auto';
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type AuthCallback = (event: string, session: { user: { id: string; email: string; user_metadata: Record<string, string> } } | null) => void;

const mockState: {
  callback: AuthCallback | null;
  signInWithOAuth: ReturnType<typeof vi.fn<(...args: unknown[]) => Promise<{ data: { provider: string; url: string }; error: null }>>>;
  signOut: ReturnType<typeof vi.fn<() => Promise<{ error: null }>>>;
} = {
  callback: null,
  signInWithOAuth: vi
    .fn<(...args: unknown[]) => Promise<{ data: { provider: string; url: string }; error: null }>>()
    .mockResolvedValue({ data: { provider: 'google', url: 'https://accounts.google.com/o/oauth2/v2/auth' }, error: null }),
  signOut: vi.fn<() => Promise<{ error: null }>>().mockImplementation(async () => {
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
      signInWithOAuth: (...args: unknown[]) => mockState.signInWithOAuth(...args),
      signOut: () => mockState.signOut(),
    },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      })),
    })),
  },
}));

import App from '@/App';

describe('Google OAuth PKCE Login, Logout & Dual-Account Isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('initiates Google OAuth with /auth/callback redirect & select_account prompt, hydrates separate private accounts, and logs out cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Click Continue with Google
    const googleBtn = await screen.findByRole('button', { name: /Continue with Google/i });
    await user.click(googleBtn);

    expect(mockState.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: {
          prompt: 'select_account',
          access_type: 'online',
        },
      },
    });

    // 2. Simulate Google OAuth PKCE callback for Account A
    await act(async () => {
      mockState.callback?.('SIGNED_IN', {
        user: {
          id: 'google-user-a',
          email: 'aarav.google@gmail.com',
          user_metadata: { full_name: 'Aarav Google' },
        },
      });
    });

    // Account A lands on Onboarding with their Google name prefilled
    const skipBtn = await screen.findByRole('button', { name: /Skip optional questions/i });
    await user.click(skipBtn);

    await waitFor(() => {
      expect(screen.getAllByText(/Aarav Google/i).length).toBeGreaterThan(0);
    });

    // 3. Account A logs out via Profile -> Secure Logout
    const profileBtns = screen.getAllByRole('button', { name: /^Profile$/i });
    await user.click(profileBtns[0]);
    const logoutBtn = await screen.findByRole('button', { name: /Secure Logout/i }, { timeout: 5000 });
    await user.click(logoutBtn);
    expect(mockState.signOut).toHaveBeenCalled();

    // 4. Simulate Google OAuth PKCE callback for Account B (separate private account)
    await screen.findByRole('button', { name: /Continue with Google/i });
    await act(async () => {
      mockState.callback?.('SIGNED_IN', {
        user: {
          id: 'google-user-b',
          email: 'priya.google@gmail.com',
          user_metadata: { full_name: 'Priya Google' },
        },
      });
    });

    // Account B starts fresh on their own private onboarding (never sees Account A's workspace)
    expect(await screen.findByRole('button', { name: /Skip optional questions/i })).toBeInTheDocument();
  });
});
