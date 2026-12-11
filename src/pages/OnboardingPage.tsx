import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Sparkles, Users, ShieldCheck, Clock, Compass } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Button, Card, Input, Textarea, Badge } from '@/components/ui/Primitives';
import { CharacterRenderer, CHARACTER_STYLES } from '@/components/character/CharacterRenderer';
import { HABIT_TEMPLATES } from '@/data/habitTemplates';
import { POSTER_CATEGORIES } from '@/data/posterCategories';
import { COMMON_TIMEZONES, DEFAULT_TIMEZONE } from '@/lib/timezone';
import type { CharacterStyle } from '@/types/domain';

const STRUGGLE_OPTIONS = [
  'Waking up early',
  'Studying consistently',
  'Exercising regularly',
  'Phone & social media scrolling',
  'Stopping after 2–3 days',
  'Sleeping on time',
];

const DISTRACTION_OPTIONS = [
  'Instagram / Reels / Shorts',
  'YouTube rabbit holes',
  'Late-night gaming',
  'Overthinking & perfectionism',
  'Low morning energy',
  'Notifications & chats',
];

export function OnboardingPage() {
  const { workspace, completeOnboarding, createDuoRoom, joinDuoRoom, pushToast } = useApp();
  const [step, setStep] = useState(0);

  // 10 behavioral questions (all optional questions skippable)
  const [displayName, setDisplayName] = useState(workspace?.profile.displayName || '');
  const [disciplineWhy, setDisciplineWhy] = useState('');
  const [biggestGoal, setBiggestGoal] = useState('');
  const [struggleHabits, setStruggleHabits] = useState<string[]>(['Stopping after 2–3 days']);
  const [currentWakeTime, setCurrentWakeTime] = useState('08:00');
  const [targetWakeTime, setTargetWakeTime] = useState('06:00');
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [distractions, setDistractions] = useState<string[]>([]);
  const [dreamLife, setDreamLife] = useState('');
  const [selectedHabitIds, setSelectedHabitIds] = useState<string[]>(['wake-up-early', 'study', 'exercise']);
  const [posterInterests, setPosterInterests] = useState<string[]>(['discipline', 'consistency', 'wake-up-early', 'comeback-motivation']);

  // Character & DUO Room
  const [characterName, setCharacterName] = useState(workspace?.profile.displayName || 'Kairo');
  const [characterStyle, setCharacterStyle] = useState<CharacterStyle>('cyberpunk_hero');
  const [roomAction, setRoomAction] = useState<'solo' | 'create' | 'join'>('solo');
  const [roomName, setRoomName] = useState('Rise Together Sanctuary');
  const [inviteCode, setInviteCode] = useState('');
  const [roomError, setRoomError] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleItem = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  async function finishSetup() {
    setSaving(true);
    setRoomError('');
    try {
      if (roomAction === 'create') {
        const room = await createDuoRoom(roomName);
        pushToast('DUO Room Created!', `Invite Code: ${room.inviteCode} (valid 24h)`);
      } else if (roomAction === 'join') {
        if (!inviteCode.trim()) {
          setRoomError('Enter the 8-character invite code or choose Solo Mode.');
          setSaving(false);
          return;
        }
        await joinDuoRoom(inviteCode);
        pushToast('Joined DUO Room!', 'Your friend’s character will appear beside yours — with zero surveillance.');
      }

      const chosenTemplates = HABIT_TEMPLATES.filter((t) => selectedHabitIds.includes(t.id));
      await completeOnboarding({
        profilePatch: {
          displayName: displayName.trim() || 'Warrior',
          disciplineWhy,
          biggestGoal,
          struggleHabits,
          currentWakeTime,
          targetWakeTime,
          timezone,
          distractions,
          dreamLife,
          posterInterests: posterInterests.length > 0 ? posterInterests : ['discipline', 'consistency'],
        },
        characterName: characterName.trim() || displayName.trim() || 'Kairo',
        characterStyle,
        initialHabits: chosenTemplates.map((t, idx) => ({
          name: t.name,
          icon: t.icon,
          color: t.color,
          description: t.description,
          habitType: t.habitType,
          targetValue: t.targetValue,
          targetUnit: t.targetUnit,
          difficulty: t.difficulty,
          xpReward: t.xpReward,
          personalReason: disciplineWhy || 'Building daily self-trust',
          posterCategory: t.posterCategory,
          minimumVersion: t.minimumVersion,
          isPriority: idx < 3,
          frequencyType: 'daily',
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          weeklyTargetCount: 7,
          targetTime: t.id === 'wake-up-early' ? targetWakeTime : t.defaultTime,
          reminderTime: t.id === 'wake-up-early' ? targetWakeTime : t.defaultTime,
          routineSlot: t.routineSlot,
          plannedRestDays: [],
        })),
      });
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Could not complete room setup.');
    } finally {
      setSaving(false);
    }
  }

  const totalSteps = 5;

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.14),_transparent_50%),#09090b]">
      <div className="w-full max-w-2xl space-y-5">
        {/* Progress bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="font-semibold text-emerald-400 uppercase tracking-wider">
              Setup • Step {step + 1} of {totalSteps}
            </span>
            <button
              type="button"
              onClick={() => void finishSetup()}
              className="text-zinc-400 hover:text-white underline cursor-pointer"
            >
              Skip optional questions
            </button>
          </div>
          <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-purple-500 transition-all duration-300"
              style={{ width: `${((step + 1) / totalSteps) * 100}%` }}
            />
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.2 }}
          >
            <Card className="space-y-5 p-5 sm:p-7">
              {step === 0 && (
                <div className="space-y-4">
                  <Badge tone="emerald"><Compass className="h-3 w-3" /> Your Why & Vision</Badge>
                  <h2 className="text-2xl font-bold font-display">Let’s build a system that actually sticks.</h2>
                  <p className="text-sm text-zinc-400">
                    Your answers stay 100% private and power your morning motivation, Procrastination Rescue, and Future Me reminders.
                  </p>
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-zinc-300">1. What is your name?</label>
                      <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your first name" className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-300">2. Why do you want to become disciplined? (Optional)</label>
                      <Textarea
                        rows={2}
                        value={disciplineWhy}
                        onChange={(e) => setDisciplineWhy(e.target.value)}
                        placeholder="e.g. I’m tired of quitting on day 3. I want to keep promises to myself and build a career I’m proud of."
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-300">3. What is your biggest goal right now? (Optional)</label>
                      <Input
                        value={biggestGoal}
                        onChange={(e) => setBiggestGoal(e.target.value)}
                        placeholder="e.g. Crack my dream tech role / Get fit / Master Python"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-300">4. What does your dream life look like? (Optional)</label>
                      <Textarea
                        rows={2}
                        value={dreamLife}
                        onChange={(e) => setDreamLife(e.target.value)}
                        placeholder="Peaceful mornings, deep focus, strong body, financial independence..."
                        className="mt-1"
                      />
                    </div>
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-4">
                  <Badge tone="amber"><Clock className="h-3 w-3" /> Sleep & Obstacles</Badge>
                  <h2 className="text-2xl font-bold font-display">Understand your friction points.</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-medium text-zinc-300">Normally wake up</label>
                      <Input type="time" value={currentWakeTime} onChange={(e) => setCurrentWakeTime(e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-300">Target wake-up</label>
                      <Input type="time" value={targetWakeTime} onChange={(e) => setTargetWakeTime(e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-300">Timezone</label>
                      <select
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className="mt-1 w-full h-11 rounded-xl bg-zinc-900 border border-white/10 px-3 text-sm text-zinc-100"
                      >
                        {COMMON_TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>{tz}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-zinc-300">What habits do you struggle with?</label>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {STRUGGLE_OPTIONS.map((opt) => {
                        const active = struggleHabits.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleItem(struggleHabits, opt, setStruggleHabits)}
                            className={`px-3 py-1.5 rounded-full text-xs border transition-all cursor-pointer ${
                              active ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200' : 'bg-zinc-900/70 border-white/10 text-zinc-400'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-zinc-300">What distractions prevent your progress?</label>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {DISTRACTION_OPTIONS.map((opt) => {
                        const active = distractions.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleItem(distractions, opt, setDistractions)}
                            className={`px-3 py-1.5 rounded-full text-xs border transition-all cursor-pointer ${
                              active ? 'bg-purple-500/20 border-purple-400 text-purple-200' : 'bg-zinc-900/70 border-white/10 text-zinc-400'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <Badge tone="emerald"><Sparkles className="h-3 w-3" /> Recommended: Start with 3 Priority Habits</Badge>
                  <h2 className="text-2xl font-bold font-display">Choose your core daily missions.</h2>
                  <p className="text-xs text-zinc-400">
                    Starting with 3 habits beats getting overwhelmed by 15. Every habit includes a 5-minute Easy Mode minimum!
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[320px] overflow-y-auto pr-1">
                    {HABIT_TEMPLATES.map((t) => {
                      const active = selectedHabitIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleItem(selectedHabitIds, t.id, setSelectedHabitIds)}
                          className={`text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-2 cursor-pointer ${
                            active
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                              : 'bg-zinc-900/60 border-white/10 text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-sm">{t.name}</div>
                            <div className="text-[11px] text-zinc-400 mt-0.5">
                              {t.targetValue} {t.targetUnit} • Easy: {t.minimumVersion}
                            </div>
                          </div>
                          {active && <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-xs text-zinc-400">
                    Selected: <strong className="text-emerald-400">{selectedHabitIds.length}</strong> habits
                    {selectedHabitIds.length > 4 && (
                      <span className="text-amber-400 ml-2">Tip: 3 priority habits gives the highest consistency!</span>
                    )}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <Badge tone="purple"><Sparkles className="h-3 w-3" /> Posters & Character</Badge>
                  <h2 className="text-2xl font-bold font-display">Forge your hero & poster style.</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div className="flex flex-col items-center gap-3">
                      <CharacterRenderer
                        name={characterName || 'Kairo'}
                        style={characterStyle}
                        customization={{
                          primaryColor: '#10b981',
                          accentColor: '#a855f7',
                          hairstyle: 'spiky',
                          outfit: 'starter-cloak',
                          armor: 'none',
                          helmet: 'none',
                          accessory: 'none',
                          background: 'cyber-grid',
                          energyEffect: 'emerald-aura',
                          pose: 'confident',
                        }}
                        level={1}
                        evolutionStage="Beginner"
                        size="md"
                      />
                      <Input
                        value={characterName}
                        onChange={(e) => setCharacterName(e.target.value)}
                        placeholder="Character Name"
                        className="text-center"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-zinc-300">Character Style</label>
                      <div className="grid grid-cols-1 gap-1.5 max-h-[210px] overflow-y-auto pr-1">
                        {CHARACTER_STYLES.map((cs) => (
                          <button
                            key={cs.id}
                            type="button"
                            onClick={() => setCharacterStyle(cs.id)}
                            className={`text-left px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                              characterStyle === cs.id
                                ? 'bg-purple-500/20 border-purple-400 text-white'
                                : 'bg-zinc-900/70 border-white/10 text-zinc-400'
                            }`}
                          >
                            <span className="font-semibold">{cs.label}</span> — {cs.vibe}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-zinc-300">What motivational posters inspire you?</label>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {POSTER_CATEGORIES.slice(0, 12).map((cat) => {
                        const active = posterInterests.includes(cat.slug);
                        return (
                          <button
                            key={cat.slug}
                            type="button"
                            onClick={() => toggleItem(posterInterests, cat.slug, setPosterInterests)}
                            className={`px-2.5 py-1 rounded-full text-[11px] border transition-all cursor-pointer ${
                              active ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200' : 'bg-zinc-900 border-white/10 text-zinc-400'
                            }`}
                          >
                            {cat.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <Badge tone="emerald"><Users className="h-3 w-3" /> Private DUO Room or Solo Mode</Badge>
                  <h2 className="text-2xl font-bold font-display">Rise together — without surveillance.</h2>
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 text-xs text-emerald-200 flex items-start gap-2.5">
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                    <span>
                      <strong>Privacy Promise:</strong> Your habits, wake-up times, journals, and logs stay strictly private.
                      A DUO room shows only your chosen character name and appearance by default.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      { id: 'solo', label: 'Start Solo', desc: 'Join or create a room anytime later' },
                      { id: 'create', label: 'Create DUO Room', desc: 'Get a private 24h invite code for 1 friend' },
                      { id: 'join', label: 'Join with Code', desc: 'Enter your friend’s invite code' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRoomAction(opt.id as 'solo' | 'create' | 'join')}
                        className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                          roomAction === opt.id
                            ? 'bg-emerald-500/15 border-emerald-400 text-white'
                            : 'bg-zinc-900/60 border-white/10 text-zinc-300'
                        }`}
                      >
                        <div className="font-semibold text-sm">{opt.label}</div>
                        <div className="text-[11px] text-zinc-400 mt-1">{opt.desc}</div>
                      </button>
                    ))}
                  </div>

                  {roomAction === 'create' && (
                    <div>
                      <label className="text-xs font-medium text-zinc-300">Room Name</label>
                      <Input value={roomName} onChange={(e) => setRoomName(e.target.value)} className="mt-1" />
                    </div>
                  )}

                  {roomAction === 'join' && (
                    <div>
                      <label className="text-xs font-medium text-zinc-300">8-Character Invitation Code</label>
                      <Input
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        placeholder="e.g. A7F39C2E"
                        className="mt-1 uppercase tracking-widest font-mono"
                      />
                    </div>
                  )}

                  {roomError && <p className="text-xs text-rose-400">{roomError}</p>}
                </div>
              )}

              {/* Footer controls */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={step === 0}
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>

                {step < totalSteps - 1 ? (
                  <Button type="button" onClick={() => setStep((s) => s + 1)}>
                    Continue <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="button" onClick={() => void finishSetup()} disabled={saving}>
                    {saving ? 'Launching...' : 'Launch My Dashboard'} <Sparkles className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </Card>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
