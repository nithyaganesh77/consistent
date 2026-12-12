import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Crown, RefreshCw, ShieldCheck, Smartphone, Sparkles, X } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Badge, Button, Card } from '@/components/ui/Primitives';
import {
  DUO_PRO_PLANS,
  openGooglePlaySubscriptionSettings,
  type DuoproPlanOption,
} from '@/lib/billing';
import { isNativeAndroid } from '@/lib/nativeAndroid';

export function UpgradeProModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isPro, entitlement, purchaseProPlan, restoreProPurchases, pushToast } = useApp();
  const [busyCycle, setBusyCycle] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const isAndroid = isNativeAndroid();

  const handleBuy = async (plan: DuoproPlanOption) => {
    setBusyCycle(plan.cycle);
    try {
      const res = await purchaseProPlan(plan);
      pushToast(res.ok ? 'Purchase Verified' : 'Purchase Notice', res.message, res.ok ? 'emerald' : 'amber');
      if (res.ok) onClose();
    } finally {
      setBusyCycle(null);
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const res = await restoreProPurchases();
      pushToast(res.ok ? 'Entitlement Synced' : 'Restore Notice', res.message, res.ok ? 'emerald' : 'amber');
      if (res.ok && res.entitlement?.planTier === 'pro') onClose();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto"
        >
          <motion.div
            initial={{ scale: 0.96, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 12 }}
            className="w-full max-w-2xl rounded-3xl border border-white/15 bg-zinc-950 p-5 sm:p-6 shadow-2xl space-y-5 my-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Crown className="h-5 w-5 text-amber-400" />
                  <h2 className="font-display text-xl font-bold">DUO Free vs DUO Pro</h2>
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Server-verified Google Play billing. Core habits, Pinterest Motivation Board, characters & DUO rooms stay 100% free.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close upgrade dialog"
                onClick={onClose}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isPro && (
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center justify-between flex-wrap gap-2">
                <span>
                  <strong>DUO Pro Active</strong> ({entitlement.billingCycle} • {entitlement.status})
                  {entitlement.currentPeriodEnd ? ` • Valid until ${entitlement.currentPeriodEnd.slice(0, 10)}` : ''}
                </span>
                <Button size="sm" variant="secondary" onClick={() => void openGooglePlaySubscriptionSettings()}>
                  Manage in Google Play
                </Button>
              </div>
            )}

            {/* Free vs Pro Comparison */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <Card className="p-4 space-y-2 border-white/10 bg-zinc-900/60">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-sm">DUO Free</span>
                  <Badge tone="default">₹0 Forever</Badge>
                </div>
                <ul className="space-y-1.5 text-zinc-300">
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-400" /> Up to 5 active habits & routines</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-400" /> Official Pinterest Motivation Board</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-400" /> Animated Characters, XP, Coins & DUO Room</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-400" /> Wake-Up Challenge, Focus Timer & Comeback</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-400" /> Basic AI Insights & 50 MB private media vault</li>
                </ul>
              </Card>

              <Card className="p-4 space-y-2 border-purple-500/40 bg-gradient-to-br from-purple-950/35 to-emerald-950/20">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-sm flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-purple-300" /> DUO Pro
                  </span>
                  <Badge tone="purple">Everything in Free +</Badge>
                </div>
                <ul className="space-y-1.5 text-zinc-200">
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-purple-300" /> Unlimited active habits & challenges</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-purple-300" /> 500 MB private media vault storage</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-purple-300" /> Full RL Coach checkpoints & model rollback</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-purple-300" /> 90-day distraction history & weekly analytics</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-purple-300" /> Optional encrypted AI & RL cloud sync</li>
                </ul>
              </Card>
            </div>

            {/* Pricing Options */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {DUO_PRO_PLANS.map((plan) => (
                <Card
                  key={plan.cycle}
                  className={`p-4 flex flex-col justify-between space-y-3 ${
                    plan.cycle === 'annual' ? 'border-emerald-500/45 bg-emerald-950/15' : 'border-white/10'
                  }`}
                >
                  <div className="space-y-1">
                    {plan.badge && <Badge tone={plan.cycle === 'annual' ? 'emerald' : 'amber'}>{plan.badge}</Badge>}
                    <div className="font-display font-bold text-sm pt-1">{plan.name}</div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-bold text-white">{plan.priceInrLabel}</span>
                      <span className="text-xs text-zinc-400">{plan.periodLabel}</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">{plan.description}</p>
                  </div>

                  <Button
                    size="sm"
                    variant={plan.cycle === 'annual' ? 'primary' : 'secondary'}
                    disabled={busyCycle !== null || isPro}
                    onClick={() => void handleBuy(plan)}
                    className="w-full"
                  >
                    {busyCycle === plan.cycle
                      ? 'Verifying...'
                      : isPro
                        ? 'Included in Pro'
                        : isAndroid
                          ? 'Upgrade via Play'
                          : 'Android Play Purchase'}
                  </Button>
                </Card>
              ))}
            </div>

            {!isAndroid && (
              <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3 text-xs text-amber-200 flex items-center gap-2">
                <Smartphone className="h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  Billing runs securely through Google Play inside the official Android app (`com.duo.risetogether`). Subscriptions auto-sync cleanly to this web account once verified.
                </span>
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-white/10 text-xs">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Zero ad tracking • Cancel anytime • Google Play refund policy applies</span>
              </div>
              <Button size="sm" variant="ghost" disabled={restoring} onClick={() => void handleRestore()}>
                <RefreshCw className={`h-3.5 w-3.5 ${restoring ? 'animate-spin' : ''}`} /> Restore Purchases
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
