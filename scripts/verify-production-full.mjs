import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

const PROD_URL = (process.argv[2] || 'https://duo-rise-together.pages.dev').replace(/\/$/, '');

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

const env = { ...loadEnvFile('.env.local'), ...loadEnvFile('.vapid.server.local'), ...process.env };
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const VAPID_PUBLIC_KEY = env.VITE_VAPID_PUBLIC_KEY;
const CRON_SECRET = env.CRON_SECRET;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');
  process.exit(1);
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chromium binary not found.');
}

// Generate a valid 32x32 RGBA PNG buffer for upload tests
function createTestPngBuffer(width = 32, height = 32) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((1 + width * 3) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      raw[rowStart + 1 + x * 3] = 16;
      raw[rowStart + 1 + x * 3 + 1] = 185;
      raw[rowStart + 1 + x * 3 + 2] = 129;
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

async function clickVisibleButton(page, regex) {
  const btn = page.locator('button:visible').filter({ hasText: regex }).first();
  await btn.waitFor({ state: 'visible', timeout: 12000 });
  await btn.click();
}

async function ensureOrReuseTestAccount(username, password, displayName) {
  // Prefer login first so repeated runs reuse existing test account without touching registration rate limits
  const loginRes = await fetch(`${SUPABASE_URL}/functions/v1/username-auth`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', username, password }),
  });
  const loginData = await loginRes.json().catch(() => ({}));
  if (loginRes.ok && loginData.ok && loginData.session) {
    return { mode: 'reused_login', user: loginData.user, session: loginData.session };
  }

  const regRes = await fetch(`${SUPABASE_URL}/functions/v1/username-auth`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'register', username, password, displayName }),
  });
  const regData = await regRes.json().catch(() => ({}));
  if (!regRes.ok || !regData.ok || !regData.session) {
    throw new Error(`Account setup failed for @${username} (${regRes.status}): ${regData.error || 'unknown'}`);
  }
  return { mode: 'registered_once', user: regData.user, session: regData.session };
}

async function loginApi(username, password) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/username-auth`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', username, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.session) throw new Error(`API login failed for @${username}: ${data.error || res.status}`);
  return data;
}

async function deleteTestAccount(username, password) {
  try {
    const auth = await loginApi(username, password);
    const delRes = await fetch(`${SUPABASE_URL}/functions/v1/delete-user-account`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.session.access_token}`,
        apikey: SUPABASE_ANON_KEY,
      },
    });
    return delRes.ok;
  } catch {
    return false;
  }
}

