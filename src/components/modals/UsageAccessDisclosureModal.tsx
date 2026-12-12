import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, ShieldCheck, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';

/**
 * Google Play Policy-compliant Prominent Disclosure modal displayed immediately BEFORE
 * redirecting the user to Android Usage Access settings (`PACKAGE_USAGE_STATS`).
 */
export function UsageAccessDisclosureModal({
  open,
  onConsent,
  onDecline,
}: {
  open: boolean;
  onConsent: () => void;
  onDecline: () => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
        >
          <motion.div
            initial={{ scale: 0.96, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 12 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="usage-disclosure-title"
            className="w-full max-w-lg rounded-3xl border border-emerald-500/35 bg-zinc-950 p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                </div>
                <div>
                  <h2 id="usage-disclosure-title" className="font-display text-lg font-bold">
                    Prominent Disclosure: Android Usage Access
                  </h2>
                  <p className="text-[11px] text-zinc-400">Optional permission • Strictly on-device &amp; private</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Decline and close"
                onClick={onDecline}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-zinc-200 leading-relaxed rounded-2xl bg-zinc-900/80 border border-white/10 p-4">
              <p>
                <strong>What DUO collects if you consent:</strong> App foreground usage duration and app-opening counts <em>strictly for the distracting or context-dependent apps you choose</em> using Android&rsquo;s official <code>UsageStatsManager</code> API.
              </p>
              <p>
                <strong>How this data is used:</strong> Used solely to display your personal Distraction Intelligence charts, detect interruptions during planned Focus Mode sessions, and train your private on-device AI discipline coach.
              </p>
              <p className="flex items-start gap-2 text-emerald-300">
                <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Zero Advertising &amp; Zero Friend Sharing:</strong> DUO never sells, rents, or shares your app usage or distraction data with advertisers, data brokers, or your DUO room friend. No keystrokes, messages, notifications, or screen contents are ever accessed.
                </span>
              </p>
              <p className="text-zinc-400">
                You may decline now or revoke Usage Access anytime in Android Settings without losing any habit tracking, character, focus timer, or Pinterest motivation features.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button size="sm" className="flex-1" onClick={onConsent}>
                <Smartphone className="h-3.5 w-3.5" /> I Consent — Open Android Usage Settings
              </Button>
              <Button size="sm" variant="secondary" onClick={onDecline}>
                Decline (Stay Without Tracking)
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
