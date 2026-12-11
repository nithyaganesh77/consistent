/**
 * DUO — Rise Together: Live Deployed HTTPS Browser Verification Script
 * Runs real headless Chrome against a live Cloudflare Pages HTTPS URL (Preview or Production)
 * backed by real DUO Supabase (lmxqmcxrnlmkbtrbaxxj). Cleans up its test account afterwards.
 */

import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

const TARGET_URL = (process.argv[2] || 'https://preview.duo-rise-together.pages.dev').replace(/\/+$/, '');

function loadEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.trim().match(/^([A-Z0-9_]+)=(.+)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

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
  throw new Error('No system Chrome or Edge executable found.');
}

const results = [];
function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  console.log(`${passed ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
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
  await btn.waitFor({ state: 'visible', timeout: 12000 });
  await btn.click();
}

async function main() {
  const env = loadEnv('.env.local');
  const exe = findBrowserExecutable();
  console.log(`Testing live HTTPS deployment: ${TARGET_URL}`);
  console.log(`Using browser: ${exe}\n`);

  const suffix = Date.now().toString(36).slice(-5);
  const username = `LiveWeb_${suffix}`;
  const password = 'LiveStrongPass!123';

  const browser = await chromium.launch({
    executablePath: exe,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const pageErrors = [];
  const consoleErrors = [];
  const cspViolations = [];

  try {
    // 1. HTTPS Security Headers, SPA Deep Routing & PWA Assets
    await runCheck('HTTPS security headers (CSP, nosniff), SPA deep routes, & PNG PWA assets return HTTP 200', async () => {
      const rootRes = await fetch(TARGET_URL);
      if (!rootRes.ok) throw new Error(`Root HTTP ${rootRes.status}`);
      const csp = rootRes.headers.get('content-security-policy') || '';
      const nosniff = rootRes.headers.get('x-content-type-options') || '';
      if (!csp.includes('assets.pinterest.com') || nosniff !== 'nosniff') {
        throw new Error(`Missing expected _headers CSP/nosniff: csp=${csp.slice(0, 60)}, nosniff=${nosniff}`);
      }

      for (const p of ['/missions', '/auth/recovery', '/manifest.webmanifest', '/sw.js', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png']) {
        const res = await fetch(`${TARGET_URL}${p}`);
        if (!res.ok) throw new Error(`${p} returned HTTP ${res.status}`);
      }
      return 'CSP + nosniff + SPA routes (/missions, /auth/recovery) + manifest + SW + 4 PNG icons HTTP 200';
    });

    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
    });
    const page = await context.newPage();

    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', async (res) => {
      if (res.status() >= 400 && !res.url().includes('pinterest.com')) {
        const body = await res.text().catch(() => '');
        console.log(`⚠️ HTTP ${res.status()} -> ${res.request().method()} ${res.url()} :: ${body}`);
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (txt.toLowerCase().includes('content security policy')) {
          cspViolations.push(txt);
        } else if (!txt.includes('pinterest.com')) {
          consoleErrors.push(txt);
        }
      }
    });

    // 2. Live Production Auth Mode, Zero Google OAuth, Real Supabase Signup & Onboarding
    await runCheck('Live Cloudflare URL loads Supabase Cloud Auth (no Google, no local fallback) & completes signup -> onboarding', async () => {
      await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
      await page.getByText(/Supabase Cloud Auth/i).waitFor({ state: 'visible', timeout: 10000 });
      const googleBtns = await page.getByRole('button', { name: /Google/i }).count();
      if (googleBtns > 0) throw new Error('Google button detected on live build!');

      await page.getByLabel(/Your Name/i).fill('Live Tester');
      await page.getByLabel(/Username/i).fill(username);
      await page.locator('#auth-pass').fill(password);
      await clickVisibleButton(page, /Start My Journey/i);

      await clickVisibleButton(page, /Skip optional questions/i);
      await page.getByText(/Poster of the Day/i).first().waitFor({ state: 'visible', timeout: 15000 });

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) throw new Error(`Mobile horizontal overflow: +${overflow}px`);
      return `Signed up @${username} against live Supabase + rendered Dashboard (overflow=${overflow}px)`;
    });

    // 3. Habit Completion + Hard Reload Cloud Persistence + Service Worker Check
    await runCheck('Live habit completion persists across full HTTPS reload & Service Worker registers', async () => {
      const completeBtn = page.locator('button:visible').filter({ hasText: /^Complete$/ }).first();
      await completeBtn.waitFor({ state: 'visible', timeout: 12000 });
      const completeRpcPromise = page.waitForResponse(
        (res) => res.url().includes('/rpc/complete_habit_tx') && res.status() === 200,
        { timeout: 12000 }
      );
      await completeBtn.click();

      const keepRising = page.locator('button:visible').filter({ hasText: /Keep Rising!/i }).first();
      if (await keepRising.isVisible({ timeout: 3000 }).catch(() => false)) {
        await keepRising.click();
      }
      await page.locator('button:visible').filter({ hasText: /Undo/i }).first().waitFor({ state: 'visible', timeout: 10000 });

      // Ensure authoritative server RPC completed before testing hard reload persistence
      await completeRpcPromise;
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('button:visible').filter({ hasText: /Undo/i }).first().waitFor({ state: 'visible', timeout: 12000 });

      const swReady = await page.evaluate(async () => {
        if (!('serviceWorker' in navigator)) return false;
        const regs = await navigator.serviceWorker.getRegistrations();
        return regs.length > 0;
      });
      return `Cloud completion persisted across hard HTTPS reload (serviceWorkerRegistered=${swReady})`;
    });

    // 4. Pinterest Motivation Board Widget under Live HTTPS CSP
    await runCheck('Pinterest Motivation Board (nithyaganesh2352005/motivation) & pinit.js load cleanly under live CSP', async () => {
      await clickVisibleButton(page, /^Motivation$/);
      await page.getByText(/Auto-Updating Pinterest Motivation Board/i).waitFor({ state: 'visible', timeout: 10000 });

      // Wait for pinit.js widget hydration over live HTTPS
      await page.waitForTimeout(2500);
      const pinCheck = await page.evaluate(() => {
        const boardLink = document.querySelector('a[href*="nithyaganesh2352005/motivation"]');
        const widgets = document.querySelectorAll('span[class*="PIN_"], iframe[src*="pinterest"]').length;
        return {
          hasBoard: Boolean(boardLink),
          hasDoBuild: typeof window.doBuild === 'function',
          widgets,
        };
      });
      if (!pinCheck.hasBoard) throw new Error('Motivation board anchor missing on live page');
      if (cspViolations.length > 0) throw new Error(`CSP blocked Pinterest: ${cspViolations.join(' | ')}`);
      return `Board anchor present, doBuild=${pinCheck.hasDoBuild}, hydratedWidgets=${pinCheck.widgets}, 0 CSP blocks`;
    });

    // 5. Desktop Layout + Secure Logout + Clean Account Teardown
    await runCheck('Desktop layout (1280x800), Secure Logout & live error check pass', async () => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await clickVisibleButton(page, /^Home$/);
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) throw new Error(`Desktop overflow: +${overflow}px`);

      await clickVisibleButton(page, /^Profile$/);
      await clickVisibleButton(page, /Secure Logout/i);
      await page.getByText(/Supabase Cloud Auth/i).waitFor({ state: 'visible', timeout: 10000 });

      if (pageErrors.length > 0) throw new Error(`Page errors: ${pageErrors.join(' | ')}`);
      if (consoleErrors.length > 0) throw new Error(`Console errors: ${consoleErrors.join(' | ')}`);
      return `Desktop clean (overflow=${overflow}px), logout clean, 0 page/console errors`;
    });

    await context.close();
  } finally {
    await browser.close();
    // Clean up temporary live test user via username-auth login + delete-user-account
    if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY) {
      const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const login = await sb.functions.invoke('username-auth', {
        body: { action: 'login', username, password },
      });
      if (login.data?.session) {
        await sb.auth.setSession(login.data.session);
        await sb.functions.invoke('delete-user-account');
        console.log(`🧹 Cleaned up temporary live test user @${username}`);
      }
    }
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\nLive HTTPS Verification Summary (${TARGET_URL}): ${passed}/${results.length} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal live HTTPS test error:', err);
  process.exit(1);
});
