import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldCheck,
  Sparkles,
  Lock,
  Mail,
  User,
  AtSign,
  ArrowRight,
  KeyRound,
  Database,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Button, Card, Input, Badge } from '@/components/ui/Primitives';
import { normalizeUsername } from '@/lib/usernameAuth';
import { navigateToPublicRoute } from '@/pages/LegalPages';

export function AuthPage() {
  const {
    authMode,
    authCallbackError,
    clearAuthCallbackError,
    passwordRecoveryMode,
    signIn,
    signUp,
    requestPasswordReset,
    completePasswordRecovery,
  } = useApp();

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const normalizedPreview = normalizeUsername(username);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearAuthCallbackError();
    setFeedback(null);
    setSubmitting(true);
    try {
      if (passwordRecoveryMode) {
        if (password !== confirmPassword) {
          setFeedback({ ok: false, text: 'Passwords do not match.' });
          return;
        }
        const res = await completePasswordRecovery(password);
        setFeedback({ ok: res.ok, text: res.message });
        return;
      }

      if (mode === 'signup') {
        const res = await signUp(username, password, displayName, recoveryEmail || undefined);
        setFeedback({ ok: res.ok, text: res.message });
      } else if (mode === 'signin') {
        const res = await signIn(username, password);
        setFeedback({ ok: res.ok, text: res.message });
      } else {
        const res = await requestPasswordReset(username);
        setFeedback({ ok: res.ok, text: res.message });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.16),_transparent_50%),radial-gradient(ellipse_at_bottom_right,_rgba(168,85,247,0.16),_transparent_50%),#09090b]">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md space-y-6"
      >
        {/* Brand Hero */}
        <div className="text-center space-y-3">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-purple-500/20 border border-white/15 flex items-center justify-center neon-emerald-glow">
            <Sparkles className="h-7 w-7 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-3xl font-bold font-display tracking-tight text-white">
              DUO <span className="text-emerald-400">— Rise Together</span>
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Two friends. Individual discipline. Shared growth.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge tone="emerald">
              <ShieldCheck className="h-3 w-3" /> Zero Friend Surveillance
            </Badge>
            <Badge tone={authMode === 'supabase' ? 'purple' : 'amber'}>
              <Database className="h-3 w-3" />
              {authMode === 'supabase' ? 'Supabase Cloud Auth' : 'Local Offline-First Mode'}
            </Badge>
          </div>
        </div>

        <Card className="space-y-5">
          {passwordRecoveryMode ? (
            <div className="space-y-1.5 text-center">
              <h2 className="text-lg font-display font-bold text-white">Set a New Password</h2>
              <p className="text-xs text-zinc-400">
                Choose a strong password (at least 8 characters) to complete account recovery.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-900/90 p-1 border border-white/5">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setFeedback(null);
                }}
                className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'signup' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setFeedback(null);
                }}
                className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'signin' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {passwordRecoveryMode ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="auth-new-pass" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-emerald-400" /> New Password
                  </label>
                  <Input
                    id="auth-new-pass"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-confirm-pass" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-emerald-400" /> Confirm New Password
                  </label>
                  <Input
                    id="auth-confirm-pass"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                </div>
              </>
            ) : (
              <>
                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label htmlFor="auth-name" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-emerald-400" /> Your Name
                    </label>
                    <Input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      placeholder="e.g. Aarav or Priya"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="auth-username" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                    <AtSign className="h-3.5 w-3.5 text-emerald-400" /> Username
                  </label>
                  <Input
                    id="auth-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="e.g. aarav_01"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                  {mode === 'signup' && (
                    <p className="text-[11px] text-zinc-500">
                      3–24 characters (letters, numbers, underscores). Unique & case-insensitive
                      {normalizedPreview ? ` → @${normalizedPreview}` : ''}.
                    </p>
                  )}
                </div>

                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <label htmlFor="auth-pass" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5 text-emerald-400" /> Password
                    </label>
                    <Input
                      id="auth-pass"
                      type="password"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      placeholder="At least 8 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      minLength={8}
                      required
                    />
                  </div>
                )}

                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label htmlFor="auth-recovery-email" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-purple-400" /> Recovery Email{' '}
                      <span className="text-zinc-500 font-normal">(Optional)</span>
                    </label>
                    <Input
                      id="auth-recovery-email"
                      type="email"
                      autoComplete="email"
                      placeholder="Optional — used only if you forget your password"
                      value={recoveryEmail}
                      onChange={(e) => setRecoveryEmail(e.target.value)}
                    />
                    <p className="text-[11px] text-zinc-500">
                      Not required to sign up. If added, we’ll send a verification link so you can recover your account later.
                    </p>
                  </div>
                )}

                {mode === 'reset' && (
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Enter your username. If you linked and verified an optional recovery email, we’ll send a secure reset link to that inbox.
                  </p>
                )}
              </>
            )}

            {(feedback || authCallbackError) && (
              <div
                role="alert"
                className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                  feedback?.ok && !authCallbackError
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {authCallbackError || feedback?.text}
              </div>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={submitting || (import.meta.env.PROD && authMode === 'local')}
            >
              {passwordRecoveryMode
                ? 'Update Password'
                : mode === 'signup'
                  ? 'Start My Journey'
                  : mode === 'signin'
                    ? 'Sign In'
                    : 'Send Recovery Link'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {!passwordRecoveryMode && (
            <div className="flex items-center justify-between pt-1 text-xs text-zinc-400">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'reset' ? 'signin' : 'reset');
                  setFeedback(null);
                }}
                className="inline-flex items-center gap-1 hover:text-emerald-400 transition-colors cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {mode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
              </button>
              <span className="text-[11px] text-zinc-500">100% Private Habits</span>
            </div>
          )}
        </Card>

        {authMode === 'local' && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-center text-[11px] text-amber-200 leading-relaxed">
            {import.meta.env.PROD ? (
              <>
                <strong>Production Cloud Backend Required:</strong> Supabase environment variables (
                <code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>) are not configured on this deployment.
                Local development authentication is disabled in production.
              </>
            ) : (
              <>
                Running in <strong className="text-white">Local Offline-First Dev Mode</strong> (no Supabase env keys detected).
                Accounts stay isolated in this browser’s IndexedDB with salted password hashing & login rate limiting.
              </>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[11px] text-zinc-400">
          <button
            type="button"
            onClick={() => navigateToPublicRoute('/privacy')}
            className="underline hover:text-zinc-200 transition-colors"
          >
            Privacy Policy
          </button>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => navigateToPublicRoute('/terms')}
            className="underline hover:text-zinc-200 transition-colors"
          >
            Terms of Service
          </button>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => navigateToPublicRoute('/delete-account')}
            className="underline hover:text-zinc-200 transition-colors"
          >
            Account Deletion
          </button>
        </div>
      </motion.div>
    </div>
  );
}
