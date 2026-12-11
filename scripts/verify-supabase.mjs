#!/usr/bin/env node
/**
 * Read-only Supabase connection verifier for DUO — Rise Together.
 * Reads .env.local (or .env), validates URL format, checks DNS, Auth, PostgREST,
 * and confirms whether DUO schema tables exist — NEVER modifies remote state.
 */
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';

function loadEnvFile(filename) {
  const full = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(full)) return {};
  const out = {};
  for (const rawLine of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

const env = { ...loadEnvFile('.env'), ...loadEnvFile('.env.local') };
const url = env.VITE_SUPABASE_URL || '';
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '';

if (!url || !key) {
  console.error('❌ Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(url);
} catch {
  console.error('❌ Invalid VITE_SUPABASE_URL format:', url);
  process.exit(1);
}

const projectRef = parsed.hostname.split('.')[0];
console.log(`🔎 Checking DUO Supabase project host: ${parsed.hostname}`);
console.log(`   Project ref length: ${projectRef.length} chars (Supabase refs are typically 20 chars)`);
console.log(`   Key type: ${key.startsWith('sb_publishable_') ? 'Publishable key (sb_publishable_...)' : 'Anon JWT key'}`);

try {
  const addr = await dns.lookup(parsed.hostname);
  console.log(`✅ DNS resolved: ${parsed.hostname} -> ${addr.address}`);
} catch (err) {
  console.error(`❌ DNS lookup failed (${err.code}) for ${parsed.hostname}`);
  console.error('   Double-check Project Settings -> Data API -> Project URL in your Supabase dashboard.');
  process.exit(1);
}

try {
  const authRes = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  if (!authRes.ok) {
    console.error(`❌ Auth endpoint returned HTTP ${authRes.status}. Verify your publishable key.`);
    process.exit(1);
  }
  const authJson = await authRes.json();
  console.log(`✅ Supabase Auth connected (Email provider: ${authJson?.external?.email ? 'enabled' : 'check settings'}, Google OAuth: ${authJson?.external?.google ? 'enabled' : 'not yet enabled'})`);
} catch (err) {
  console.error('❌ Auth check failed:', err.message);
  process.exit(1);
}

try {
  const restRes = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  console.log(restRes.ok ? '✅ PostgREST API reachable' : `⚠️ PostgREST returned HTTP ${restRes.status}`);

  // Read-only probe to see if migrations have been applied yet (poster_categories is seeded in 0001)
  const schemaRes = await fetch(`${url}/rest/v1/poster_categories?select=id&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (schemaRes.status === 200) {
    console.log('✅ DUO migrations detected on remote database (poster_categories exists).');
  } else if (schemaRes.status === 404 || schemaRes.status === 400) {
    console.log('ℹ️  DUO migrations have not been applied yet (ready for you to review & apply).');
  } else if (schemaRes.status === 401 || schemaRes.status === 403) {
    console.log('✅ DUO tables exist and RLS is blocking unauthenticated access as expected.');
  }
} catch (err) {
  console.error('❌ REST API check failed:', err.message);
  process.exit(1);
}

console.log('🎉 Read-only Supabase verification complete.');
