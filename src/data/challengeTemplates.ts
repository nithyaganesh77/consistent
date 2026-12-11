export interface ChallengePreset {
  id: string;
  name: string;
  durationDays: number;
  description: string;
  rewardXp: number;
  suggestedGoals: string[];
}

export const CHALLENGE_PRESETS: ChallengePreset[] = [
  {
    id: 'wakeup-7',
    name: '7-Day Wake-Up Challenge',
    durationDays: 7,
    description: 'Break snooze habits with 7 intentional mornings and sustainable sleep.',
    rewardXp: 50,
    suggestedGoals: ['Check in within grace window', 'Drink water within 10 mins of waking', 'No scrolling for the first 20 mins'],
  },
  {
    id: 'consistency-21',
    name: '21-Day Consistency Challenge',
    durationDays: 21,
    description: 'Conquer the 3-day drop-off and lock in your core 3 daily habits.',
    rewardXp: 80,
    suggestedGoals: ['Complete your 3 priority habits', 'Use Easy Mode instead of quitting on hard days'],
  },
  {
    id: 'discipline-30',
    name: '30-Day Discipline Challenge',
    durationDays: 30,
    description: 'One full month of daily action, focus sessions, and evening reflection.',
    rewardXp: 100,
    suggestedGoals: ['Daily top-3 missions', 'At least one 25-min focus block', 'Evening reflection check-in'],
  },
  {
    id: 'growth-60',
    name: '60-Day Personal Growth Challenge',
    durationDays: 60,
    description: 'Deepen a career skill, strengthen your body, and refine your routines.',
    rewardXp: 160,
    suggestedGoals: ['60 mins skill/study work', '30 mins movement', 'Read 10 pages'],
  },
  {
    id: 'transformation-90',
    name: '90-Day Transformation Challenge',
    durationDays: 90,
    description: 'A full season dedicated to becoming unrecognizable through quiet daily effort.',
    rewardXp: 240,
    suggestedGoals: ['Consistent morning routine', 'Weekly progress review', 'Zero missed twice'],
  },
  {
    id: 'year-365',
    name: '365-Day Consistency Challenge',
    durationDays: 365,
    description: 'The ultimate long-game commitment: show up across an entire year.',
    rewardXp: 500,
    suggestedGoals: ['Sustainable daily minimums', 'Planned rest days respected', 'Monthly Future-Me check-ins'],
  },
];
