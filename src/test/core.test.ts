import { describe, expect, it } from 'vitest';
import { computeLevelProgress, getEvolutionStage, xpNeededForLevel } from '@/lib/xp';
import {
  classifyPinterestUrl,
  validatePinterestBoardUrl,
  validatePinterestPinUrl,
  validateYouTubeUrl,
} from '@/lib/urlValidation';
import { INITIAL_PINTEREST_BOARDS } from '@/data/posterCategories';
import {
  computeDaySummary,
  computeRangeConsistency,
  computeStreaksAndComeback,
  isHabitEligibleOnDate,
} from '@/lib/streaks';
import { evaluateDifficultySuggestions } from '@/lib/difficulty';
import { recommendPoster } from '@/lib/posterEngine';
import { getLocalDateString, shiftDateString } from '@/lib/timezone';
import type { Habit, HabitLog, PinterestPinItem, WakeupLog } from '@/types/domain';

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'hab-1',
    userId: 'u1',
    name: 'Study Python',
    icon: 'code',
    color: '#10b981',
    description: '',
    habitType: 'duration',
    targetValue: 60,
    targetUnit: 'minutes',
    difficulty: 'important',
    xpReward: 20,
    personalReason: 'Career',
    posterCategory: 'coding-motivation',
    minimumVersion: '5 minutes',
    isPriority: true,
    sortOrder: 0,
    frequencyType: 'daily',
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    weeklyTargetCount: 7,
    routineSlot: 'morning',
    plannedRestDays: [],
    scheduleVersions: [],
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('XP, Leveling & Character Evolution', () => {
  it('starts at Level 1 Beginner and graduates smoothly across all 7 evolution stages', () => {
    expect(computeLevelProgress(0).level).toBe(1);
    expect(computeLevelProgress(0).evolutionStage).toBe('Beginner');
    expect(xpNeededForLevel(2)).toBeGreaterThan(xpNeededForLevel(1));
    expect(getEvolutionStage(6)).toBe('Rising Explorer');
    expect(getEvolutionStage(11)).toBe('Warrior');
    expect(getEvolutionStage(21)).toBe('Discipline Master');
    expect(getEvolutionStage(36)).toBe('Elite Warrior');
    expect(getEvolutionStage(51)).toBe('Legendary Hero');
    expect(getEvolutionStage(76)).toBe('Ascended Champion');
  });
});

