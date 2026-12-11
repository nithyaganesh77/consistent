import 'fake-indexeddb/auto';
import React from 'react';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
  checkSupabaseHealth: vi.fn().mockResolvedValue({ ok: false, message: 'Test mode' }),
}));

import App from '@/App';
import {
  createLocalDuoRoom,
  getLocalDuoRoomForUser,
  joinLocalDuoRoomByCode,
  leaveLocalDuoRoom,
  saveUserWorkspace,
} from '@/lib/offlineDb';
import { createInitialWorkspace } from '@/store/AppContext';

describe('End-to-End Multi-Account Privacy & Core Flows', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('enforces 2-member DUO room cap, strict default privacy, opt-in sharing, and third-account rejection', async () => {
    // Seed 3 isolated users with private habits & wake-up logs
    const wsA = createInitialWorkspace('user-a', 'a@duo.test', 'Aarav');
    wsA.character.characterName = 'AaravBlade';
    wsA.character.level = 12;
    wsA.character.evolutionStage = 'Warrior';
    wsA.habits.push({
      id: 'secret-habit-a',
      userId: 'user-a',
      name: 'Secret Private Journal',
      icon: 'book',
      color: '#10b981',
      description: 'Strictly private',
      habitType: 'boolean',
      targetValue: 1,
      targetUnit: 'day',
      difficulty: 'important',
      xpReward: 20,
      personalReason: 'Private reason',
      posterCategory: 'discipline',
      minimumVersion: '1 line',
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

    const wsB = createInitialWorkspace('user-b', 'b@duo.test', 'Priya');
    wsB.character.characterName = 'PriyaNova';

    const wsC = createInitialWorkspace('user-c', 'c@duo.test', 'Intruder');

    await saveUserWorkspace('user-a', wsA);
    await saveUserWorkspace('user-b', wsB);
    await saveUserWorkspace('user-c', wsC);

    // Account A creates private DUO room
    const roomA = await createLocalDuoRoom('user-a', 'Dawn Warriors');
    expect(roomA.inviteCode).toBeTruthy();
    expect(roomA.memberCount).toBe(1);

    // Account B joins with valid invite code
    const roomB = await joinLocalDuoRoomByCode('user-b', roomA.inviteCode!);
    expect(roomB.memberCount).toBe(2);
    expect(roomB.partner?.characterName).toBe('AaravBlade');

    // Default privacy: Account B CANNOT see Account A's level, challenge %, or private habits
    expect(roomB.partner?.level).toBeNull();
    expect(roomB.partner?.evolutionStage).toBeNull();
    expect(roomB.partner?.overallChallengePercent).toBeNull();
    expect(JSON.stringify(roomB)).not.toContain('Secret Private Journal');
    expect(JSON.stringify(roomB)).not.toContain('Private reason');

    // Account C (unauthorized 3rd account) cannot reuse code or join full room
    await expect(joinLocalDuoRoomByCode('user-c', roomA.inviteCode!)).rejects.toThrow();
    const roomC = await getLocalDuoRoomForUser('user-c');
    expect(roomC).toBeNull();

    // Account A explicitly enables shareCharacterLevel -> Account B sees level (still ZERO habits!)
    wsA.sharingPreferences.shareCharacterLevel = true;
    await saveUserWorkspace('user-a', wsA);
    const roomBAfterOptIn = await getLocalDuoRoomForUser('user-b');
    expect(roomBAfterOptIn?.partner?.level).toBe(12);
    expect(roomBAfterOptIn?.partner?.evolutionStage).toBe('Warrior');
    expect(JSON.stringify(roomBAfterOptIn)).not.toContain('Secret Private Journal');

    // Account B leaves DUO room cleanly without losing personal data
    await leaveLocalDuoRoom('user-b');
    expect(await getLocalDuoRoomForUser('user-b')).toBeNull();
  });

  it('completes full signup -> onboarding -> dashboard -> habit complete/undo -> MOTIVATE ME -> Rescue flow', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Auth screen: Create account with Username + Password (zero Google OAuth)
    const nameInput = await screen.findByLabelText(/Your Name/i);
    await user.type(nameInput, 'Aarav');
    await user.type(screen.getByLabelText(/Username/i), 'aarav_e2e');
    await user.type(screen.getByLabelText(/^Password$/i), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: /Start My Journey/i }));

    // 2. Onboarding: Skip optional questions straight to dashboard with default 3 habits
    const skipBtn = await screen.findByRole('button', { name: /Skip optional questions/i });
    await user.click(skipBtn);

    // 3. Dashboard renders Poster of the Day & Today's Missions
    await waitFor(() => {
      expect(screen.getByText(/Poster of the Day/i)).toBeInTheDocument();
      expect(screen.getByText(/Today’s Missions/i)).toBeInTheDocument();
    });

    // 4. Complete first habit & verify Undo appears
    const completeBtns = screen.getAllByRole('button', { name: /^Complete$/i });
    expect(completeBtns.length).toBeGreaterThan(0);
    await user.click(completeBtns[0]);

    const undoBtn = await screen.findByRole('button', { name: /Undo/i });
    expect(undoBtn).toBeInTheDocument();

    // Dismiss achievement celebration modal if opened
    const keepRisingBtn = screen.queryByRole('button', { name: /Keep Rising!/i });
    if (keepRisingBtn) await user.click(keepRisingBtn);

    // Undo completion
    await user.click(undoBtn);
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /^Complete$/i }).length).toBe(completeBtns.length);
    });

    // 5. Open Fullscreen MOTIVATE ME modal
    const motivateBtns = screen.getAllByRole('button', { name: /MOTIVATE ME/i });
    await user.click(motivateBtns[0]);
    expect(await screen.findByRole('button', { name: /Start My Mission/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Close motivation screen/i }));

    // 6. Open Procrastination Rescue modal
    const rescueBtns = screen.getAllByRole('button', { name: /I don’t feel like doing it/i });
    await user.click(rescueBtns[0]);
    expect(await screen.findByText(/Procrastination Rescue/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Dismiss without penalty/i }));
  });
});
