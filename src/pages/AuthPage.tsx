import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Sparkles, Lock, Mail, User, ArrowRight, KeyRound, Database } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Button, Card, Input, Badge } from '@/components/ui/Primitives';

export function AuthPage() {
  const { authMode, signIn, signUp, signInWithGoogle, requestPasswordReset } = useApp();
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

            {feedback && (
              <div
                role="alert"
                className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                  feedback.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {feedback.text}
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
                  const res = await signInWithGoogle();
                  setFeedback({ ok: res.ok, text: res.message });
                }}
              >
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
          <p className="text-center text-[11px] text-zinc-500 leading-relaxed px-2">
            Running in <strong className="text-zinc-300">Local Offline-First Mode</strong> (no Supabase env keys detected yet).
            All accounts and habits are stored privately in your browser’s IndexedDB with zero fabricated data.
            Configure <code className="text-emerald-400">.env</code> to sync with Supabase Cloud.
          </p>
        )}
      </motion.div>
    </div>
  );
}
