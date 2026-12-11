import type { EvolutionStage } from '@/types/domain';

export const XP_REWARDS = {
  NORMAL_HABIT: 10,
  IMPORTANT_HABIT: 20,
  ONTIME_WAKEUP: 20,
  MINIMUM_HABIT: 5,
  FOCUS_SESSION: 15,
  ALL_DAILY_COMPLETED: 30,
  COMEBACK: 20,
  WEEKLY_GOAL: 50,
  MONTHLY_CHALLENGE: 100,
} as const;

export const COIN_REWARDS = {
  NORMAL_HABIT: 5,
  IMPORTANT_HABIT: 10,
  ONTIME_WAKEUP: 12,
  MINIMUM_HABIT: 3,
  FOCUS_SESSION: 8,
  ALL_DAILY_COMPLETED: 20,
  COMEBACK: 15,
} as const;

export function xpNeededForLevel(level: number): number {
  if (level <= 1) return 100;
  return Math.floor(100 * Math.pow(1.12, level - 1));
}

export function getEvolutionStage(level: number): EvolutionStage {
  if (level <= 5) return 'Beginner';
  if (level <= 10) return 'Rising Explorer';
  if (level <= 20) return 'Warrior';
  if (level <= 35) return 'Discipline Master';
  if (level <= 50) return 'Elite Warrior';
  if (level <= 75) return 'Legendary Hero';
  return 'Ascended Champion';
}

export function computeLevelProgress(totalXp: number): {
  level: number;
  evolutionStage: EvolutionStage;
  currentLevelXp: number;
  xpForNextLevel: number;
  progressPercent: number;
  nextEvolutionStage: { stage: EvolutionStage; unlockLevel: number } | null;
} {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let needed = xpNeededForLevel(level);

  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = xpNeededForLevel(level);
  }

  const evolutionStage = getEvolutionStage(level);
  const progressPercent = Math.min(100, Math.round((remaining / needed) * 100));

  const stages: Array<{ stage: EvolutionStage; unlockLevel: number }> = [
    { stage: 'Rising Explorer', unlockLevel: 6 },
    { stage: 'Warrior', unlockLevel: 11 },
    { stage: 'Discipline Master', unlockLevel: 21 },
    { stage: 'Elite Warrior', unlockLevel: 36 },
    { stage: 'Legendary Hero', unlockLevel: 51 },
    { stage: 'Ascended Champion', unlockLevel: 76 },
  ];
  const nextEvolutionStage = stages.find((s) => s.unlockLevel > level) ?? null;

  return {
    level,
    evolutionStage,
    currentLevelXp: remaining,
    xpForNextLevel: needed,
    progressPercent,
    nextEvolutionStage,
  };
}
