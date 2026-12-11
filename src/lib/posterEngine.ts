import type {
  Habit,
  OfflinePosterCard,
  PinterestPinItem,
  PosterHistoryEntry,
} from '@/types/domain';
import { OFFLINE_POSTER_CARDS } from '@/data/posterCategories';

export interface RecommendedPoster {
  type: 'pin' | 'offline_card';
  id: string;
  categorySlug: string;
  contextReason: string;
  pin?: PinterestPinItem;
  offlineCard?: OfflinePosterCard;
}

export interface PosterRecommendationInput {
  localHour: number;
  todayDate: string;
  userInterests: string[];
  upcomingHabit?: Habit | null;
  needsComeback: boolean;
  isProcrastinating?: boolean;
  challengeCompleted?: boolean;
  userPins: PinterestPinItem[];
  favoritePosters: string[];
  posterHistory: PosterHistoryEntry[];
  disableExternalEmbeds: boolean;
  offsetIndex?: number; // allows cycling via "Next poster"
}

/**
 * Free rule-based motivational poster recommendation engine.
 * Prioritizes real user-saved Pinterest Pins (when enabled & available),
 * falls back smoothly to original locally rendered motivational cards,
 * and rotates daily while avoiding recently shown posters.
 */
export function recommendPoster(input: PosterRecommendationInput): RecommendedPoster {
  const {
    localHour,
    todayDate,
    userInterests,
    upcomingHabit,
    needsComeback,
    isProcrastinating,
    challengeCompleted,
    userPins,
    favoritePosters,
    posterHistory,
    disableExternalEmbeds,
    offsetIndex = 0,
  } = input;

  let targetCategories: string[];
  let contextReason: string;

  if (isProcrastinating) {
    targetCategories = ['stop-procrastinating', 'discipline', 'mental-toughness'];
    contextReason = 'Action boost for procrastination rescue';
  } else if (challengeCompleted) {
    targetCategories = ['success-mindset', 'self-improvement', 'future-self'];
    contextReason = 'Celebrating your challenge milestone';
  } else if (needsComeback) {
    targetCategories = ['comeback-motivation', 'never-give-up', 'consistency'];
    contextReason = 'Never Miss Twice — comeback fuel';
  } else if (upcomingHabit) {
    targetCategories = [upcomingHabit.posterCategory, 'discipline', 'deep-work'];
    contextReason = `Prep for upcoming mission: ${upcomingHabit.name}`;
  } else if (localHour >= 4 && localHour < 11) {
    targetCategories = ['wake-up-early', 'discipline', 'consistency'];
    contextReason = 'Morning ignition — win the first hour';
  } else if (localHour >= 11 && localHour < 17) {
    targetCategories = ['deep-work', 'study-motivation', 'coding-motivation', 'career-success'];
    contextReason = 'Midday focus & deep work momentum';
  } else if (localHour >= 17 && localHour < 21) {
    targetCategories = ['gym-fitness', 'consistency', 'mental-toughness'];
    contextReason = 'Evening finish — close the day strong';
  } else {
    targetCategories = ['future-self', 'stoic-philosophy', 'dream-lifestyle'];
    contextReason = 'Night reflection & future-self vision';
  }

  // Blend in user's preferred categories
  const preferredPool = Array.from(new Set([...targetCategories, ...userInterests]));

  // Recently displayed poster IDs in last 5 days
  const recentIds = new Set(
    posterHistory
      .filter((h) => h.displayedOn !== todayDate)
      .slice(-10)
      .map((h) => `${h.posterType}:${h.posterRefId}`)
  );

  // Build candidate list: user-saved available Pinterest Pins first (unless embeds disabled), then original cards
  const pinCandidates: RecommendedPoster[] = [];
  const offlineCandidates: RecommendedPoster[] = [];

  if (!disableExternalEmbeds) {
    // Deduplicate by pinId and canonical pinUrl so daily rotation never shows duplicates
    const seenKeys = new Set<string>();
    const validPins = userPins.filter((p) => {
      if (!p.isAvailable) return false;
      const key = p.pinId || p.pinUrl;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });
    const rankedPins = [...validPins].sort((a, b) => {
      const scoreA =
        (targetCategories.includes(a.categorySlug) ? 4 : preferredPool.includes(a.categorySlug) ? 2 : 0) +
        (favoritePosters.includes(`pin:${a.id}`) ? 1 : 0) -
        (recentIds.has(`pin:${a.id}`) ? 6 : 0);
      const scoreB =
        (targetCategories.includes(b.categorySlug) ? 4 : preferredPool.includes(b.categorySlug) ? 2 : 0) +
        (favoritePosters.includes(`pin:${b.id}`) ? 1 : 0) -
        (recentIds.has(`pin:${b.id}`) ? 6 : 0);
      return scoreB - scoreA;
    });

    for (const pin of rankedPins) {
      pinCandidates.push({
        type: 'pin',
        id: pin.id,
        categorySlug: pin.categorySlug,
        contextReason,
        pin,
      });
    }
  }

  const rankedOffline = [...OFFLINE_POSTER_CARDS].sort((a, b) => {
    const scoreA =
      (targetCategories.includes(a.categorySlug) ? 4 : preferredPool.includes(a.categorySlug) ? 2 : 0) +
      (favoritePosters.includes(`offline_card:${a.id}`) ? 1 : 0) -
      (recentIds.has(`offline_card:${a.id}`) ? 6 : 0);
    const scoreB =
      (targetCategories.includes(b.categorySlug) ? 4 : preferredPool.includes(b.categorySlug) ? 2 : 0) +
      (favoritePosters.includes(`offline_card:${b.id}`) ? 1 : 0) -
      (recentIds.has(`offline_card:${b.id}`) ? 6 : 0);
    return scoreB - scoreA;
  });

  for (const card of rankedOffline) {
    offlineCandidates.push({
      type: 'offline_card',
      id: card.id,
      categorySlug: card.categorySlug,
      contextReason,
      offlineCard: card,
    });
  }

  // Deterministic daily rotation seed so Poster of the Day rotates automatically each day
  const dateHash = todayDate.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  // When user has individually saved Pinterest Pins (and embeds are enabled),
  // rotate strictly across non-recent saved Pins first before mixing in offline fallback cards.
  if (pinCandidates.length > 0 && offsetIndex < pinCandidates.length) {
    const nonRecentPins = pinCandidates.filter((p) => !recentIds.has(`pin:${p.id}`));
    const activePinPool = nonRecentPins.length > 0 ? nonRecentPins : pinCandidates;
    const idx = (dateHash + offsetIndex) % activePinPool.length;
    return activePinPool[idx];
  }

  const candidates = [...pinCandidates, ...offlineCandidates];
  const topSlice = candidates.slice(0, Math.min(8, candidates.length));
  const idx = (dateHash + offsetIndex) % topSlice.length;
  return topSlice[idx] ?? candidates[0];
}
