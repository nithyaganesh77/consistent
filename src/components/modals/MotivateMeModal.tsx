import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Flame, Volume2, VolumeX, X, Target, Sparkles } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { OFFLINE_POSTER_CARDS } from '@/data/posterCategories';
import { OfflinePosterVisual, PinterestEmbed } from '@/components/pinterest/PinterestEmbed';
import { Button } from '@/components/ui/Primitives';
import { ambientAudio } from '@/lib/ambientAudio';

const MOTIVATION_STYLES = [
  { id: 'all', label: 'All Styles' },
  { id: 'strong-discipline', label: 'Strong Discipline' },
  { id: 'calm-encouragement', label: 'Calm Encouragement' },
  { id: 'career-ambition', label: 'Career Ambition' },
  { id: 'fitness-transformation', label: 'Fitness' },
  { id: 'stoic-philosophy', label: 'Stoic Philosophy' },
  { id: 'financial-success', label: 'Financial Success' },
  { id: 'personal-growth', label: 'Personal Growth' },
] as const;

export function MotivateMeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { workspace, isOnline, setActiveTab } = useApp();
  const [selectedStyle, setSelectedStyle] = useState<string>('all');
  const [index, setIndex] = useState(0);
  const [audioOn, setAudioOn] = useState(false);

  useEffect(() => {
    return () => {
      ambientAudio.stop();
    };
  }, []);

  const handleClose = () => {
    if (audioOn) {
      ambientAudio.stop();
      setAudioOn(false);
    }
    onClose();
  };

  const deck = useMemo(() => {
    const items: Array<
      | { kind: 'pin'; id: string; url: string; title: string }
      | { kind: 'board'; id: string; url: string; title: string }
      | { kind: 'offline_card'; id: string; card: (typeof OFFLINE_POSTER_CARDS)[number] }
      | { kind: 'why'; id: string; headline: string; body: string }
      | { kind: 'vision'; id: string; title: string; caption: string; image?: string }
    > = [];

    if (workspace?.profile.disciplineWhy) {
      items.push({
        kind: 'why',
        id: 'my-why',
        headline: 'REMEMBER WHY YOU STARTED',
        body: workspace.profile.disciplineWhy,
      });
    }

    if (!workspace?.settings.disableExternalEmbeds) {
      for (const pin of (workspace?.pinterestPins ?? []).filter((p) => p.isAvailable).slice(0, 6)) {
        items.push({ kind: 'pin', id: pin.id, url: pin.pinUrl, title: pin.title || 'Saved Pinterest Poster' });
      }
      for (const board of (workspace?.pinterestBoards ?? []).slice(0, 3)) {
        items.push({ kind: 'board', id: board.id, url: board.boardUrl, title: board.title });
      }
    }

    for (const v of (workspace?.visionBoardItems ?? []).slice(0, 4)) {
      items.push({ kind: 'vision', id: v.id, title: v.title, caption: v.caption, image: v.mediaDataUrl });
    }

    const cards =
      selectedStyle === 'all'
        ? OFFLINE_POSTER_CARDS
        : OFFLINE_POSTER_CARDS.filter((c) => c.styleTag === selectedStyle);
    for (const c of cards) {
      items.push({ kind: 'offline_card', id: c.id, card: c });
    }
    return items;
  }, [workspace, selectedStyle]);

  if (!open) return null;

  const safeIdx = index % Math.max(1, deck.length);
  const current = deck[safeIdx];

  const toggleAudio = () => {
    if (audioOn) {
      ambientAudio.stop();
      setAudioOn(false);
    } else {
      ambientAudio.start('zen', 0.12);
      setAudioOn(true);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-[#050507]/98 backdrop-blur-2xl flex flex-col justify-between p-4 sm:p-8 overflow-y-auto">
      {/* Top Bar */}
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Flame className="h-5 w-5 text-emerald-400" />
          <span className="font-display font-bold tracking-wide text-sm uppercase text-zinc-200">
            MOTIVATE ME • Action Mode
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={toggleAudio} aria-label="Toggle calm ambient audio">
            {audioOn ? <Volume2 className="h-4 w-4 text-emerald-400" /> : <VolumeX className="h-4 w-4" />}
            {audioOn ? 'Audio On' : 'Sound Off'}
          </Button>
          <Button variant="ghost" size="icon" onClick={handleClose} aria-label="Close motivation screen">
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* Style Filter Chips */}
      <div className="max-w-3xl w-full mx-auto flex gap-1.5 overflow-x-auto py-3">
        {MOTIVATION_STYLES.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => {
              setSelectedStyle(st.id);
              setIndex(0);
            }}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs border transition-all cursor-pointer ${
              selectedStyle === st.id
                ? 'bg-emerald-500 text-zinc-950 border-emerald-400 font-semibold'
                : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Main Cinematic Slide */}
      <div className="max-w-3xl w-full mx-auto my-auto py-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={current?.id ?? 'empty'}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ duration: 0.25 }}
          >
            {current?.kind === 'offline_card' && (
              <OfflinePosterVisual card={current.card} contextReason="Take one real step next" />
            )}

            {current?.kind === 'pin' && (
              <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
                <PinterestEmbed
                  type="pin"
                  url={current.url}
                  title={current.title}
                  disableExternalEmbeds={workspace?.settings.disableExternalEmbeds}
                  isOnline={isOnline}
                  fallbackCard={OFFLINE_POSTER_CARDS[0]}
                />
              </div>
            )}

            {current?.kind === 'board' && (
              <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
                <PinterestEmbed
                  type="board"
                  url={current.url}
                  title={current.title}
                  boardWidth={740}
                  boardHeight={400}
                  disableExternalEmbeds={workspace?.settings.disableExternalEmbeds}
                  isOnline={isOnline}
                  fallbackCard={OFFLINE_POSTER_CARDS[0]}
                />
              </div>
            )}

            {current?.kind === 'why' && (
              <div className="rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950 via-zinc-950 to-purple-950 p-8 sm:p-10 space-y-4">
                <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-emerald-400 font-semibold">
                  <Sparkles className="h-3.5 w-3.5" /> Your Personal Why
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold font-display text-white">{current.headline}</h2>
                <p className="text-lg sm:text-xl text-zinc-200 leading-relaxed">“{current.body}”</p>
                {workspace?.profile.biggestGoal && (
                  <p className="text-sm text-purple-300 pt-2 border-t border-white/10">
                    Biggest Goal: {workspace.profile.biggestGoal}
                  </p>
                )}
              </div>
            )}

            {current?.kind === 'vision' && (
              <div className="rounded-3xl border border-purple-500/35 bg-zinc-900/80 overflow-hidden">
                {current.image && (
                  <img src={current.image} alt={current.title} className="w-full max-h-72 object-cover" />
                )}
                <div className="p-6 space-y-2">
                  <span className="text-xs uppercase tracking-wider text-purple-400 font-semibold">Vision Board</span>
                  <h3 className="text-2xl font-bold font-display text-white">{current.title}</h3>
                  <p className="text-sm text-zinc-300">{current.caption}</p>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Swipe / Arrow controls */}
        <div className="flex items-center justify-between mt-4">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIndex((i) => (i - 1 + deck.length) % deck.length)}
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>
          <span className="text-xs text-zinc-400">
            {safeIdx + 1} / {deck.length}
          </span>
          <Button variant="secondary" size="sm" onClick={() => setIndex((i) => (i + 1) % deck.length)}>
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Action-First Exit CTA */}
      <div className="max-w-3xl w-full mx-auto pt-3 space-y-2 text-center">
        <Button
          size="lg"
          className="w-full sm:w-auto sm:min-w-[280px]"
          onClick={() => {
            ambientAudio.stop();
            setAudioOn(false);
            onClose();
            setActiveTab('missions');
          }}
        >
          <Target className="h-5 w-5" /> Start My Mission
        </Button>
        <p className="text-[11px] text-zinc-500">
          Motivation sparks action — close this screen and complete just 5 minutes right now.
        </p>
      </div>
    </div>
  );
}
