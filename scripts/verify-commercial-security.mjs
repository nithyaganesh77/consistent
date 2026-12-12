/**
 * Live Supabase Commercial Billing & Entitlement RLS Security Verification.
 * Reads VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY from .env.local without printing secrets.
 * Verifies fail-closed Edge Functions and strict FORCE RLS client-write blocking on entitlement tables.
 */
import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(filename) {
  const filePath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(filePath)) return {};
  const map = {};
  for (const raw of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eq = line.indexOf('=');
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    map[k] = v;
  }
  return map;
}

const env = { ...loadEnvFile('.env.local'), ...process.env };
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');
  process.exit(1);
}

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
    console.log(`✅ ${name} — ${detail}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, detail });
    console.error(`❌ ${name} — ${detail}`);
  }
}

async function main() {
  const username = `DuoSec_Billing_${Date.now().toString(36).slice(-4)}`;
  const password = 'BillingSecCheck!2026';
  let accessToken = null;
  let userId = null;

  try {
    // 1. Unauthenticated verify-play-purchase -> 401
    await check('Unauthenticated verify-play-purchase rejects with 401', async () => {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/verify-play-purchase`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', productId: 'duo_pro_subscription', purchaseToken: 'unauth' }),
      });
      if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
      return 'HTTP 401';
    });

    // 2. Wrong-secret play-rtdn-webhook -> 401
    await check('Invalid-secret play-rtdn-webhook fails closed with 401', async () => {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/play-rtdn-webhook`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'x-rtdn-secret': 'wrong-secret-test',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: { data: '', messageId: 'm1' } }),
      });
      if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
      return 'HTTP 401';
    });

    // Register disposable test account for authenticated RLS & Edge Function checks
    const regRes = await fetch(`${SUPABASE_URL}/functions/v1/username-auth`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', username, password, displayName: 'Billing Security QA' }),
    });
    const regData = await regRes.json();
    if (!regRes.ok || !regData.session?.access_token || !regData.user?.id) {
      throw new Error(`Test account setup failed (${regRes.status}): ${regData.error || 'unknown'}`);
    }
    accessToken = regData.session.access_token;
    userId = regData.user.id;

    // 3. Authenticated verify-play-purchase with forged token -> fails closed 503 (never grants Pro)
    await check('Authenticated verify-play-purchase fails closed (503) without granting Pro', async () => {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/verify-play-purchase`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'verify',
          productId: 'duo_pro_subscription',
          productType: 'subs',
          basePlanId: 'monthly',
          purchaseToken: 'fake-token-attack-check',
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok || body.verified === true || res.status !== 503) {
        throw new Error(`Expected HTTP 503 fail-closed, got HTTP ${res.status}: ${JSON.stringify(body)}`);
      }
      return `HTTP ${res.status} (${body.error || 'service account unset'})`;
    });

    // 4. Direct REST POST & PATCH to user_entitlements blocked by FORCE RLS
    await check('Direct REST INSERT & PATCH on user_entitlements blocked by PostgreSQL RLS', async () => {
      const postRes = await fetch(`${SUPABASE_URL}/rest/v1/user_entitlements`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          user_id: userId,
          plan_tier: 'pro',
          billing_cycle: 'lifetime',
          status: 'active',
          is_lifetime: true,
        }),
      });
      if (postRes.ok) {
        throw new Error(`SECURITY VIOLATION: Client INSERT on user_entitlements succeeded (${postRes.status})!`);
      }

      const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/user_entitlements?user_id=eq.${userId}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({ plan_tier: 'pro', status: 'active', is_lifetime: true }),
      });
      const patchBody = await patchRes.json().catch(() => []);
      if (patchRes.ok && Array.isArray(patchBody) && patchBody.length > 0) {
        throw new Error(`SECURITY VIOLATION: Client PATCH modified user_entitlements!`);
      }

      const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_my_effective_entitlement_tx`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      const rpcBody = await rpcRes.json();
      if (!rpcRes.ok || rpcBody?.planTier !== 'free') {
        throw new Error(`Expected planTier='free', got ${JSON.stringify(rpcBody)}`);
      }
      return `INSERT HTTP ${postRes.status}, PATCH rows=0, authoritative RPC planTier=${rpcBody.planTier}`;
    });

    // 5. Direct access to play_purchase_records & play_rtdn_events blocked
    await check('Direct REST access to play_purchase_records & play_rtdn_events returns empty/denied', async () => {
      const pRes = await fetch(`${SUPABASE_URL}/rest/v1/play_purchase_records?select=*`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` },
      });
      const pRows = await pRes.json().catch(() => []);
      if (pRes.ok && Array.isArray(pRows) && pRows.length > 0) {
        throw new Error('Unexpected rows readable in play_purchase_records');
      }

      const eRes = await fetch(`${SUPABASE_URL}/rest/v1/play_rtdn_events?select=*`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` },
      });
      const eRows = await eRes.json().catch(() => []);
      if (eRes.ok && Array.isArray(eRows) && eRows.length > 0) {
        throw new Error('Unexpected rows readable in play_rtdn_events');
      }
      return `play_purchase_records HTTP ${pRes.status} (${Array.isArray(pRows) ? pRows.length : 0} rows), play_rtdn_events HTTP ${eRes.status}`;
    });
  } finally {
    if (accessToken) {
      const delRes = await fetch(`${SUPABASE_URL}/functions/v1/delete-user-account`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` },
      }).catch(() => null);
      console.log(`🧹 Cleaned up temporary @${username}: ${Boolean(delRes?.ok)}`);
    }
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nCommercial Security Summary: ${passed}/${results.length} passed, ${results.length - passed} failed.`);
  if (passed < results.length) process.exit(1);
}

main().catch((err) => {
  console.error('❌ Commercial security verification failed:', err);
  process.exit(1);
});