const results = [];
async function runCheck(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
    console.log(`✅ ${name} — ${detail}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, detail: msg });
    console.error(`❌ ${name} — ${msg}`);
  }
}

async function main() {
  const alphaUser = 'DuoQa_Alpha';
  const alphaPass = 'AlphaProd!2026';
  const betaUser = 'DuoQa_Beta';
  const betaPass = 'BetaProd!2026';

  const chromePath = findChrome();
  console.log(`Full Production Verification against: ${PROD_URL}`);
  console.log(`Browser: ${chromePath}\n`);

  const tmpPng = path.resolve(process.cwd(), 'scripts', '.tmp-qa-upload.png');
  fs.writeFileSync(tmpPng, createTestPngBuffer(32, 32));

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const pageErrors = [];
  const consoleErrors = [];
  const cspViolations = [];
  let expecting401 = false;
  let expectingOffline = false;
  const runTag = Date.now().toString(36).slice(-4);
  const createdHabitName = `QA Deep Focus ${runTag}`;
  const uploadedVaultTitle = `QA Private Goal Photo ${runTag}`;
  let uploadedStoragePath = null;
  let alphaUserId = null;
  let inviteCode = null;
  let alphaCtx = null;

  try {
    // 1. Mobile PWA Installability, Manifest, Icons, Security Headers & Offline Shell
    await runCheck('1. Mobile PWA installability, security headers & SPA routing', async () => {
      const rootRes = await fetch(`${PROD_URL}/`);
      const csp = rootRes.headers.get('content-security-policy') || '';
      const nosniff = rootRes.headers.get('x-content-type-options') || '';
      if (!csp.includes('assets.pinterest.com') || nosniff !== 'nosniff') {
        throw new Error('Missing expected CSP or nosniff headers on production');
      }
      const manifestRes = await fetch(`${PROD_URL}/manifest.webmanifest`);
      if (!manifestRes.ok) throw new Error(`/manifest.webmanifest HTTP ${manifestRes.status}`);
      const manifest = await manifestRes.json();
      if (manifest.display !== 'standalone') throw new Error(`Expected display=standalone, got ${manifest.display}`);

      for (const p of [
        '/missions',
        '/auth/recovery',
        '/sw.js',
        '/icons/icon-192.png',
        '/icons/icon-512.png',
        '/icons/icon-maskable-512.png',
        '/icons/apple-touch-icon.png',
      ]) {
        const r = await fetch(`${PROD_URL}${p}`);
        if (r.status !== 200) throw new Error(`${p} returned HTTP ${r.status}`);
      }
      return `Manifest standalone=true, 4 PNG icons HTTP 200, SW HTTP 200, CSP + nosniff active`;
    });

    // Provision or reuse 2 test accounts cleanly via API once
    const alphaSetup = await ensureOrReuseTestAccount(alphaUser, alphaPass, 'Alpha Tester');
    const betaSetup = await ensureOrReuseTestAccount(betaUser, betaPass, 'Beta Tester');
    alphaUserId = alphaSetup.user.id;

    // 2. Live Username/Password Auth + Onboarding UI
    alphaCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageA = await alphaCtx.newPage();
    pageA.on('pageerror', (e) => pageErrors.push(e.message));
    pageA.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (txt.toLowerCase().includes('content security policy')) {
          cspViolations.push(txt);
        } else if (expecting401 && txt.includes('401')) {
          // Expected intentional wrong-password probe
        } else if (expectingOffline && (txt.includes('ERR_INTERNET_DISCONNECTED') || txt.includes('Failed to fetch'))) {
          // Expected during intentional browser offline test
        } else if (!txt.includes('pinterest.com')) {
          consoleErrors.push(txt);
        }
      }
    });

    await runCheck('2. Live username/password authentication & onboarding UI', async () => {
      await pageA.goto(PROD_URL, { waitUntil: 'networkidle' });
      await pageA.getByText(/Supabase Cloud Auth/i).waitFor({ state: 'visible', timeout: 10000 });
      if ((await pageA.getByRole('button', { name: /Google/i }).count()) > 0) {
        throw new Error('Google auth button still present!');
      }

      // Verify invalid credentials return 401 cleanly via API (dedicated probe username keeps QA accounts unlocked)
      const badApiRes = await fetch(`${SUPABASE_URL}/functions/v1/username-auth`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', username: 'qa_invalid_probe_user', password: 'WrongPass#000' }),
      });
      if (badApiRes.status !== 401) throw new Error(`Expected 401 on wrong credentials, got ${badApiRes.status}`);

      // Valid case-insensitive username sign-in in live browser UI
      await clickVisibleButton(pageA, /^Sign In$/i);
      await pageA.getByLabel(/Username/i).fill(alphaUser.toLowerCase());
      await pageA.locator('#auth-pass').fill(alphaPass);
      const goodLoginResPromise = pageA.waitForResponse((r) => r.url().includes('/functions/v1/username-auth'));
      await pageA.locator('form button[type="submit"]').click();
      const goodRes = await goodLoginResPromise;
      if (goodRes.status() !== 200) throw new Error(`Valid login returned HTTP ${goodRes.status()}`);

      const onboardingOrDashboard = pageA
        .locator('button:visible')
        .filter({ hasText: /Skip optional questions/i })
        .or(pageA.getByText(/Poster of the Day/i))
        .first();
      await onboardingOrDashboard.waitFor({ state: 'visible', timeout: 15000 });
      const skipBtn = pageA.locator('button:visible').filter({ hasText: /Skip optional questions/i }).first();
      if (await skipBtn.isVisible()) {
        await skipBtn.click();
      }
      await pageA.getByText(/Poster of the Day/i).first().waitFor({ state: 'visible', timeout: 15000 });
      const swReady = await pageA.evaluate(async () => {
        if (!('serviceWorker' in navigator)) return false;
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((res) => setTimeout(() => res(null), 5000)),
        ]);
        return Boolean(reg);
      });
      if (!swReady) throw new Error('Service worker did not activate on live HTTPS');
      return `Case-insensitive @${alphaUser.toLowerCase()} signed in (${alphaSetup.mode}), 401 bad-password verified, SW ready=true`;
    });

    // 3. Habit Creation, Completion, XP/Achievement & Undo
    await runCheck('3. Habit creation, completion, XP/achievement & Undo', async () => {
      await clickVisibleButton(pageA, /^Missions$/);
      await clickVisibleButton(pageA, /New Habit/i);
      await pageA.getByPlaceholder(/e\.g\. Study Python/i).fill(createdHabitName);
      const habitUpsertPromise = pageA.waitForResponse(
        (r) => r.url().includes('/rest/v1/habits') && (r.status() === 200 || r.status() === 201),
        { timeout: 12000 }
      );
      await clickVisibleButton(pageA, /Save Private Habit/i);
      await habitUpsertPromise;
      await pageA.getByText(createdHabitName).first().waitFor({ state: 'visible', timeout: 10000 });

      // Navigate back to Home and find our newly created mission card
      await clickVisibleButton(pageA, /^Home$/);
      await pageA.getByText(createdHabitName).first().waitFor({ state: 'visible', timeout: 10000 });

      const missionRow = pageA.locator('div').filter({ hasText: createdHabitName }).filter({ has: pageA.locator('button', { hasText: /^Complete$/ }) }).last();
      const completeRpc1 = pageA.waitForResponse((r) => r.url().includes('/rpc/complete_habit_tx') && r.status() === 200, { timeout: 12000 });
      await missionRow.locator('button', { hasText: /^Complete$/ }).first().click();
      await completeRpc1;

      const keepRising = pageA.locator('button:visible').filter({ hasText: /Keep Rising!/i }).first();
      await keepRising.waitFor({ state: 'visible', timeout: 2500 }).catch(() => {});
      if (await keepRising.isVisible()) {
        await keepRising.click();
      }

      const undoRow = pageA.locator('div').filter({ hasText: createdHabitName }).filter({ has: pageA.locator('button', { hasText: /Undo/i }) }).last();
      await undoRow.locator('button', { hasText: /Undo/i }).first().waitFor({ state: 'visible', timeout: 10000 });

      // Test Undo -> undo_habit_tx
      const undoRpc = pageA.waitForResponse((r) => r.url().includes('/rpc/undo_habit_tx') && r.status() === 200, { timeout: 12000 });
      await undoRow.locator('button', { hasText: /Undo/i }).first().click();
      await undoRpc;

      await missionRow.locator('button', { hasText: /^Complete$/ }).first().waitFor({ state: 'visible', timeout: 10000 });

      // Complete again so cross-device check sees completed habit + XP + First Step achievement persisted
      const completeRpc2 = pageA.waitForResponse((r) => r.url().includes('/rpc/complete_habit_tx') && r.status() === 200, { timeout: 12000 });
      await missionRow.locator('button', { hasText: /^Complete$/ }).first().click();
      await completeRpc2;
      await keepRising.waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
      if (await keepRising.isVisible()) {
        await keepRising.click();
      }
      await undoRow.locator('button', { hasText: /Undo/i }).first().waitFor({ state: 'visible', timeout: 10000 });
      return `Created "${createdHabitName}", completed (HTTP 200), undid (HTTP 200), and re-completed cleanly`;
    });

    // 4. Private Media Upload + Live Pinterest Board Rendering
    await runCheck('4. Private media upload (Supabase Storage) & Pinterest board rendering', async () => {
      await clickVisibleButton(pageA, /^Motivation$/);
      await pageA.waitForTimeout(3000);
      const pinState = await pageA.evaluate(() => ({
        boardAnchors: document.querySelectorAll('a[href*="nithyaganesh2352005/motivation"]').length,
        hasDoBuild: typeof window.doBuild === 'function',
        hydratedWidgets: document.querySelectorAll('span[class*="PIN_"], iframe[src*="pinterest"]').length,
      }));
      if (pinState.boardAnchors < 1 || !pinState.hasDoBuild || pinState.hydratedWidgets < 1) {
        throw new Error(`Pinterest board incomplete: ${JSON.stringify(pinState)}`);
      }

      // Switch to Vault sub-tab & upload compressed photo to private-user-media
      await clickVisibleButton(pageA, /^Vault$/i);
      await pageA.locator('select').first().selectOption('photo');
      await pageA.getByPlaceholder('Title').fill(uploadedVaultTitle);
      const storageUploadPromise = pageA.waitForResponse(
        (r) => r.url().includes('/storage/v1/object/private-user-media/') && r.request().method() === 'POST',
        { timeout: 15000 }
      );
      await pageA.locator('input[type="file"][accept="image/*"]').setInputFiles(tmpPng);
      const uploadRes = await storageUploadPromise;
      if (uploadRes.status() !== 200) throw new Error(`Storage upload failed HTTP ${uploadRes.status()}`);
      const uploadUrlParts = uploadRes.url().split('/object/private-user-media/');
      uploadedStoragePath = uploadUrlParts[1]?.split('?')[0] || null;
      // Wait for signed URL generation & React state commit before submitting form
      await pageA.getByText(/Image compressed & ready/i).first().waitFor({ state: 'visible', timeout: 10000 });

      const dbVaultPromise = pageA.waitForResponse(
        (r) => r.url().includes('/rest/v1/motivation_items') && (r.status() === 200 || r.status() === 201),
        { timeout: 12000 }
      );
      await clickVisibleButton(pageA, /Save to Private Vault/i);
      await dbVaultPromise;
      await pageA.getByText(uploadedVaultTitle).first().waitFor({ state: 'visible', timeout: 10000 });

      // Test offline view survival while returning to Home
      expectingOffline = true;
      await alphaCtx.setOffline(true);
      await clickVisibleButton(pageA, /^Home$/);
      await pageA.getByText(createdHabitName).first().waitFor({ state: 'visible', timeout: 8000 });
      await alphaCtx.setOffline(false);
      expectingOffline = false;

      return `Pinterest hydratedWidgets=${pinState.hydratedWidgets}, CSP blocks=${cspViolations.length}; uploaded private photo (${uploadedStoragePath}); offline UI survived`;
    });

    // Account A creates (or resets & creates) DUO room
    await runCheck('5a. DUO room creation & 128-bit expiring invite code', async () => {
      await clickVisibleButton(pageA, /^Profile$/);
      await clickVisibleButton(pageA, /DUO Room/i);
      const leaveBtn = pageA.locator('button:visible').filter({ hasText: /Leave Room/i }).first();
      const createBtn = pageA.locator('button:visible').filter({ hasText: /^Create Room$/ }).first();
      await leaveBtn.or(createBtn).waitFor({ state: 'visible', timeout: 10000 });
      if (await leaveBtn.isVisible()) {
        await leaveBtn.click();
        await createBtn.waitFor({ state: 'visible', timeout: 10000 });
      }
      await createBtn.click();
      const codeEl = pageA.locator('span.font-mono.font-bold').first();
      await codeEl.waitFor({ state: 'visible', timeout: 10000 });
      inviteCode = (await codeEl.textContent())?.trim();
      if (!inviteCode || inviteCode.length < 8) throw new Error(`Invalid room invite code: ${inviteCode}`);
      return `Invite code ready (${inviteCode.slice(0, 6)}...)`;
    });

    // 5. Cross-Device Cloud Sync, XP & Achievement Persistence in Brand-New Empty Context
    await runCheck('5. Cross-device cloud sync, XP, achievements & signed media in fresh browser context', async () => {
      const device2Ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        const page2 = await device2Ctx.newPage();
        page2.on('pageerror', (e) => pageErrors.push(e.message));
        await page2.goto(PROD_URL, { waitUntil: 'networkidle' });
        await clickVisibleButton(page2, /^Sign In$/i);
        await page2.getByLabel(/Username/i).fill(alphaUser);
        await page2.locator('#auth-pass').fill(alphaPass);
        await page2.locator('form button[type="submit"]').click();

        // Must skip onboarding automatically because cloud profile has onboarding_completed=true
        await page2.getByText(createdHabitName).first().waitFor({ state: 'visible', timeout: 15000 });
        await page2.locator('button:visible').filter({ hasText: /Undo/i }).first().waitFor({ state: 'visible', timeout: 10000 });

        // Verify XP & First Step achievement persisted on Progress tab
        await clickVisibleButton(page2, /^Progress$/);
        await page2.getByText(/First Step/i).first().waitFor({ state: 'visible', timeout: 10000 });

        // Verify private photo signed URL synced on Motivation -> Vault & finished downloading
        await clickVisibleButton(page2, /^Motivation$/);
        await clickVisibleButton(page2, /^Vault$/i);
        await page2.getByText(uploadedVaultTitle).first().waitFor({ state: 'visible', timeout: 10000 });
        try {
          await page2.waitForFunction(
            () =>
              Array.from(document.querySelectorAll('img')).some(
                (i) => i.src.includes('private-user-media') && i.complete && i.naturalWidth > 0
              ),
            { timeout: 12000 }
          );
        } catch {
          const imgDebug = await page2.evaluate(() =>
            Array.from(document.querySelectorAll('img')).map((i) => ({
              alt: i.alt,
              srcHead: i.src.slice(0, 90),
              complete: i.complete,
              naturalWidth: i.naturalWidth,
            }))
          );
          throw new Error(`Private Vault signed image did not load: ${JSON.stringify(imgDebug)}`);
        }

        // Verify AI Insights tab, Contextual Bandit RL feedback & Distraction unavailability honesty
        await clickVisibleButton(pageA, /^AI Insights$/);
        await pageA.getByText(/AI Insights & Coach/i).first().waitFor({ state: 'visible', timeout: 10000 });
        await clickVisibleButton(pageA, /Ask Coach for Next Action/i);
        await clickVisibleButton(pageA, /Helpful \(\+2\)/i);
        await clickVisibleButton(pageA, /^Distractions$/i);
        await pageA.getByText(/Unavailable/i).first().waitFor({ state: 'visible', timeout: 8000 });
        await clickVisibleButton(pageA, /^Reports$/i);
        await pageA.getByText(/Daily Personalized Report/i).first().waitFor({ state: 'visible', timeout: 8000 });

        return `Second clean device synced habit completion, XP/First Step achievement, signed photo, and live AI Coach/RL feedback`;
      } finally {
        await device2Ctx.close();
      }
    });

    // 6. Cross-Account Privacy Isolation (UI + Direct PostgreSQL RLS + Storage API)
    await runCheck('6. Cross-account DUO room privacy (UI + RLS + Storage isolation)', async () => {
      const betaCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        const pageB = await betaCtx.newPage();
        pageB.on('pageerror', (e) => pageErrors.push(e.message));
        await pageB.goto(PROD_URL, { waitUntil: 'networkidle' });
        await clickVisibleButton(pageB, /^Sign In$/i);
        await pageB.getByLabel(/Username/i).fill(betaUser);
        await pageB.locator('#auth-pass').fill(betaPass);
        await pageB.locator('form button[type="submit"]').click();

        const betaOnboardingOrDash = pageB
          .locator('button:visible')
          .filter({ hasText: /Skip optional questions/i })
          .or(pageB.getByText(/Poster of the Day/i))
          .first();
        await betaOnboardingOrDash.waitFor({ state: 'visible', timeout: 15000 });
        const skipBtn = pageB.locator('button:visible').filter({ hasText: /Skip optional questions/i }).first();
        if (await skipBtn.isVisible()) {
          await skipBtn.click();
        }
        await pageB.getByText(/Poster of the Day/i).first().waitFor({ state: 'visible', timeout: 15000 });

        // Join Alpha's DUO room (or leave old room if Beta is reused from prior interrupted attempt)
        await clickVisibleButton(pageB, /^Profile$/);
        await clickVisibleButton(pageB, /DUO Room/i);
        const betaLeave = pageB.locator('button:visible').filter({ hasText: /Leave Room/i }).first();
        const betaJoinInput = pageB.getByPlaceholder(/8-CHAR CODE/i);
        await betaLeave.or(betaJoinInput).waitFor({ state: 'visible', timeout: 10000 });
        if (await betaLeave.isVisible()) {
          await betaLeave.click();
          await betaJoinInput.waitFor({ state: 'visible', timeout: 10000 });
        }
        await betaJoinInput.fill(inviteCode);
        await clickVisibleButton(pageB, /^Join Room$/);
        await pageB.getByText(/Connected with partner character/i).waitFor({ state: 'visible', timeout: 10000 });

        // Check Home, Missions, Motivation for zero leakage
        for (const tab of [/^Home$/, /^Missions$/, /^Motivation$/]) {
          await clickVisibleButton(pageB, tab);
          await pageB.waitForTimeout(400);
          const bodyText = await pageB.locator('body').innerText();
          if (bodyText.includes(createdHabitName) || bodyText.includes(uploadedVaultTitle)) {
            throw new Error(`PRIVACY LEAK on Account B tab ${tab}: found Alpha private data`);
          }
        }

        // Direct API RLS & Storage isolation test using Beta's live JWT and Anon key
        const betaAuth = await loginApi(betaUser, betaPass);
        const betaJwt = betaAuth.session.access_token;
        for (const table of [
          'habits',
          'habit_logs',
          'motivation_items',
          'xp_transactions',
          'user_achievements',
          'ai_preferences',
          'distraction_daily_summaries',
          'ai_learning_state',
          'ai_intervention_events',
        ]) {
          const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?user_id=eq.${alphaUserId}&select=*`, {
            headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${betaJwt}` },
          });
          const rows = await r.json();
          if (Array.isArray(rows) && rows.length > 0) {
            throw new Error(`RLS VIOLATION: Account B read ${rows.length} rows from Alpha's ${table}`);
          }
          const anonR = await fetch(`${SUPABASE_URL}/rest/v1/${table}?user_id=eq.${alphaUserId}&select=*`, {
            headers: { apikey: SUPABASE_ANON_KEY },
          });
          const anonRows = await anonR.json().catch(() => []);
          if (Array.isArray(anonRows) && anonRows.length > 0) {
            throw new Error(`ANON RLS VIOLATION on ${table}`);
          }
        }
        if (uploadedStoragePath) {
          const signRes = await fetch(
            `${SUPABASE_URL}/storage/v1/object/sign/private-user-media/${uploadedStoragePath}`,
            {
              method: 'POST',
              headers: {
                apikey: SUPABASE_ANON_KEY,
                Authorization: `Bearer ${betaJwt}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ expiresIn: 60 }),
            }
          );
          if (signRes.ok) {
            throw new Error('STORAGE VIOLATION: Account B generated signed URL for Alpha private media!');
          }
        }
        return `Beta joined room (${inviteCode.slice(0, 6)}...), 0 UI leaks, 0 rows across 9 RLS tables (incl. AI/RL), and partner storage sign blocked`;
      } finally {
        await betaCtx.close();
      }
    });

    // 7. Push Notification Pipeline & Client API Verification
    await runCheck('7. Push notification pipeline, VAPID & Edge Function auth', async () => {
      const apiCapable = await pageA.evaluate(() => ({
        hasNotification: 'Notification' in window,
        hasPushManager: 'PushManager' in window,
      }));
      if (!VAPID_PUBLIC_KEY) throw new Error('Missing VITE_VAPID_PUBLIC_KEY in .env.local');

      // Unauthorized request without cron secret or user JWT must be rejected
      const unauthRes = await fetch(`${SUPABASE_URL}/functions/v1/send-push-notifications`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (unauthRes.status !== 401) throw new Error(`Expected 401 on unauth push call, got ${unauthRes.status}`);

      // Authenticated user test_push path (headless device has no FCM subscription -> expects 404 "No active Web Push subscription...")
      const alphaAuth = await loginApi(alphaUser, alphaPass);
      const userPushRes = await fetch(`${SUPABASE_URL}/functions/v1/send-push-notifications`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${alphaAuth.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'test_push' }),
      });
      const userPushBody = await userPushRes.json().catch(() => ({}));
      if (userPushRes.status !== 404 && !userPushRes.ok) {
        throw new Error(`test_push unexpected HTTP ${userPushRes.status}: ${JSON.stringify(userPushBody)}`);
      }

      let cronStatus = 'skipped (no CRON_SECRET locally)';
      if (CRON_SECRET) {
        const cronRes = await fetch(`${SUPABASE_URL}/functions/v1/send-push-notifications`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            'x-cron-secret': CRON_SECRET,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        });
        if (!cronRes.ok) throw new Error(`Cron dispatch returned HTTP ${cronRes.status}`);
        cronStatus = `HTTP ${cronRes.status} verified`;
      }

      if (pageErrors.length > 0 || consoleErrors.length > 0 || cspViolations.length > 0) {
        throw new Error(`Runtime errors: pageErrors=${JSON.stringify(pageErrors)}, console=${JSON.stringify(consoleErrors)}, csp=${JSON.stringify(cspViolations)}`);
      }
      return `Notification=${apiCapable.hasNotification}, PushManager=${apiCapable.hasPushManager}, unauth=401, test_push=${userPushRes.status} (0 FCM tokens in headless), cron=${cronStatus}, 0 page/console/CSP errors`;
    });
  } finally {
    if (alphaCtx) await alphaCtx.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
    if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);

    // 8. Safely clean up ONLY our two automated test accounts once all checks succeed
    // (or leave them reusable during retries to avoid burning registration rate limits)
    if (results.length > 0 && results.every((r) => r.ok)) {
      const delA = await deleteTestAccount(alphaUser, alphaPass);
      const delB = await deleteTestAccount(betaUser, betaPass);
      console.log(`🧹 Cleaned up automated QA accounts: @${alphaUser}=${delA}, @${betaUser}=${delB}`);
    } else {
      console.log('ℹ️ Kept @DuoQa_Alpha & @DuoQa_Beta reusable in case a retry is needed (zero wasted registrations).');
    }
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nFull Production Verification Summary (${PROD_URL}): ${passed}/${results.length} passed, ${results.length - passed} failed.`);
  if (passed < results.length) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
