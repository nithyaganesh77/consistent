import React, { useState } from 'react';
import { ArrowLeft, ShieldCheck, FileText, Trash2, Lock } from 'lucide-react';
import { Button, Card } from '@/components/ui/Primitives';
import { useApp } from '@/store/AppContext';

export type LegalRouteKind = 'privacy' | 'terms' | 'delete-account';

export function getPublicLegalRoute(pathname: string): LegalRouteKind | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/privacy' || clean === '/privacy-policy') return 'privacy';
  if (clean === '/terms' || clean === '/terms-of-service') return 'terms';
  if (clean === '/delete-account' || clean === '/account-deletion') return 'delete-account';
  return null;
}

export function navigateToPublicRoute(path: string) {
  if (typeof window === 'undefined') return;
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function PublicLegalPage({ kind }: { kind: LegalRouteKind }) {
  const { userId, workspace, deleteAccount, exportUserData } = useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const goBackToApp = () => {
    navigateToPublicRoute('/');
  };

  return (
    <div className="min-h-dvh bg-[#09090b] text-zinc-100 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <button
            type="button"
            onClick={goBackToApp}
            className="inline-flex items-center gap-2 text-xs text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" /> Back to DUO — Rise Together
          </button>
          <div className="flex items-center gap-3 text-xs text-zinc-400">
            <button type="button" onClick={() => navigateToPublicRoute('/privacy')} className={`cursor-pointer hover:text-white ${kind === 'privacy' ? 'text-white font-semibold' : ''}`}>Privacy Policy</button>
            <span>•</span>
            <button type="button" onClick={() => navigateToPublicRoute('/terms')} className={`cursor-pointer hover:text-white ${kind === 'terms' ? 'text-white font-semibold' : ''}`}>Terms of Service</button>
            <span>•</span>
            <button type="button" onClick={() => navigateToPublicRoute('/delete-account')} className={`cursor-pointer hover:text-white ${kind === 'delete-account' ? 'text-white font-semibold' : ''}`}>Account Deletion</button>
          </div>
        </div>

        {kind === 'privacy' && (
          <Card className="space-y-4 p-6 leading-relaxed text-sm text-zinc-300">
            <div className="flex items-center gap-2.5 text-emerald-400">
              <ShieldCheck className="h-6 w-6" />
              <h1 className="font-display text-2xl font-bold text-white">Privacy Policy — DUO — Rise Together</h1>
            </div>
            <p className="text-xs text-zinc-400">Effective Date: 2026-12-12 • Package ID: com.duo.risetogether • Web: https://duo-rise-together.pages.dev</p>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">1. Zero-Surveillance &amp; Account Isolation</h2>
              <p>DUO helps two friends stay disciplined side by side without monitoring each other. All habits, logs, wake-up timestamps, sleep notes, focus sessions, private photos/videos, Future Me entries, AI insights, and distraction metrics are strictly isolated to your authenticated account using PostgreSQL Row Level Security. By default, a DUO room partner sees only your chosen character name and avatar cosmetics.</p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">2. Information We Process</h2>
              <ul className="list-disc pl-5 space-y-1">
                <li><strong>Account Credentials:</strong> Unique username, salted password hash managed by Supabase Auth, and an optional recovery email if you choose to provide one.</li>
                <li><strong>Personal Habit &amp; Discipline Records:</strong> Habits, completions, XP, achievements, reflections, focus timers, and optional private uploaded media stored in encrypted private Storage buckets.</li>
                <li><strong>Android UsageStatsManager (Strictly Opt-In):</strong> Only when you explicitly grant Android Usage Access after viewing DUO’s in-app prominent disclosure, DUO processes foreground app duration and opening counts on your own device for apps you select. Raw usage events never leave your device unless you opt in to syncing daily aggregates to your private account.</li>
                <li><strong>Google Play Billing Metadata:</strong> Purchase tokens, product IDs, and order states verified server-side strictly to manage your DUO Free / Pro entitlement.</li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">3. Third-Party Embeds (Official Pinterest Widgets)</h2>
              <p>DUO integrates official Pinterest widgets (<code>assets.pinterest.com/js/pinit.js</code>) to render public motivational boards with source attribution. When enabled, Pinterest may set third-party cookies or record widget impressions governed by Pinterest’s Privacy Policy. You can disable all third-party embeds anytime in <strong>Profile → Privacy Settings</strong>.</p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">4. Zero Advertising &amp; No Data Selling</h2>
              <p>DUO does <strong>not</strong> include third-party advertising SDKs and <strong>never</strong> sells, rents, or shares personal habit, AI coach, or distraction data for advertising or marketing.</p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">5. Data Retention, Export &amp; Deletion</h2>
              <p>You can export all personal records as JSON or permanently delete your account, cloud rows, AI model data, and private storage files directly in the app or at <a href="/delete-account" className="text-emerald-400 underline">https://duo-rise-together.pages.dev/delete-account</a>.</p>
            </section>
          </Card>
        )}

        {kind === 'terms' && (
          <Card className="space-y-4 p-6 leading-relaxed text-sm text-zinc-300">
            <div className="flex items-center gap-2.5 text-purple-400">
              <FileText className="h-6 w-6" />
              <h1 className="font-display text-2xl font-bold text-white">Terms of Service — DUO — Rise Together</h1>
            </div>
            <p className="text-xs text-zinc-400">Effective Date: 2026-12-12 • Application ID: com.duo.risetogether</p>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">1. Service Tiers &amp; Pricing</h2>
              <p><strong>DUO Free (₹0):</strong> Includes up to 5 active habits, animated characters, XP/achievements, wake-up challenges, focus timer, official Pinterest motivation board integration, DUO room pairing, basic AI coaching, and 50 MB private media vault.</p>
              <p><strong>DUO Pro:</strong> Optional paid upgrade sold securely via Google Play Billing at <strong>₹99/month</strong>, <strong>₹799/year</strong> (auto-renewing unless canceled at least 24 hours before renewal in Google Play Subscriptions), or <strong>₹1,499 one-time lifetime</strong> pass.</p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">2. Refunds &amp; Subscription Management</h2>
              <p>All billing, renewals, cancellations, and refund requests for Android in-app purchases are handled directly through Google Play in accordance with Google Play’s refund policies. Valid entitlements automatically sync to your signed-in account and revoke immediately upon verified refund or expiration.</p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">3. Non-Medical Behavioral Coach Disclaimer</h2>
              <p>DUO’s AI Insights and Reinforcement Learning coach provide educational self-discipline suggestions based on statistical trends in your own logs. DUO is not a medical device and does not diagnose, treat, or evaluate ADHD, addiction, depression, or any medical condition.</p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">4. User Content &amp; Pinterest Attribution</h2>
              <p>You must only upload photos, videos, or audio you own or have permission to store privately. Pinterest boards and pins remain hosted by Pinterest and retain original source links and attribution.</p>
            </section>
          </Card>
        )}

        {kind === 'delete-account' && (
          <Card className="space-y-4 p-6 leading-relaxed text-sm text-zinc-300 border-rose-500/25">
            <div className="flex items-center gap-2.5 text-rose-400">
              <Trash2 className="h-6 w-6" />
              <h1 className="font-display text-2xl font-bold text-white">Account &amp; Data Deletion — DUO</h1>
            </div>
            <p className="text-xs text-zinc-400">Google Play Store Account Deletion Portal • https://duo-rise-together.pages.dev/delete-account</p>

            <section className="space-y-1.5">
              <h2 className="font-semibold text-white">What Is Permanently Deleted</h2>
              <ul className="list-disc pl-5 space-y-1">
                <li>Your authentication identity (<code>@username</code>, auth credentials, optional recovery email)</li>
                <li>All private habits, completions, wake-up &amp; focus logs, XP/coin ledgers, reflections, and Future Me messages</li>
                <li>All private photos, videos, and audio files inside <code>private-user-media</code></li>
                <li>All distraction summaries, AI insights, and Reinforcement Learning model weights</li>
              </ul>
              <p className="text-xs text-zinc-400 pt-1">Note: Google Play purchase audit hashes cannot grant access to another user and active Google Play subscriptions must also be canceled inside Google Play Store Subscriptions to prevent future billing.</p>
            </section>

            {userId && workspace ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-950/20 p-4 space-y-3">
                <div className="text-xs text-zinc-200 flex items-center gap-2">
                  <Lock className="h-4 w-4 text-rose-400" /> Signed in as <strong>@{workspace.profile.username}</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={exportUserData}>
                    Export Data Before Deleting (JSON)
                  </Button>
                  {!confirmDelete ? (
                    <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
                      Permanently Delete My Account
                    </Button>
                  ) : (
                    <Button size="sm" variant="danger" onClick={() => void deleteAccount()}>
                      Confirm Permanent Account Deletion
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 space-y-2 text-xs">
                <p><strong>Option A (Fastest):</strong> Sign in on this page or inside the DUO Android app, then go to <strong>Profile → Settings → Delete My Account</strong> or return to this URL while signed in to erase all data immediately.</p>
                <p><strong>Option B (On-Device Local Distraction Wipe):</strong> Open <strong>AI Insights → Privacy &amp; Apps → Clear Distraction History &amp; Reset RL Learning Model</strong> anytime without deleting your account.</p>
                <Button size="sm" onClick={goBackToApp}>Sign In to Delete Account Now</Button>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