describe('Strict Pinterest & YouTube URL Validation (Security)', () => {
  it('accepts official Pinterest Pin URLs and canonicalizes them', () => {
    const res = validatePinterestPinUrl('https://in.pinterest.com/pin/123456789012345/');
    expect(res.valid).toBe(true);
    expect(res.canonicalUrl).toBe('https://www.pinterest.com/pin/123456789012345/');
  });

  it('rejects javascript: XSS, non-Pinterest domains, and short pin.it redirects', () => {
    expect(validatePinterestPinUrl('javascript:alert(1)').valid).toBe(false);
    expect(validatePinterestPinUrl('https://evil.com/pin/1234567/').valid).toBe(false);
    expect(validatePinterestPinUrl('https://pin.it/abc123').valid).toBe(false);
    expect(validatePinterestPinUrl('http://www.pinterest.com/pin/1234567/').valid).toBe(false);
  });

  it('validates official public Pinterest Board URLs and strips invite query parameters', () => {
    const res = validatePinterestBoardUrl('https://www.pinterest.com/disciplinehub/morning-posters/');
    expect(res.valid).toBe(true);
    expect(res.canonicalUrl).toBe('https://www.pinterest.com/disciplinehub/morning-posters/');
    expect(validatePinterestBoardUrl('https://www.pinterest.com/search/pins/?q=test').valid).toBe(false);

    // Exact URL resolved from https://pin.it/1kf4XWqm6
    const classified = classifyPinterestUrl(
      'https://www.pinterest.com/nithyaganesh2352005/motivation/?invite_code=bcbcb088e3604d8b8a46c300e2bad3d5&sender=871517102798836944'
    );
    expect(classified.valid).toBe(true);
    if (classified.valid) {
      expect(classified.kind).toBe('board');
      expect(classified.canonicalUrl).toBe('https://www.pinterest.com/nithyaganesh2352005/motivation/');
    }
    expect(INITIAL_PINTEREST_BOARDS[0].boardUrl).toBe(
      'https://www.pinterest.com/nithyaganesh2352005/motivation/'
    );
  });

  it('rotates daily across multiple individually saved Pin URLs without repeating recent posters', () => {
    const pins = [
      { id: 'p1', pinUrl: 'https://www.pinterest.com/pin/11111111/', pinId: '11111111', title: 'Pin 1', categorySlug: 'discipline', collectionName: 'My', isAvailable: true, createdAt: '2026-06-01T00:00:00Z' },
      { id: 'p2', pinUrl: 'https://www.pinterest.com/pin/22222222/', pinId: '22222222', title: 'Pin 2', categorySlug: 'discipline', collectionName: 'My', isAvailable: true, createdAt: '2026-06-01T00:00:00Z' },
    ];
    const day1 = recommendPoster({
      localHour: 8,
      todayDate: '2026-06-10',
      userInterests: ['discipline'],
      needsComeback: false,
      userPins: pins,
      favoritePosters: [],
      posterHistory: [],
      disableExternalEmbeds: false,
    });
    const day2 = recommendPoster({
      localHour: 8,
      todayDate: '2026-06-11',
      userInterests: ['discipline'],
      needsComeback: false,
      userPins: pins,
      favoritePosters: [],
      posterHistory: [
        {
          posterType: day1.type,
          posterRefId: day1.id,
          categorySlug: day1.categorySlug,
          contextReason: day1.contextReason,
          displayedOn: '2026-06-10',
          displayedAt: '2026-06-10T08:00:00Z',
        },
      ],
      disableExternalEmbeds: false,
    });
    expect(day1.type).toBe('pin');
    expect(day2.type).toBe('pin');
    expect(day2.id).not.toBe(day1.id);

    // Duplicate pinIds/pinUrls must be deduplicated cleanly
    const dupPins: PinterestPinItem[] = [
      { ...pins[0], id: 'p1-copy-1', creatorAttribution: '@nithyaganesh2352005' },
      { ...pins[0], id: 'p1-copy-2', creatorAttribution: '@nithyaganesh2352005' },
    ];
    const dedupDay = recommendPoster({
      localHour: 8,
      todayDate: '2026-06-10',
      userInterests: ['discipline'],
      needsComeback: false,
      userPins: dupPins,
      favoritePosters: [],
      posterHistory: [],
      disableExternalEmbeds: false,
      offsetIndex: 1, // falls back to offline card rather than repeating duplicate Pin 1
    });
    expect(dedupDay.type).toBe('offline_card');
  });

  it('validates YouTube links and converts them to privacy-enhanced youtube-nocookie embeds', () => {
    const res = validateYouTubeUrl('https://youtu.be/dQw4w9WgXcQ');
    expect(res.valid).toBe(true);
    expect(res.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(validateYouTubeUrl('https://evil.com/watch?v=dQw4w9WgXcQ').valid).toBe(false);
  });
});

describe('Streaks, Rest Days, Minimum Completion & Never Miss Twice Comeback', () => {
  it('excludes planned rest days from missed calculations and distinguishes full vs minimum', () => {
    // 2026-06-07 is Sunday (weekday 0)
    const h = makeHabit({ plannedRestDays: [0] });
    expect(isHabitEligibleOnDate(h, '2026-06-07')).toBe(false);
    expect(isHabitEligibleOnDate(h, '2026-06-08')).toBe(true);

    const logs: HabitLog[] = [
      { id: 'l1', habitId: 'hab-1', userId: 'u1', logDate: '2026-06-08', status: 'minimum_completed', actualValue: 1, xpAwarded: 5 },
    ];
    const summary = computeDaySummary([h], logs, '2026-06-08');
    expect(summary.fullCompletedCount).toBe(0);
    expect(summary.minimumCompletedCount).toBe(1);
    expect(summary.completionPercent).toBe(100);
  });

  it('detects missed yesterday and activates Never Miss Twice Comeback mode', () => {
    const h = makeHabit();
    const today = '2026-06-10';
    const logs: HabitLog[] = [
      // Completed 2 days ago, missed yesterday (2026-06-09), not yet done today
      { id: 'l1', habitId: 'hab-1', userId: 'u1', logDate: '2026-06-08', status: 'completed', actualValue: 60, xpAwarded: 20 },
    ];
    const res = computeStreaksAndComeback([h], logs, today);
    expect(res.needsComebackToday).toBe(true);
    expect(res.missedConsecutiveDays).toBe(1);
    expect(res.lastMissedDate).toBe('2026-06-09');
  });

  it('calculates range consistency accurately over eligible days', () => {
    const h = makeHabit();
    const today = '2026-06-10';
    const logs: HabitLog[] = [0, -1, -2].map((d, i) => ({
      id: `l${i}`,
      habitId: 'hab-1',
      userId: 'u1',
      logDate: shiftDateString(today, d),
      status: 'completed',
      actualValue: 60,
      xpAwarded: 20,
    }));
    const range = computeRangeConsistency([h], logs, today, 6);
    expect(range.eligibleTotal).toBe(6);
    expect(range.completedTotal).toBe(3);
    expect(range.consistencyPercent).toBe(50);
  });
});

describe('Poster Recommendation Engine & Offline Fallback', () => {
  it('selects comeback category posters when user missed yesterday', () => {
    const rec = recommendPoster({
      localHour: 9,
      todayDate: '2026-06-10',
      userInterests: ['coding-motivation'],
      needsComeback: true,
      userPins: [],
      favoritePosters: [],
      posterHistory: [],
      disableExternalEmbeds: false,
    });
    expect(['comeback-motivation', 'never-give-up', 'consistency']).toContain(rec.categorySlug);
    expect(rec.type).toBe('offline_card');
  });

  it('respects disableExternalEmbeds privacy switch even when user has saved Pinterest Pins', () => {
    const rec = recommendPoster({
      localHour: 7,
      todayDate: '2026-06-10',
      userInterests: ['discipline'],
      needsComeback: false,
      userPins: [
        {
          id: 'p1',
          pinUrl: 'https://www.pinterest.com/pin/99999999/',
          pinId: '99999999',
          title: 'Discipline',
          categorySlug: 'discipline',
          collectionName: 'My',
          isAvailable: true,
          createdAt: '2026-06-01T00:00:00Z',
        },
      ],
      favoritePosters: [],
      posterHistory: [],
      disableExternalEmbeds: true,
    });
    expect(rec.type).toBe('offline_card');
  });
});

describe('Smart Rule-Based Difficulty Adjustment & Timezone Midnight Boundaries', () => {
  it('suggests Easy Mode comeback after 2 missed days and bedtime review after 3 late wake-ups', () => {
    const h = makeHabit();
    const today = '2026-06-10';
    const wakeups: WakeupLog[] = [-1, -2, -3].map((d, i) => ({
      id: `w${i}`,
      userId: 'u1',
      wakeDate: shiftDateString(today, d),
      targetWakeTime: '06:00',
      actualCheckinAt: '2026-06-09T03:00:00Z',
      onTime: false,
      withinGrace: false,
      xpAwarded: 5,
    }));
    const suggestions = evaluateDifficultySuggestions([h], [], wakeups, today);
    expect(suggestions.some((s) => s.type === 'activate_comeback_mode')).toBe(true);
    expect(suggestions.some((s) => s.type === 'review_bedtime')).toBe(true);
  });

  it('handles UTC vs Asia/Kolkata midnight rollover accurately', () => {
    // 2026-06-10 19:00 UTC is 2026-06-11 00:30 IST (+05:30)
    const utcMoment = new Date('2026-06-10T19:00:00Z');
    expect(getLocalDateString(utcMoment, 'UTC')).toBe('2026-06-10');
    expect(getLocalDateString(utcMoment, 'Asia/Kolkata')).toBe('2026-06-11');
  });
});
