# DUO — Contextual Multi-Armed Bandit Reinforcement Learning

## 1. Algorithm Specification (`src/lib/banditRl.ts`)
DUO implements a genuine on-device **Disjoint Ridge-Regularized LinUCB Contextual Bandit** (`λ = 2.0`, `α = 0.30`, `d = 10` normalized features across `12` intervention actions), completely independent per user account.

For each action arm `a`:
- Maintain `A_a ∈ ℝ^(10×10)` initialized to `2.0 · I_10` and `b_a ∈ ℝ^10` initialized to `0`.
- Estimate weights `θ_a = A_a⁻¹ b_a` via exact Gauss-Jordan inversion.
- Score permitted actions by `UCB_a(x) = θ_aᵀ x + α_eff · √(xᵀ A_a⁻¹ x)` plus a decaying domain prior `O(1 / (pulls + 1))`.
- Log propensity `selection_probability` (softmax over permitted UCB scores), `decision_id`, `context_features`, and `model_version`.
- Update on observed outcome (`decision_id` strictly idempotent): `A_a ← A_a + x xᵀ`, `b_a ← b_a + r · x`.

## 2. Context Features (`d = 10`, strictly bounded in `[-1, 1]`)
`[1, inQuietHours, isMorning, isEvening, isWeekend, recent7dCompletionRate, recentDistractionIntensity, recentFocusRatio, missedYesterday, normalizedEnergy]`

## 3. Permitted Interventions & Safety Guardrails
12 actions: `show_pinterest_poster`, `show_future_self_message`, `suggest_two_min_task`, `suggest_five_min_task`, `recommend_focus_session`, `recommend_short_break`, `offer_easy_mode`, `send_approved_reminder`, `suggest_reschedule`, `display_personal_goal`, `display_commitment`, `take_no_action`.
- **Cold-Start Protection (`totalObservations < 12`):** Restricts to conservative safe actions (`safeInColdStart = true`) with tighter exploration (`α ≤ 0.35`).
- **Quiet Hours & Notification Budget:** `send_approved_reminder` is hard-blocked whenever `inQuietHours` is true or `remindersSentToday >= maxRemindersPerDay`.
- **Opt-Out:** Disabling `aiPersonalizationEnabled` forces `take_no_action`.

## 4. Bounded Real-World Reward Function (`r ∈ [-1, +1]`)
- Habit completed in window: `+5` | Focus session completed: `+4` | Comeback completed: `+3` | Minimum task started: `+2` | User rated Helpful: `+2`
- User rated Unhelpful: `-2` | User dismissed: `-1` | Exceeded notification budget: `-3`
- Normalized via `clamp(raw / 10, -1, 1)`. Zero reward for passive app usage; zero penalty for sleep, rest, illness, or missing data.

## 5. Versioning, Rollback & Offline Evaluation
- Auto-checkpoints every 10 outcomes into `ai_model_versions`, supporting one-click rollback (`rollbackBanditModel`) and full reset (`resetAiLearningModel`).
- Verified via deterministic 400-episode offline simulation (`src/test/ai-rl-and-distraction.test.ts`): LinUCB outperformed the fixed rule-based baseline on both average normalized reward and habit completion rate with **0 notification budget violations**.
- **Known Limitations:** Real-world personal data accumulates gradually (1–3 observations/day), so personalization improves over weeks rather than overnight, and observed rewards reflect associations rather than guaranteed causal effects.
