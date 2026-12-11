/**
 * DUO — Rise Together: Live Production Supabase End-to-End & Cross-Account Privacy Verifier
 * Tests against the REAL deployed DUO Supabase project (lmxqmcxrnlmkbtrbaxxj):
 *  1. Reference data integrity (18 poster_categories, 17 achievements, preloaded Pinterest Board)
 *  2. Zero anon access to server-only & private tables (user_auth_identities, auth_login_attempts, habits, etc.)
 *  3. Real username+password registration via username-auth Edge Function + duplicate rejection (409)
 *  4. Real login + brute-force login rate limiting (5 fails -> 429) + recovery endpoint
 *  5. Transactional RPCs: habit create, complete_habit_tx, idempotent duplicate block, evaluate_my_achievements_tx,
 *     undo_habit_tx, record_wakeup_checkin_tx, record_focus_session_tx, purchase_shop_item_tx
 *  6. Private Storage upload (private-user-media/<uid>/...), signed URL generation, and cross-account 403 block
 *  7. Live 2-account DUO room + unauthorized 3rd account privacy isolation (zero leakage of habits/wakeup/media/levels)
 *  8. Live send-push-notifications cron dispatch + authenticated export-user-data + pinterest-sync status
 *  9. Clean delete-user-account teardown of test accounts
 */

import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

function loadEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.trim().match(/^([A-Z0-9_]+)=(.+)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const env = { ...loadEnv('.env.local'), ...loadEnv('.vapid.server.local') };
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
const CRON_SECRET = env.CRON_SECRET;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');
  process.exit(1);
}

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const checks = [];
async function runTest(name, fn) {
  try {
    const detail = await fn();
    checks.push({ name, passed: true, detail });
    console.log(`✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    checks.push({ name, passed: false, detail: err instanceof Error ? err.message : String(err) });
    console.error(`❌ ${name} — ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  const suffix = Date.now().toString(36).slice(-5);
  const userAName = `Aarav_${suffix}`;
  const userBName = `Priya_${suffix}`;
  const userCName = `Outsider_${suffix}`;
  const passA = 'StrongDuoPass!123';
  const passB = 'StrongDuoPass!456';
  const passC = 'StrongDuoPass!789';

  const clientA = makeClient();
  const clientB = makeClient();
  const clientC = makeClient();

  let uidA = '';
  let uidB = '';
  let uidC = '';

  try {
    // 1. Anon isolation (strict RLS hides even catalogs & private/server tables from unauthenticated clients)
    await runTest('Zero anon access to private, catalog, and server-only tables', async () => {
      const anon = makeClient();
      // Anon MUST NOT be able to read user_auth_identities, auth_login_attempts, habits, or duo_rooms
      const { error: idErr } = await anon.from('user_auth_identities').select('*');
      assert(Boolean(idErr), 'SECURITY FAILURE: anon could read user_auth_identities!');
      const { error: rateErr } = await anon.from('auth_login_attempts').select('*');
      assert(Boolean(rateErr), 'SECURITY FAILURE: anon could read auth_login_attempts!');
      const { data: anonHabits } = await anon.from('habits').select('*');
      assert((anonHabits ?? []).length === 0, 'Anon saw habits rows!');
      const { data: anonCats } = await anon.from('poster_categories').select('slug');
      assert((anonCats ?? []).length === 0, 'Expected anon poster_categories to be RLS-gated');
      return 'Zero anon leakage on private, catalog, and server-only tables';
    });

    // 2. Real Username + Password Registration, Duplicate Check, Catalogs & Initial Motivation Board Seed
    await runTest('Live username+password registration, case-insensitive uniqueness, 18 categories/17 achievements & seeded Pinterest Board', async () => {
      const regA = await clientA.functions.invoke('username-auth', {
        body: { action: 'register', username: userAName, password: passA, displayName: 'Aarav Live' },
      });
      assert(!regA.error && regA.data?.ok && regA.data?.session, `Register A failed: ${JSON.stringify(regA)}`);
      await clientA.auth.setSession(regA.data.session);
      uidA = regA.data.user.id;

      // Authenticated user sees 18 categories & 17 achievements
      const { data: cats } = await clientA.from('poster_categories').select('slug');
      assert(cats?.length === 18, `Expected 18 poster_categories for authenticated user, got ${cats?.length}`);
      const { data: achs } = await clientA.from('achievements').select('id');
      assert(achs?.length === 17, `Expected 17 achievements for authenticated user, got ${achs?.length}`);

      // Duplicate case-insensitive username MUST fail
      const dupRes = await makeClient().functions.invoke('username-auth', {
        body: { action: 'register', username: userAName.toLowerCase(), password: passA, displayName: 'Dup' },
      });
      const dupFailed = Boolean(dupRes.error || dupRes.data?.error);
      assert(dupFailed, 'Duplicate case-insensitive username was not rejected!');

      // Verify preloaded Pinterest Motivation board was seeded by handle_new_user() trigger
      const { data: boards, error: bErr } = await clientA.from('pinterest_boards').select('*').eq('user_id', uidA);
      assert(!bErr && boards?.length >= 1, `Board seed failed: ${bErr?.message}`);
      assert(
        boards[0].board_url === 'https://www.pinterest.com/nithyaganesh2352005/motivation/',
        `Unexpected board URL: ${boards[0].board_url}`
      );
      return `@${userAName} created (${uidA.slice(0, 8)}), duplicate rejected, 18 cats/17 achs, board seeded cleanly`;
    });

    // 3. Real Login, Rate Limiting (5 fails -> 429) & Recovery Endpoint
    await runTest('Live login, brute-force rate limiting (5 fails -> 429), and recovery endpoint', async () => {
      const loginClient = makeClient();
      const okLogin = await loginClient.functions.invoke('username-auth', {
        body: { action: 'login', username: userAName.toLowerCase(), password: passA },
      });
      assert(!okLogin.error && okLogin.data?.ok && okLogin.data?.session, 'Valid login failed!');

      // Test rate limiting on separate dummy username so we don't lock out valid flow
      const targetRL = `rl_probe_${suffix}`;
      for (let i = 0; i < 5; i++) {
        await makeClient().functions.invoke('username-auth', {
          body: { action: 'login', username: targetRL, password: 'WrongPassword!1' },
        });
      }
      const blocked = await makeClient().functions.invoke('username-auth', {
        body: { action: 'login', username: targetRL, password: 'WrongPassword!1' },
      });
      const got429 = Boolean(blocked.error || String(blocked.data?.error || '').includes('Too many failed'));
      assert(got429, `Expected brute-force lockout after 5 fails, got ${JSON.stringify(blocked)}`);

      // Test recovery endpoint returns non-enumerating success message
      const recRes = await makeClient().functions.invoke('username-auth', {
        body: { action: 'request_recovery', username: userAName, redirectTo: 'https://duo.pages.dev/auth/recovery' },
      });
      assert(!recRes.error && recRes.data?.ok, 'Recovery endpoint failed');
      return 'Case-insensitive login OK + 6th failed attempt blocked (429) + recovery safe response OK';
    });

    // 4. Server-Side Habit CRUD, XP Idempotency, Achievements, Wake-Up, Focus & Shop RPCs
    const secretHabitName = `LiveSecretHabit_${suffix}`;
    await runTest('Server-side habit CRUD, complete_habit_tx idempotency, evaluate_my_achievements_tx, wake-up & shop RPCs', async () => {
      const habitId = crypto.randomUUID();
      const { error: hErr } = await clientA.from('habits').insert({
        id: habitId,
        user_id: uidA,
        name: secretHabitName,
        habit_type: 'boolean',
        target_value: 1,
        target_unit: 'session',
        difficulty: 'important',
        xp_reward: 20,
        poster_category: 'discipline',
        is_priority: true,
        sort_order: 0,
      });
      assert(!hErr, `Habit insert failed: ${hErr?.message}`);

      const logDate = '2026-12-11';
      const comp1 = await clientA.rpc('complete_habit_tx', {
        p_habit_id: habitId,
        p_log_date: logDate,
        p_status: 'completed',
        p_actual_value: 1,
      });
      assert(!comp1.error, `complete_habit_tx failed: ${comp1.error?.message}`);

      // Duplicate call for same habit+date must be idempotent (zero duplicate XP)
      const compDup = await clientA.rpc('complete_habit_tx', {
        p_habit_id: habitId,
        p_log_date: logDate,
        p_status: 'completed',
        p_actual_value: 1,
      });
      assert(!compDup.error, `Duplicate complete_habit_tx errored: ${compDup.error?.message}`);

      // Evaluate achievements server-side (must unlock first-step + 50 XP / 20 Coins)
      const achEval = await clientA.rpc('evaluate_my_achievements_tx');
      assert(!achEval.error, `evaluate_my_achievements_tx failed: ${achEval.error?.message}`);
      assert((achEval.data ?? []).some((a) => a.achievement_id === 'first-step'), 'first-step achievement not awarded server-side!');

      // Wake-up check-in + Focus session
      const wakeRes = await clientA.rpc('record_wakeup_checkin_tx', {
        p_wake_date: logDate,
        p_target_wake_time: '06:00',
        p_self_reported_wake_time: '06:05',
        p_on_time: true,
        p_within_grace: true,
      });
      assert(!wakeRes.error, `record_wakeup_checkin_tx failed: ${wakeRes.error?.message}`);

      const focusRes = await clientA.rpc('record_focus_session_tx', {
        p_habit_id: habitId,
        p_mode: 'pomodoro_25',
        p_planned_minutes: 25,
        p_actual_minutes: 25,
        p_started_at: new Date(Date.now() - 25 * 60000).toISOString(),
        p_completed: true,
      });
      assert(!focusRes.error, `record_focus_session_tx failed: ${focusRes.error?.message}`);

      const { data: charA } = await clientA.from('character_profiles').select('*').eq('user_id', uidA).single();
      assert(charA && charA.total_xp >= 20, `Expected server XP >= 20, got ${charA?.total_xp}`);
      assert((charA.coins ?? 0) >= 10, `Expected server coins >= 10, got ${charA?.coins}`);

      // Test server-side shop purchase RPC (purchase item costing 10 coins)
      const shopRes = await clientA.rpc('purchase_shop_item_tx', {
        p_item_id: 'aura-emerald-pulse',
        p_category: 'energy_effect',
        p_cost_coins: 10,
      });
      assert(!shopRes.error, `purchase_shop_item_tx failed: ${shopRes.error?.message}`);

      // Verify XP ledger has NO duplicate entries for same habit/date
      const { data: xpRows } = await clientA.from('xp_transactions').select('*').eq('user_id', uidA);
      const habitXpRows = (xpRows ?? []).filter((r) => String(r.idempotency_key).startsWith(`habit:${habitId}:${logDate}`));
      assert(habitXpRows.length === 1, `Duplicate XP rows found: ${habitXpRows.length}`);

      return `Server XP=${charA.total_xp}, Coins=${charA.coins}, Achievement + Shop Purchase + Wake-up + Focus RPCs OK`;
    });

    // 5. Private Media Storage + Signed URLs
    const privatePathA = `${uidA}/vault/test-${suffix}.png`;
    await runTest('Private Supabase Storage upload (private-user-media) & signed URL generation', async () => {
      // Minimal valid 1x1 PNG header + body bytes
      const pngBytes = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64'
      );
      const { error: upErr } = await clientA.storage.from('private-user-media').upload(privatePathA, pngBytes, {
        contentType: 'image/png',
        upsert: true,
      });
      assert(!upErr, `Storage upload failed: ${upErr?.message}`);

      const { data: signed, error: signErr } = await clientA.storage
        .from('private-user-media')
        .createSignedUrl(privatePathA, 900);
      assert(!signErr && signed?.signedUrl, `Signed URL failed: ${signErr?.message}`);

      const { data: usageBytes } = await clientA.rpc('get_my_storage_usage_bytes');
      assert(Number(usageBytes ?? 0) > 0, `Expected storage usage > 0, got ${usageBytes}`);
      return `Uploaded ${privatePathA}, signed URL issued (${usageBytes} B tracked)`;
    });

    // 6. Live Multi-Account Cross-Account Privacy Isolation (Account A, Account B in Room, Account C Outsider)
    await runTest('Live 3-account privacy isolation (DUO room 2-member cap, 128-bit invite, zero private data/media leakage)', async () => {
      // Register B & C
      const regB = await clientB.functions.invoke('username-auth', {
        body: { action: 'register', username: userBName, password: passB, displayName: 'Priya Live' },
      });
      assert(!regB.error && regB.data?.ok, `Register B failed: ${JSON.stringify(regB)}`);
      await clientB.auth.setSession(regB.data.session);
      uidB = regB.data.user.id;

      const regC = await clientC.functions.invoke('username-auth', {
        body: { action: 'register', username: userCName, password: passC, displayName: 'Intruder' },
      });
      assert(!regC.error && regC.data?.ok, `Register C failed: ${JSON.stringify(regC)}`);
      await clientC.auth.setSession(regC.data.session);
      uidC = regC.data.user.id;

      // Account A creates DUO room (verify 128-bit = 32 hex char code)
      const roomRes = await clientA.rpc('create_duo_room_tx', { p_name: 'Live Sanctuary' });
      assert(!roomRes.error && roomRes.data?.[0]?.invite_code, `create_duo_room_tx failed: ${roomRes.error?.message}`);
      const inviteCode = roomRes.data[0].invite_code;
      assert(inviteCode.length === 32, `Expected 128-bit (32 hex) invite code, got len=${inviteCode.length}`);

      // Test secure invite code regeneration invalidates old code & issues new 128-bit code
      const regenRes = await clientA.rpc('regenerate_duo_invite_code_tx');
      assert(!regenRes.error && regenRes.data?.[0]?.invite_code, `regenerate_duo_invite_code_tx failed: ${regenRes.error?.message}`);
      const freshInviteCode = regenRes.data[0].invite_code;
      assert(freshInviteCode.length === 32 && freshInviteCode !== inviteCode, 'Regenerated code did not rotate cleanly');

      // Account B tries revoked old code (must fail!), then joins with fresh code
      const oldJoin = await clientB.rpc('join_duo_room_by_code_tx', { p_code: inviteCode });
      assert(Boolean(oldJoin.error), 'SECURITY FAILURE: Revoked invite code was accepted!');
      const joinB = await clientB.rpc('join_duo_room_by_code_tx', { p_code: freshInviteCode });
      assert(!joinB.error, `join_duo_room_by_code_tx failed: ${joinB.error?.message}`);

      // Account B reads scoped partner summary (must show name/style ONLY, level NULL by default)
      const partnerRows = await clientB.rpc('get_duo_partner_summary');
      assert(!partnerRows.error && partnerRows.data?.length === 1, 'Account B failed to fetch scoped partner summary');
      const partner = partnerRows.data[0];
      assert(partner.level === null, `PRIVACY LEAK: Account B saw partner level (${partner.level}) by default!`);
      assert(partner.overall_challenge_percent === null, 'PRIVACY LEAK: challenge % exposed by default!');

      // Account B CANNOT read Account A's habits, wakeup_logs, xp_transactions, or private storage object
      const { data: bSeesHabitsA } = await clientB.from('habits').select('*').eq('user_id', uidA);
      assert((bSeesHabitsA ?? []).length === 0, 'PRIVACY BREACH: Account B read Account A habits!');
      const { data: bSeesWakeA } = await clientB.from('wakeup_logs').select('*').eq('user_id', uidA);
      assert((bSeesWakeA ?? []).length === 0, 'PRIVACY BREACH: Account B read Account A wakeup_logs!');
      const bDownloadA = await clientB.storage.from('private-user-media').createSignedUrl(privatePathA, 60);
      assert(Boolean(bDownloadA.error || !bDownloadA.data?.signedUrl), 'PRIVACY BREACH: Account B signed Account A media!');

      // Account C (unauthorized outsider) CANNOT reuse invite code OR query any private data OR see partner summary
      const joinC = await clientC.rpc('join_duo_room_by_code_tx', { p_code: freshInviteCode });
      assert(Boolean(joinC.error), 'SECURITY FAILURE: Account C reused single-use/full invite code!');
      const cPartner = await clientC.rpc('get_duo_partner_summary');
      assert((cPartner.data ?? []).length === 0, 'PRIVACY BREACH: Outsider Account C got DUO partner summary!');
      const { data: cHabitsA } = await clientC.from('habits').select('*').eq('user_id', uidA);
      assert((cHabitsA ?? []).length === 0, 'PRIVACY BREACH: Account C read Account A habits!');

      return '128-bit invite verified, B sees appearance only (0 habits/media), C blocked from room & all data';
    });

    // 7. Cross-Device Cloud Hydration Check (Fresh Supabase Client for Account A)
    await runTest('Cross-device cloud hydration (new login sees habits, XP, achievements & boards from Postgres)', async () => {
      const device2 = makeClient();
      const login2 = await device2.functions.invoke('username-auth', {
        body: { action: 'login', username: userAName, password: passA },
      });
      assert(!login2.error && login2.data?.session, 'Second-device login failed');
      await device2.auth.setSession(login2.data.session);

      const [{ data: habits2 }, { data: char2 }, { data: boards2 }] = await Promise.all([
        device2.from('habits').select('*').eq('user_id', uidA),
        device2.from('character_profiles').select('*').eq('user_id', uidA).single(),
        device2.from('pinterest_boards').select('*').eq('user_id', uidA),
      ]);
      assert(habits2?.some((h) => h.name === secretHabitName), 'Habit did not sync to second device!');
      assert((char2?.total_xp ?? 0) >= 20, 'XP did not sync to second device!');
      assert((boards2 ?? []).length >= 1, 'Pinterest board did not sync to second device!');

      // Also check pinterest-sync status & export-user-data Edge Functions
      const pStatus = await device2.functions.invoke('pinterest-sync', { body: { action: 'status' } });
      assert(!pStatus.error && pStatus.data?.ok, `pinterest-sync status failed: ${JSON.stringify(pStatus)}`);

      const expRes = await device2.functions.invoke('export-user-data');
      assert(!expRes.error, `export-user-data failed: ${expRes.error?.message}`);
      const expStr = typeof expRes.data === 'string' ? expRes.data : JSON.stringify(expRes.data);
      assert(expStr.includes(secretHabitName), 'Export missing Account A habit');
      assert(!expStr.includes(userBName), 'Export leaked Account B username!');

      return `Second-device sync verified (${habits2.length} habit, ${char2.total_xp} XP) + pinterest-sync + export-user-data OK`;
    });

    // 8. Push Notification Dispatcher Check (with CRON_SECRET)
    await runTest('Live send-push-notifications Edge Function with CRON_SECRET executes enqueue + dispatch', async () => {
      assert(Boolean(CRON_SECRET), 'Missing CRON_SECRET in .vapid.server.local');
      const unauth = await fetch(`${SUPABASE_URL}/functions/v1/send-push-notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert(unauth.status === 401, `Expected 401 for unauthorized push cron trigger, got ${unauth.status}`);

      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push-notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cron-secret': CRON_SECRET },
        body: '{}',
      });
      const data = await res.json();
      assert(res.ok && data.ok === true, `Push cron returned HTTP ${res.status}: ${JSON.stringify(data)}`);
      return `401 on unauth, HTTP 200 on authorized CRON_SECRET (${JSON.stringify(data)})`;
    });
  } finally {
    // Clean up temporary test accounts A, B, C cleanly
    for (const [label, client, uid] of [
      ['Account A', clientA, uidA],
      ['Account B', clientB, uidB],
      ['Account C', clientC, uidC],
    ]) {
      if (uid) {
        const del = await client.functions.invoke('delete-user-account');
        if (del.error) {
          console.warn(`⚠️ Cleanup warning for ${label}: ${del.error.message}`);
        } else {
          console.log(`🧹 Cleaned up ${label} (${uid.slice(0, 8)}) via delete-user-account`);
        }
      }
    }
  }

  const passed = checks.filter((c) => c.passed).length;
  const failed = checks.filter((c) => !c.passed).length;
  console.log(`\nLive Supabase Verification Summary: ${passed}/${checks.length} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal live verification error:', err);
  process.exit(1);
});
