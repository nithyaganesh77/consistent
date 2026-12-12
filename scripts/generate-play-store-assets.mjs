/**
 * Generate verified Google Play Store visual assets in play-store-assets/:
 * - app-icon-512.png (512x512 PNG)
 * - feature-graphic-1024x500.png (1024x500 PNG)
 * - 6 portrait phone screenshots (1080x1920 PNG) from live local DUO UI
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4181;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.resolve(process.cwd(), 'play-store-assets');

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

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 8).toString('hex');
  if (sig !== '89504e470d0a1a0a') {
    throw new Error(`${path.basename(filePath)} is not a valid PNG`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    sizeBytes: buf.length,
  };
}

async function clickVisibleButton(page, pattern) {
  const btn = page.locator('button:visible').filter({ hasText: pattern }).first();
  await btn.waitFor({ state: 'visible', timeout: 10000 });
  await btn.click();
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. High-res 512x512 Play Store icon
  const srcIcon = path.resolve(process.cwd(), 'public', 'icons', 'icon-512.png');
  const dstIcon = path.join(OUT_DIR, 'app-icon-512.png');
  fs.copyFileSync(srcIcon, dstIcon);

  const executablePath = findBrowserExecutable();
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
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    });

    // 2. Render 1024x500 Feature Graphic
    const fgCtx = await browser.newContext({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
    const fgPage = await fgCtx.newPage();
    const svgIcon = fs.readFileSync(path.resolve(process.cwd(), 'public', 'icons', 'icon.svg'), 'utf8');
    await fgPage.setContent(`<!doctype html>
      <html>
        <body style="margin:0;width:1024px;height:500px;background:radial-gradient(circle at 20% 25%, rgba(16,185,129,0.28), transparent 45%), radial-gradient(circle at 82% 72%, rgba(168,85,247,0.28), transparent 45%), #09090b;color:#f4f4f5;font-family:Inter,system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:space-between;padding:56px 64px;box-sizing:border-box;overflow:hidden;">
          <div style="max-width:650px;">
            <div style="display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.4);color:#6ee7b7;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:20px;">
              AI Discipline Coach • Zero Surveillance
            </div>
            <h1 style="margin:0 0 14px;font-size:58px;line-height:1.05;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">
              DUO <span style="background:linear-gradient(90deg,#34d399,#c084fc);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">— Rise Together</span>
            </h1>
            <p style="margin:0 0 26px;font-size:24px;line-height:1.35;color:#d4d4d8;font-weight:500;">
              Two friends. Individual discipline. Shared growth.
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:14px;color:#e4e4e7;">
              <span style="padding:8px 14px;border-radius:12px;background:rgba(24,24,27,0.9);border:1px solid rgba(255,255,255,0.1);">Wake-Up Challenge</span>
              <span style="padding:8px 14px;border-radius:12px;background:rgba(24,24,27,0.9);border:1px solid rgba(255,255,255,0.1);">LinUCB Adaptive Coach</span>
              <span style="padding:8px 14px;border-radius:12px;background:rgba(24,24,27,0.9);border:1px solid rgba(255,255,255,0.1);">Focus &amp; Easy Mode</span>
              <span style="padding:8px 14px;border-radius:12px;background:rgba(24,24,27,0.9);border:1px solid rgba(255,255,255,0.1);">Private Account Isolation</span>
            </div>
          </div>
          <div style="width:240px;height:240px;border-radius:52px;background:rgba(24,24,27,0.85);border:1px solid rgba(255,255,255,0.12);box-shadow:0 24px 60px rgba(0,0,0,0.6),0 0 40px rgba(16,185,129,0.2);display:flex;align-items:center;justify-content:center;padding:22px;box-sizing:border-box;">
            ${svgIcon.replace(/width="[^"]*"/, 'width="196"').replace(/height="[^"]*"/, 'height="196"')}
          </div>
        </body>
      </html>`);
    await fgPage.screenshot({ path: path.join(OUT_DIR, 'feature-graphic-1024x500.png'), type: 'png' });
    await fgCtx.close();

    // 3. Capture 6 portrait 1080x1920 screenshots (360x640 viewport * 3 DPR)
    const mobCtx = await browser.newContext({
      viewport: { width: 360, height: 640 },
      deviceScaleFactor: 3,
      isMobile: true,
    });
    const page = await mobCtx.newPage();
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    await page.getByLabel(/Your Name/i).fill('Aarav');
    await page.getByLabel(/Username/i).fill('Aarav_StorePreview');
    await page.locator('#auth-pass').fill('StrongPass123!');
    await clickVisibleButton(page, /Start My Journey/i);
    await clickVisibleButton(page, /Skip optional questions/i);
    await page.getByText(/Poster of the Day/i).first().waitFor({ state: 'visible', timeout: 10000 });

    // Complete 1 habit for realistic XP/ring progress
    const completeBtn = page.locator('button:visible').filter({ hasText: /^Complete$/ }).first();
    if (await completeBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      await completeBtn.click();
      const keepRising = page.locator('button:visible').filter({ hasText: /Keep Rising!/i }).first();
      if (await keepRising.isVisible({ timeout: 2500 }).catch(() => false)) {
        await keepRising.click();
      }
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(OUT_DIR, '01-home-dashboard.png'), type: 'png' });

    // Screenshot 2: AI Coach
    await clickVisibleButton(page, /^AI Insights$/);
    await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(OUT_DIR, '02-ai-coach-rl.png'), type: 'png' });

    // Screenshot 3: Distraction Intelligence
    await page.evaluate(() => window.scrollTo(0, 560));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, '03-distraction-insights.png'), type: 'png' });

    // Screenshot 4: Missions & Focus
    await clickVisibleButton(page, /^Missions$/);
    await page.waitForTimeout(450);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(OUT_DIR, '04-missions-focus.png'), type: 'png' });

    // Screenshot 5: Pinterest Motivation
    await clickVisibleButton(page, /^Motivation$/);
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(OUT_DIR, '05-pinterest-motivation.png'), type: 'png' });

    // Screenshot 6: DUO Pro Plans modal (opened from AI Insights header CTA)
    await clickVisibleButton(page, /^AI Insights$/);
    await page.evaluate(() => window.scrollTo(0, 0));
    await clickVisibleButton(page, /^Upgrade to Pro$/);
    await page.getByText(/DUO Pro Monthly/i).first().waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, '06-duo-pro-plans.png'), type: 'png' });

    await mobCtx.close();

    const files = [
      'app-icon-512.png',
      'feature-graphic-1024x500.png',
      '01-home-dashboard.png',
      '02-ai-coach-rl.png',
      '03-distraction-insights.png',
      '04-missions-focus.png',
      '05-pinterest-motivation.png',
      '06-duo-pro-plans.png',
    ];
    const summary = files.map((name) => ({ name, ...readPngDimensions(path.join(OUT_DIR, name)) }));
    console.log('PLAY STORE ASSETS SUMMARY:');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('❌ Play Store asset generation failed:', err);
  process.exit(1);
});
