import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Home,
  Target,
  Brain,
  BarChart3,
  Flame,
  User,
  WifiOff,
  Sparkles,
  Trophy,
  X,
  Zap,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import type { NavTab } from '@/types/domain';
import { Button } from '@/components/ui/Primitives';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'missions', label: 'Missions', icon: Target },
  { id: 'ai', label: 'AI Insights', icon: Brain },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'motivation', label: 'Motivation', icon: Flame },
  { id: 'profile', label: 'Profile', icon: User },
];

export function AppShell({
  children,
  onOpenMotivateMe,
  onOpenRescue,
}: {
  children: React.ReactNode;
  onOpenMotivateMe: () => void;
  onOpenRescue: () => void;
}) {
  const {
    activeTab,
    setActiveTab,
    isOnline,
    pendingSyncCount,
    workspace,
    toasts,
    dismissToast,
    celebrationModal,
    closeCelebrationModal,
  } = useApp();

  return (
    <div className="min-h-dvh flex flex-col md:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 shrink-0 border-r border-white/10 bg-[#0c0c10] light:bg-white p-5 justify-between sticky top-0 h-dvh">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-500/25 to-purple-500/25 border border-white/15 flex items-center justify-center">
              <Sparkles className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="font-display font-bold text-base tracking-tight">DUO — Rise Together</div>
              <div className="text-[11px] text-zinc-400">Private Discipline Game</div>
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    active ? 'text-emerald-300' : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktopNavPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-xl bg-emerald-500/15 border border-emerald-500/30"
                    />
                  )}
                  <Icon className="relative z-10 h-4.5 w-4.5" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Prominent Action Triggers */}
          <div className="space-y-2 pt-3 border-t border-white/10">
            <Button variant="purple" className="w-full" onClick={onOpenMotivateMe}>
              <Flame className="h-4 w-4" /> MOTIVATE ME
            </Button>
            <Button variant="secondary" size="sm" className="w-full text-xs" onClick={onOpenRescue}>
              <Zap className="h-3.5 w-3.5 text-amber-400" /> I don’t feel like doing it
            </Button>
          </div>
        </div>

        {/* Bottom Status Card */}
        <div className="rounded-xl border border-white/10 bg-zinc-900/60 p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Level {workspace?.character.level ?? 1}</span>
            <span className="text-amber-400 font-semibold">{workspace?.character.coins ?? 0} Coins</span>
          </div>
          <div className="text-[11px] text-emerald-400 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Private &amp; Zero-Surveillance
          </div>
        </div>
      </aside>

      {/* Main Scrollable Content */}
      <main className="flex-1 min-w-0 pb-28 md:pb-8">
        {/* Offline / Sync / Easy Mode Status Banner */}
        {(!isOnline || pendingSyncCount > 0 || workspace?.profile.easyModeActive) && (
          <div className="sticky top-0 z-30 border-b border-white/10 bg-zinc-950/90 backdrop-blur-md px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              {!isOnline && (
                <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                  <WifiOff className="h-3.5 w-3.5" /> Offline Mode — completions queued safely
                </span>
              )}
              {pendingSyncCount > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <RefreshCw className="h-3 w-3 animate-spin" /> {pendingSyncCount} pending sync
                </span>
              )}
              {workspace?.profile.easyModeActive && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/20 border border-purple-500/35 px-2.5 py-0.5 text-purple-200 font-medium">
                  <Zap className="h-3 w-3" /> Emergency Easy Mode Active (Minimum versions shown)
                </span>
              )}
            </div>
          </div>
        )}

        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6">{children}</div>
      </main>

      {/* Mobile Floating Bottom Dock */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-2.5 inset-x-2.5 z-40 rounded-2xl border border-white/12 bg-[#0d0d12]/92 light:bg-white/95 backdrop-blur-2xl shadow-2xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6 h-15 max-w-lg mx-auto px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer touch-manipulation ${
                  active ? 'text-emerald-300' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobileNavPill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-x-1 inset-y-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/25"
                  />
                )}
                <Icon className={`relative z-10 h-4.5 w-4.5 ${active ? 'scale-110 transition-transform' : ''}`} />
                <span className="relative z-10 truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Floating Toasts */}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96 }}
              className={`pointer-events-auto rounded-2xl border p-3.5 shadow-2xl backdrop-blur-xl flex items-start justify-between gap-3 ${
                t.tone === 'purple'
                  ? 'bg-purple-950/90 border-purple-500/40 text-purple-100'
                  : t.tone === 'amber'
                    ? 'bg-amber-950/90 border-amber-500/40 text-amber-100'
                    : t.tone === 'rose'
                      ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                      : 'bg-zinc-900/95 border-emerald-500/40 text-zinc-100'
              }`}
            >
              <div className="text-xs">
                <div className="font-semibold text-sm">{t.title}</div>
                {t.description && <div className="text-zinc-300 mt-0.5">{t.description}</div>}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Level-Up / Achievement / Comeback Celebration Modal */}
      <AnimatePresence>
        {celebrationModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-sm rounded-3xl border border-emerald-500/40 bg-gradient-to-b from-zinc-900 to-zinc-950 p-6 text-center space-y-4 shadow-2xl neon-emerald-glow"
            >
              <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-emerald-500/25 to-purple-500/25 border border-emerald-400/40 flex items-center justify-center">
                <Trophy className="h-8 w-8 text-emerald-400" />
              </div>
              <div className="space-y-1">
                <h3 className="text-2xl font-bold font-display text-white">{celebrationModal.title}</h3>
                <p className="text-sm text-zinc-300">{celebrationModal.subtitle}</p>
              </div>
              {celebrationModal.rewardText && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-300">
                  {celebrationModal.rewardText}
                </div>
              )}
              <Button className="w-full" onClick={closeCelebrationModal}>
                Keep Rising!
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
