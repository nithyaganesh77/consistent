# DUO — Rise Together: Free-Tier Cost Verification Report

**Target Monthly Operating Cost (2 Active Users):** **₹0 / month**

No paid plans, custom domains, paid AI APIs, paid Pinterest APIs, paid push services, or paid monitoring tools are used or enabled.

---

## Service-by-Service Free-Tier Verification

| Service | Free-Tier Quota (Verified) | Expected Usage (2 Users / Month) | Monthly Cost | Limitations & Safeguards |
|---|---|---|---|---|
| **Cloudflare Pages** | Unlimited static bandwidth & static requests; 500 builds/month; 25 MiB max asset; free `*.pages.dev` HTTPS subdomain | ~10–30 builds/mo, < 1 GB static assets | **₹0** | Pure static React+Vite SPA (zero paid Workers/SSR needed). |
| **Supabase PostgreSQL** | 500 MB database storage; 5 GB egress/mo; 60 direct / 200 pooled connections | < 5 MB/year for 2 users | **₹0** | **Inactivity Pause:** Supabase automatically pauses free projects after **7 consecutive days of zero database traffic**. DUO does **not** use artificial keep-alive traffic to bypass this; daily usage keeps it active naturally, and paused projects can be resumed free in the Supabase Dashboard. |
| **Supabase Storage** | 1 GB private file storage | Soft budget capped at **500 MB** combined | **₹0** | Client-side WebP/JPEG compression (≤ 1.5 MB photos), 25 MB max single video clip, and external YouTube/Pinterest links recommended for large videos. |
| **Supabase Auth** | 50,000 MAU | 2 MAU | **₹0** | Default built-in SMTP is rate-limited to **2 auth emails/hour** (Google OAuth does not consume SMTP email quota). |
| **Supabase Edge Functions** | 500,000 invocations/month | ~8,640 calls/mo if 5-min notification cron runs 24/7 (< 2% quota) | **₹0** | Only 4 lightweight functions (`send-push-notifications`, `export-user-data`, `delete-user-account`, `resolve-pinterest-url`). |
| **GitHub** | Free private repositories & Actions minutes | 1 private repo (`DUO`) | **₹0** | Standard Git version control + Cloudflare Pages GitHub integration. |
| **Google OAuth** | Free standard OAuth 2.0 Web Client | 2 test users in Testing mode | **₹0** | Keep OAuth consent screen in **Testing** mode with both friends added as Test Users (free, no verification fees). |
| **Web Push (VAPID)** | Direct browser push endpoints (FCM / Mozilla / Apple) | ~300–600 reminders/mo | **₹0** | No OneSignal/Firebase paid tier required. Delivery is OS best-effort; native phone alarm is still recommended for wake-ups. |
| **Pinterest Embeds** | Official `pinit.js` Pin & Board widgets | Client-side embeds only | **₹0** | Zero Pinterest API billing, zero scraping, full attribution + offline fallback cards. |

---

## Billing Protection Guarantee
- No Cloudflare paid billing scopes were granted (`billing:write` is absent from the Wrangler token).
- No custom domain was purchased.
- No paid AI or third-party notification services are configured.
