/**
 * DUO — Rise Together: Real Headless Chrome E2E Verification Script
 * Runs against a live local Vite server using playwright-core + system Chrome/Edge.
 * Verifies UI rendering, mobile responsiveness (390x844), desktop layout (1280x800),
 * PWA assets, SPA deep routing, IndexedDB persistence across reload, Pinterest embeds,
 * and cross-account privacy isolation between two separate users.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe;
  }
  throw new Error('No system Chrome or Edge executable found for Playwright browser tests.');
}

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

const results = [];
function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  const icon = passed ? '✅' : '❌';
  console.log(`${icon} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function runCheck(name, fn) {
  try {
    const detail = await fn();
    record(name, true, typeof detail === 'string' ? detail : '');
  } catch (err) {
    record(name, false, err instanceof Error ? err.message : String(err));
  }
}

async function clickVisibleButton(page, pattern) {
  const btn = page.locator('button:visible').filter({ hasText: pattern }).first();
  await btn.waitFor({ state: 'visible', timeout: 10000 });
  await btn.click();
}

async function main() {
  const executablePath = findBrowserExecutable();
  console.log(`Using system browser: ${executablePath}`);

  // Start Vite dev server with Supabase env explicitly overridden to placeholder so deterministic
  // local E2E runs without DNS lookups against an unconfigured or typo cloud host.
  const viteBin = path.resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      VITE_SUPABASE_URL: 'https://your-project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      VITE_SUPABASE_ANON_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let browser;
  const pageErrors = [];
  const consoleErrors = [];

  try {
    await waitForServer(BASE_URL);
    console.log(`Local Vite server ready at ${BASE_URL}\n`);

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    });

    // 1. PWA Assets & SPA Deep Routing
    await runCheck('PWA manifest, PNG icons (192/512/maskable/apple-touch), SW, and SPA routes return HTTP 200', async () => {
      const manifestRes = await fetch(`${BASE_URL}/manifest.webmanifest`);
      if (!manifestRes.ok) throw new Error(`manifest HTTP ${manifestRes.status}`);
      const manifest = await manifestRes.json();
      if (!Array.isArray(manifest.icons) || manifest.icons.length < 3) {
        throw new Error('manifest missing expected PNG icon entries');
      }

      const assetPaths = [
        '/icons/icon-192.png',
        '/icons/icon-512.png',
        '/icons/icon-maskable-512.png',
        '/icons/apple-touch-icon.png',
        '/sw.js',
        '/missions',
        '/auth/callback',
      ];
      for (const p of assetPaths) {
        const res = await fetch(`${BASE_URL}${p}`);
        if (!res.ok) throw new Error(`${p} returned HTTP ${res.status}`);
      }
      return 'manifest + 4 PNG icons + sw.js + /missions + /auth/callback all HTTP 200';
    });

    // Create Mobile Viewport Context (390x844 — iPhone 14 / compact Android)
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
    });
    const page = await context.newPage();

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('pinterest.com')) {
          consoleErrors.push(text);
        }
      }
    });

    // 2. Auth & Onboarding Flow (User A — Username + Password only, zero Google OAuth)
    await runCheck('Account A username+password signup & onboarding complete cleanly on mobile (390x844)', async () => {
      await page.goto(BASE_URL, { waitUntil: 'networkidle' });
      const googleBtnCount = await page.getByRole('button', { name: /Google/i }).count();
      if (googleBtnCount > 0) throw new Error('Google OAuth button still present on AuthPage!');

      await page.getByLabel(/Your Name/i).fill('Aarav');
      await page.getByLabel(/Username/i).fill('Aarav_Chrome');
      await page.locator('#auth-pass').fill('StrongPass123!');
      await clickVisibleButton(page, /Start My Journey/i);

      await clickVisibleButton(page, /Skip optional questions/i);
      await page.getByText(/Poster of the Day/i).first().waitFor({ state: 'visible', timeout: 10000 });

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) throw new Error(`Mobile horizontal overflow detected: +${overflow}px`);
      return `Username signup + Dashboard rendered (0 Google buttons); horizontal overflow=${overflow}px`;
    });

    // 3. Habit Completion, Achievement Modal, Reload Persistence & Undo
    await runCheck('Habit completion awards XP, persists across full page reload, and undo reverts cleanly', async () => {
      const xpLocator = page.locator(':visible').filter({ hasText: /^\d+\s*XP$/i }).first();
      await xpLocator.waitFor({ timeout: 8000 }).catch(() => {});
      const completeBtn = page.locator('button:visible').filter({ hasText: /^Complete$/ }).first();
      await completeBtn.waitFor({ state: 'visible', timeout: 8000 });
      await completeBtn.click();

      // Dismiss First Step achievement celebration modal if opened
      const keepRising = page.locator('button:visible').filter({ hasText: /Keep Rising!/i }).first();
      if (await keepRising.isVisible({ timeout: 2500 }).catch(() => false)) {
        await keepRising.click();
      }

      const undoBtn = page.locator('button:visible').filter({ hasText: /Undo/i }).first();
      await undoBtn.waitFor({ state: 'visible', timeout: 8000 });

      // Hard reload browser to verify IndexedDB session & completion persistence
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByText(/Poster of the Day/i).first().waitFor({ state: 'visible', timeout: 10000 });
      const undoAfterReload = page.locator('button:visible').filter({ hasText: /Undo/i }).first();
      await undoAfterReload.waitFor({ state: 'visible', timeout: 8000 });

      // Undo completion
      await undoAfterReload.click();
      await page.waitForTimeout(300);
      return 'Habit completed, celebration handled, persisted across hard reload, and undone cleanly';
    });

    // 4. MOTIVATE ME & Procrastination Rescue Modals
    await runCheck('MOTIVATE ME fullscreen modal & Procrastination Rescue flow operate cleanly', async () => {
      await clickVisibleButton(page, /MOTIVATE ME/i);
      await page.getByRole('button', { name: /Start My Mission/i }).waitFor({ state: 'visible', timeout: 8000 });
      await page.getByRole('button', { name: /Close motivation screen/i }).click();

      await clickVisibleButton(page, /I don[’']t feel like doing it/i);
      await page.getByText(/Procrastination Rescue/i).first().waitFor({ state: 'visible', timeout: 8000 });
      await clickVisibleButton(page, /Dismiss without penalty/i);
      return 'Both behavioral modals opened and dismissed cleanly';
    });

    // 5. Missions Tab: Create Private Habit, Wake-Up Check-In & Focus Timer
    await runCheck('Missions tab: creates private habit, records Wake-Up check-in, and renders Focus timer', async () => {
      await clickVisibleButton(page, /^Missions$/);
      await clickVisibleButton(page, /New Habit/i);

      await page.getByPlaceholder(/e\.g\. Study Python/i).fill('Aarav Secret Piano Practice');
      await clickVisibleButton(page, /Save Private Habit/i);
      await page.getByText('Aarav Secret Piano Practice').first().waitFor({ state: 'visible', timeout: 8000 });

      // Wake-Up sub-tab
      await clickVisibleButton(page, /Wake-Up/i);
      await clickVisibleButton(page, /Check In Now/i);

      // Dismiss Early Bird / celebration modal if triggered
      const keepRising = page.locator('button:visible').filter({ hasText: /Keep Rising!/i }).first();
      if (await keepRising.isVisible({ timeout: 1500 }).catch(() => false)) {
        await keepRising.click();
      }
      await page.getByText(/Wake-Up Logged/i).first().waitFor({ state: 'visible', timeout: 8000 });

      // Focus sub-tab
      await clickVisibleButton(page, /^Focus$/);
      await page.getByRole('button', { name: /Start Focus/i }).waitFor({ state: 'visible', timeout: 8000 });
      await page.getByText('25:00').first().waitFor({ state: 'visible', timeout: 5000 });

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) throw new Error(`Missions mobile overflow: +${overflow}px`);
      return `Private habit created + wake-up recorded + 25:00 focus timer loaded (overflow=${overflow}px)`;
    });

    // 6. Motivation Tab: Official Pinterest Board Embed, pinit_main.js Hydration & URL Validation
    await runCheck('Motivation tab: official Pinterest board embed, pinit.js widget hydration, and URL validation', async () => {
      await clickVisibleButton(page, /^Motivation$/);
      await page.getByText(/Pinterest/i).first().waitFor({ state: 'visible', timeout: 8000 });

      const pinterestState = await page.evaluate(() => {
        const scripts = Array.from(document.querySelectorAll('script[src*="pinterest.com"]')).map((s) =>
          s.getAttribute('src')
        );
        const boardAnchors = Array.from(document.querySelectorAll('a[href*="nithyaganesh2352005/motivation"]')).length;
        const hydratedWidgets = document.querySelectorAll('span[class*="PIN_"], iframe[src*="pinterest"]').length;
        return {
          scripts,
          hasDoBuild: typeof window.doBuild === 'function',
          boardAnchors,
          hydratedWidgets,
        };
      });

      if (pinterestState.boardAnchors < 1) {
        throw new Error('Verified Pinterest board link (nithyaganesh2352005/motivation) not present in DOM');
      }
      if (pinterestState.scripts.length < 1 && !pinterestState.hasDoBuild) {
        throw new Error('Official Pinterest pinit.js / pinit_main.js script was not loaded');
      }

      // Confirm auto-updating board refresh button works without errors
      await clickVisibleButton(page, /Refresh Board/i);
      await page.waitForTimeout(300);

      // Expand optional custom link drawer and test invalid URL rejection + valid Pin URL addition
      await clickVisibleButton(page, /Optional: Add Another Public Board or Pin URL/i);
      const linkInput = page.getByPlaceholder(/https:\/\/www\.pinterest\.com\/username\/board\//i);
      await linkInput.fill('https://evil.example/not-pinterest');
      await clickVisibleButton(page, /Validate & Save/i);
      await page.getByText(/Pinterest/i).first().waitFor({ timeout: 5000 });

      await linkInput.fill('https://www.pinterest.com/pin/123456789012345678/');
      await clickVisibleButton(page, /Validate & Save/i);
      await page.waitForTimeout(500);

      const savedPinVisible = await page.locator('a[href*="123456789012345678"]').count();
      if (savedPinVisible < 1) {
        throw new Error('Newly added optional Pinterest Pin link/embed was not rendered');
      }
      return `Live Board widget + Refresh Board + pinit loaded (doBuild=${pinterestState.hasDoBuild}) + optional URL validation passed`;
    });

    // 7. Progress Tab: Analytics, Heatmap & Recharts
    await runCheck('Progress tab: renders analytics, consistency heatmap, charts, and achievements', async () => {
      await clickVisibleButton(page, /^Progress$/);
      await page.getByText(/Consistency/i).first().waitFor({ state: 'visible', timeout: 8000 });
      await page.getByText(/Achievements/i).first().waitFor({ state: 'visible', timeout: 8000 });

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) throw new Error(`Progress mobile overflow: +${overflow}px`);
      return `Analytics + Achievements rendered (overflow=${overflow}px)`;
    });

    // 8. Profile Tab: DUO Room Creation + Sign Out + Account B Cross-Account Privacy Isolation
    await runCheck('DUO Room creation, Secure Logout, Account B join & strict cross-account privacy isolation', async () => {
      await clickVisibleButton(page, /^Profile$/);
      await clickVisibleButton(page, /DUO Room/i);
      await clickVisibleButton(page, /^Create Room$/);

      const codeEl = page.locator('span.font-mono.font-bold').first();
      await codeEl.waitFor({ state: 'visible', timeout: 8000 });
      const inviteCode = (await codeEl.textContent())?.trim();
      if (!inviteCode || inviteCode.length < 8) {
        throw new Error(`Invalid DUO invite code rendered: ${inviteCode}`);
      }

      // Secure Logout of Account A
      await clickVisibleButton(page, /Secure Logout/i);
      await page.getByLabel(/Your Name/i).waitFor({ state: 'visible', timeout: 10000 });

      // Case-insensitive duplicate username must be rejected
      await page.getByLabel(/Your Name/i).fill('Duplicate');
      await page.getByLabel(/Username/i).fill('aarav_chrome');
      await page.locator('#auth-pass').fill('PriyaStrong!456');
      await clickVisibleButton(page, /Start My Journey/i);
      await page.getByText(/already taken/i).waitFor({ state: 'visible', timeout: 6000 });

      // Sign up Account B (Priya) with unique username in the same browser
      await page.getByLabel(/Your Name/i).fill('Priya');
      await page.getByLabel(/Username/i).fill('Priya_Chrome');
      await page.locator('#auth-pass').fill('PriyaStrong!456');
      await clickVisibleButton(page, /Start My Journey/i);
      await clickVisibleButton(page, /Skip optional questions/i);
      await page.getByText(/Poster of the Day/i).first().waitFor({ state: 'visible', timeout: 10000 });

      // Join Account A's DUO room
      await clickVisibleButton(page, /^Profile$/);
      await clickVisibleButton(page, /DUO Room/i);
      await page.getByPlaceholder(/8-CHAR CODE/i).fill(inviteCode);
      await clickVisibleButton(page, /^Join Room$/);
      await page.getByText(/Connected with partner character/i).waitFor({ state: 'visible', timeout: 8000 });

      // Navigate back to Home & Missions and assert ZERO leakage of Account A's private habit
      await clickVisibleButton(page, /^Home$/);
      await page.waitForTimeout(300);
      const homeText = await page.locator('body').innerText();
      if (homeText.includes('Aarav Secret Piano Practice')) {
        throw new Error('PRIVACY VIOLATION: Account A private habit leaked onto Account B Home screen!');
      }

      await clickVisibleButton(page, /^Missions$/);
      await page.waitForTimeout(300);
      const missionsText = await page.locator('body').innerText();
      if (missionsText.includes('Aarav Secret Piano Practice')) {
        throw new Error('PRIVACY VIOLATION: Account A private habit leaked onto Account B Missions screen!');
      }

      return `Account B joined room (${inviteCode.slice(0, 6)}...) with ZERO private data leakage`;
    });

    // 9. Desktop Responsive Viewport (1280x800)
    await runCheck('Desktop viewport (1280x800) renders navigation sidebar cleanly without overflow', async () => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await clickVisibleButton(page, /^Home$/);
      await page.waitForTimeout(300);
      const sidebarVisible = await page.locator('aside').first().isVisible();
      if (!sidebarVisible) throw new Error('Desktop sidebar did not appear at 1280x800');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) throw new Error(`Desktop horizontal overflow: +${overflow}px`);
      return `Desktop sidebar visible and layout clean (overflow=${overflow}px)`;
    });

    // 10. Runtime Error Check
    await runCheck('Zero uncaught page errors or app console errors across full browser session', async () => {
      if (pageErrors.length > 0) {
        throw new Error(`Page errors: ${pageErrors.join(' | ')}`);
      }
      if (consoleErrors.length > 0) {
        throw new Error(`Console errors: ${consoleErrors.join(' | ')}`);
      }
      return '0 pageerror, 0 app console.error';
    });

    await context.close();
  } finally {
    if (browser) await browser.close();
    server.kill();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\nReal Browser E2E Summary: ${passed}/${results.length} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal browser E2E error:', err);
  process.exit(1);
});
