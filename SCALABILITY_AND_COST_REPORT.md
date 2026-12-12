# Database Scalability & Cost Report — DUO — Rise Together

## 1. Current Monthly Operating Cost (`₹0 / month`)
All infrastructure runs within official free tiers without any recurring subscription or paid API dependencies:

| Service | Plan Tier | Included Free Limits | Current Usage | Recurring Cost |
|---|---|---|---|---|
| **Supabase (`DUO`, `lmxqmcxrnlmkbtrbaxxj`)** | Free Plan | 500 MB PostgreSQL DB, 1 GB Storage, 5 GB egress, 50,000 MAU, 500k Edge Function invocations/mo | Early stage (<10 MB DB, minimal storage) | `₹0 / mo` |
| **Cloudflare Pages (`duo-rise-together`)** | Free Plan | Unlimited static requests & bandwidth, 500 builds/mo, automatic HTTPS + CDN | Verified active on `*.pages.dev` | `₹0 / mo` |
| **GitHub (`nithyaganesh77/consistent`)** | Free | Private/Public Git hosting + source control | Active `main` branch | `₹0 / mo` |
| **Pinterest Widgets (`pinit.js`)** | Official Free Embed | Official web widget embed (`embedBoard` / `embedPin`), no paid API plan required | Active | `₹0 / mo` |
| **AI Coach & RL (`LinUCB`)** | On-Device TypeScript + Kotlin | Zero external LLM/GPU calls (`$0` token spend per user) | Runs locally on device | `₹0 / mo` |
| **Google Play Billing** | Pay-as-you-earn fee | 15% Google Play service fee ONLY on actual realized paid `DUO Pro` revenue (`₹0` fixed fee) | Pre-launch (`0` charges) | `₹0 / mo` |
| **Google Play Developer Account (One-Time)** | Registration Fee | **$25 USD one-time** paid directly by developer to Google to publish on Play Store | Pending user authorization | One-time `$25` |

---

## 2. Scalability Architecture & Public User Quotas

### Quota Protection Built into v2.1.0
1. **Per-User Habit Cap (`Free: 5 active habits` vs `Pro: Unlimited`):** Prevents unbounded per-user habit schedule/log fan-out on the free tier while never locking existing habits.
2. **Per-User Vault Storage Budget (`Free: 50 MB` vs `Pro: 500 MB`):** Client-side WebP compression (`src/lib/imageCompress.ts`) shrinks photos before upload, and private bucket paths (`<user_id>/...`) are strictly isolated via Supabase Storage RLS. At 50 MB avg usage, Supabase Free's 1 GB Storage handles ~20 heavy media users (or 200+ standard users before needing Pro).
3. **Database Indexes & Idempotency:**
   - Migrations `0001`–`0012` include composite `(user_id, completed_date)` and `(user_id, wake_date)` indexes, `UNIQUE` idempotency keys on XP/purchase tokens (`purchase_token_hash`), and hourly `pg_cron` expiration (`expire_stale_entitlements_tx()`).
4. **On-Device AI & Distraction Computation:**
   - `UsageStatsManager` raw events stay on the user's phone (`IndexedDB` / Android storage) instead of flooding PostgreSQL with thousands of app-switch rows per day. Only optional daily aggregate summaries sync if enabled.

### When to Upgrade Infrastructure (Growth Milestones)
| Public User Scale | Bottleneck on Free Tier | Recommended Action |
|---|---|---|
| **0 – ~250 Active Users** | None (assuming conservative Motivation Vault media) | Stay on Supabase Free (`₹0/mo`) + Cloudflare Pages Free (`₹0/mo`) |
| **250 – 2,000+ Active Users OR > 900 MB Vault Media** | Supabase Free 1 GB Storage / 500 MB Postgres / 7-day inactivity pause policy | Upgrade Supabase to **Pro ($25/mo ≈ ₹2,100/mo)** funded by ~30 monthly DUO Pro subscribers (`30 × ₹99 ≈ ₹2,970` before Play Store 15% fee). |
| **10,000+ Daily Active Android Users** | Edge Function invocations / push fan-out | Batch `send-push-notifications` workers + Firebase Cloud Messaging topic/multicast batching. |

> **Cost Guardrail:** Paid infrastructure upgrades must NEVER be enabled automatically. Current deployment operates at `₹0 / month`.
