# DUO — AI Behavioral Analysis & Coaching Architecture

## 1. Design Principles
- **Zero Paid AI APIs (₹0/month):** All behavioral statistics, completion-risk prediction, and contextual bandit learning run deterministically on-device in TypeScript (`src/lib/aiAnalytics.ts`, `src/lib/banditRl.ts`, `src/lib/aiCoach.ts`) with optional owner-only aggregate sync to Supabase PostgreSQL.
- **No Fabricated Analytics:** Unavailable usage data (`dataSource = 'unavailable'`) is displayed explicitly as *Unavailable* and never coerced to `0`. Every insight reports its actual sample size (`n`) and confidence tier (`cold_start`, `emerging`, `moderate`, `high`).
- **Correlation, Not Medical Advice:** The system is explicitly labeled as a *personalized behavioral learning coach*. It never claims causal proof and never diagnoses ADHD, addiction, depression, or medical conditions.

## 2. Core AI Modules
1. **Behavioral Analytics (`src/lib/aiAnalytics.ts`):**
   - **EWMA Baseline (`computeEwma`, `α = 0.25`):** Tracks non-stationary habit consistency per habit over the last 30 scheduled days while excluding planned rest days.
   - **Online L2-Regularized Logistic Regression (`trainOnlineLogisticRegression`):** Activates automatically once `>= 14` personal scheduled habit outcomes exist, predicting daily habit completion probability from `[1, isWeekend, isPriority, ewmaRate, prevDayCompleted, recentDistractionNorm]`.
   - **Distraction Intelligence Overview (`buildDistractionIntelligenceOverview`):** Computes today's distraction time, openings, distractions per focus hour, longest clean focus session, most productive/distracted hour windows, yesterday & 7-day comparisons, 24-hour heatmap, 7-day focus vs distraction bars, app breakdown, and 4-week consistency trend.
2. **Contextual Multi-Armed Bandit (`src/lib/banditRl.ts`):** Disjoint LinUCB (`d = 10` features, `12` permitted actions, `λ = 2.0`, `α = 0.30`) with safe cold-start policy, strict notification budget & quiet-hours guardrails, idempotent outcome updates, model checkpointing & rollback, and offline multi-persona simulation.
3. **Discipline Coach & Reports (`src/lib/aiCoach.ts`):** Answers 8 predefined coaching questions strictly from personal records, produces Daily & Weekly Personalized Behavioral Reports, and generates approval-gated adaptive reminder suggestions.

## 3. Database Storage (`supabase/migrations/0010_ai_and_production_cron.sql`)
9 owner-only tables (`ENABLE` + `FORCE ROW LEVEL SECURITY`, `auth.uid() = user_id`):
`ai_preferences`, `distraction_daily_summaries`, `distraction_hourly_summaries`, `ai_intervention_events`, `ai_intervention_outcomes`, `ai_learning_state`, `ai_model_versions`, `ai_daily_insights`, `device_notification_registrations`. Cloud sync of AI aggregates is **OFF by default** and opt-in per user.
