# DUO — Rise Together: Google OAuth Setup Guide (Free Tier)

This guide configures Google Sign-In with **Supabase Auth (PKCE)** and **Cloudflare Pages** at ₹0/month. Never commit or expose your Google OAuth Client Secret in frontend files or Git.

---

## Prerequisite Values Needed
Before filling out Google Cloud Console & Supabase Dashboard, verify these two exact URLs:
1. **Supabase Callback URL:**
   `https://<YOUR_20_CHAR_DUO_SUPABASE_REF>.supabase.co/auth/v1/callback`
   *(Note: Fix the 19-char URL typo in `.env.local` first so `npm run verify:supabase` passes!)*
2. **Cloudflare Pages App URL (once deployed):**
   `https://<your-duo-project>.pages.dev` (plus `http://localhost:5173` for local dev)

---

## Step 1: Google Cloud Console — Project & OAuth Consent Screen
Open: **https://console.cloud.google.com/apis/credentials/consent**
1. In the top project dropdown, select your existing **DUO** project or click **New Project** → name it **`DUO`** → **Create**.
2. Go to **Google Auth Platform → Branding / OAuth consent screen**:
   - **App name:** `DUO — Rise Together`
   - **User support email:** your Gmail address
   - **Audience / User Type:** **External**
   - **Testing mode (recommended for 2 friends, ₹0, zero Google verification delay):** Keep Publishing Status in **Testing** and add **both friends' Gmail addresses** under **Test users**.
   - **Scopes:** Keep only default non-sensitive scopes (`openid`, `userinfo.email`, `userinfo.profile`).

---

## Step 2: Create OAuth 2.0 Web Client Credentials
Open: **https://console.cloud.google.com/apis/credentials**
1. Click **+ Create Credentials → OAuth client ID**.
2. **Application type:** `Web application`
3. **Name:** `DUO Web Client`
4. **Authorized JavaScript origins:**
   - `http://localhost:5173`
   - `https://<your-duo-project>.pages.dev` *(add as soon as Cloudflare Pages URL is live)*
5. **Authorized redirect URIs:**
   - `https://<YOUR_20_CHAR_DUO_SUPABASE_REF>.supabase.co/auth/v1/callback`
6. Click **Create** and copy the **Client ID** and **Client Secret** directly into Step 3 (never save the secret in `.env.local` or Git!).

---

## Step 3: Configure Google Provider & Redirect URLs in Supabase (DUO Project ONLY)
Open: **https://supabase.com/dashboard/projects** → Select **DUO** project.
1. Go to **Authentication → Providers → Google**:
   - Toggle **Enable Sign in with Google** ON.
   - Paste **Client ID** and **Client Secret** from Step 2 → **Save**.
2. Go to **Authentication → URL Configuration**:
   - **Site URL:** `https://<your-duo-project>.pages.dev` (or `http://localhost:5173` during local testing)
   - **Redirect URLs:** Add:
     - `http://localhost:5173/**`
     - `http://localhost:5173/auth/callback`
     - `https://<your-duo-project>.pages.dev/**`
     - `https://<your-duo-project>.pages.dev/auth/callback`
     - `https://*.<your-duo-project>.pages.dev/**`

---

## Step 4: Verify Google Login, Logout & Dual-Account Isolation
1. Start the app (`npm run dev` or open your live Cloudflare URL).
2. Click **Continue with Google** → sign in with **Friend A's Google account** → complete onboarding → create a private habit.
3. Open **Profile → Secure Logout** (verify session clears and local caches purge).
4. Click **Continue with Google** again (DUO passes `prompt=select_account` so Google always asks which account to use) → sign in with **Friend B's Google account** → confirm Friend B has a completely separate, empty private workspace with zero visibility into Friend A's habits.
