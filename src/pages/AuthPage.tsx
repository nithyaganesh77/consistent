import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Sparkles, Lock, Mail, User, ArrowRight, KeyRound, Database } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Button, Card, Input, Badge } from '@/components/ui/Primitives';

export function AuthPage() {
  const {
    authMode,
    authCallbackError,
    clearAuthCallbackError,
    signIn,
    signUp,
    signInWithGoogle,
    requestPasswordReset,
  } = useApp();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await signUp(email, password, displayName);
        setFeedback({ ok: res.ok, text: res.message });
      } else if (mode === 'signin') {
        const res = await signIn(email, password);
        setFeedback({ ok: res.ok, text: res.message });
      } else {
        const res = await requestPasswordReset(email);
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
          {/* Mode Tabs */}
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

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-emerald-400" /> Your Name
                </label>
                <Input
                  id="auth-name"
                  type="text"
                  placeholder="e.g. Aarav or Priya"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-emerald-400" /> Email Address
              </label>
              <Input
                id="auth-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-pass" className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-400" /> Password
                </label>
                <Input
                  id="auth-pass"
                  type="password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>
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

            <Button type="submit" className="w-full" disabled={submitting}>
              {mode === 'signup'
                ? 'Start My Journey'
                : mode === 'signin'
                  ? 'Sign In'
                  : 'Send Recovery Link'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {mode !== 'reset' && (
            <>
              <div className="relative flex items-center justify-center">
                <div className="w-full border-t border-white/10" />
                <span className="bg-[#14141a] px-3 text-[11px] text-zinc-500">or</span>
                <div className="w-full border-t border-white/10" />
              </div>

              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={async () => {
                  clearAuthCallbackError();
                  const res = await signInWithGoogle();
                  setFeedback({ ok: res.ok, text: res.message });
                }}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                  <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"/>
                  <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"/>
                  <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                </svg>
                Continue with Google
              </Button>
            </>
          )}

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
        </Card>

        {authMode === 'local' && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-center text-[11px] text-amber-200 leading-relaxed">
            {import.meta.env.PROD ? (
              <>
                <strong>Cloud Backend Configuration Required:</strong> Supabase environment variables (
                <code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>) are not configured on this deployment.
                Local browser storage is active for preview only — do not rely on it for cross-device production sync.
              </>
            ) : (
              <>
                Running in <strong className="text-white">Local Offline-First Dev Mode</strong> (no Supabase env keys detected).
                Accounts stay isolated in this browser’s IndexedDB. Configure <code className="text-emerald-400">.env.local</code> for Supabase Cloud sync.
              </>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
